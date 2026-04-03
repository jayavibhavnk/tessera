/**
 * Local runner - executes agents in tmux sessions
 *
 * Uses tmux windows for isolation and parallelism
 */

import { spawn, type ChildProcess, type ExecException } from 'child_process';
import { exec } from 'child_process';
import { promisify } from 'util';
import type { AgentConfig, Task } from '../core/types';
import type { AgentExecutionResult, ExecutionContext } from '../agents/types';
import type { Runner, RunnerConfig, RunnerStatus, WorkerStatus } from './base';

const execAsync = promisify(exec);

export interface LocalRunnerConfig extends RunnerConfig {
  tmuxSession: string;
  baseDirectory: string;
}

export class LocalRunner implements Runner {
  private config: LocalRunnerConfig;
  private workers: Map<string, WorkerStatus> = new Map();
  private processes: Map<string, ChildProcess> = new Map();
  private taskQueue: string[] = [];
  private results: Map<string, AgentExecutionResult> = new Map();
  private adapters: Map<string, ReturnType<typeof import('../agents/registry').createAgentAdapter>> = new Map();

  constructor(config: Partial<LocalRunnerConfig> = {}) {
    this.config = {
      maxParallel: config.maxParallel || 3,
      timeout: config.timeout || 300000,
      tmuxSession: config.tmuxSession || 'tessera',
      baseDirectory: config.baseDirectory || process.cwd(),
    };
  }

  async initialize(): Promise<void> {
    // Create tmux session if it doesn't exist
    try {
      await execAsync(`tmux new-session -d -s ${this.config.tmuxSession} 2>/dev/null || true`);
    } catch {
      // Session might already exist
    }

    // Initialize worker slots
    for (let i = 0; i < this.config.maxParallel; i++) {
      const workerId = `worker-${i}`;
      this.workers.set(workerId, {
        id: workerId,
        agentId: '',
        status: 'idle',
      });
    }
  }

  async execute(
    agent: AgentConfig,
    task: Task,
    context: ExecutionContext
  ): Promise<AgentExecutionResult> {
    const workerId = await this.acquireWorker(agent.id);
    if (!workerId) {
      // Queue the task instead of throwing
      this.taskQueue.push(task.id);
      throw new Error('No available workers, task queued');
    }

    const worker = this.workers.get(workerId)!;
    worker.status = 'starting';
    worker.taskId = task.id;
    worker.agentId = agent.id;

    try {
      const result = await this.executeInWorker(workerId, agent, task, context);
      this.results.set(task.id, result);
      return result;
    } finally {
      this.releaseWorker(workerId);

      // Process queued tasks if any
      if (this.taskQueue.length > 0) {
        this.taskQueue.shift();
      }
    }
  }

  async executeParallel(
    agents: AgentConfig[],
    tasks: Task[],
    context: ExecutionContext
  ): Promise<AgentExecutionResult[]> {
    const promises = agents.map((agent, i) => {
      const task = tasks[i] || tasks[0];
      return this.execute(agent, task, context).catch((error) => ({
        success: false,
        taskId: task.id,
        output: '',
        artifacts: [],
        error: String(error),
        duration: 0,
      }));
    });

    return Promise.all(promises);
  }

  getStatus(): RunnerStatus {
    const workers = Array.from(this.workers.values());
    return {
      running: workers.filter((w) => w.status === 'busy').length,
      queued: this.taskQueue.length,
      completed: Array.from(this.results.values()).filter((r) => r.success).length,
      failed: Array.from(this.results.values()).filter((r) => !r.success).length,
      workers,
    };
  }

  async cleanup(): Promise<void> {
    // Kill all processes
    for (const [, proc] of this.processes) {
      proc.kill('SIGTERM');
    }
    this.processes.clear();

    // Clean up adapters
    for (const [, adapter] of this.adapters) {
      try {
        await adapter.cleanup();
      } catch {
        // Ignore cleanup errors
      }
    }
    this.adapters.clear();

    // Kill tmux session
    try {
      await execAsync(`tmux kill-session -t ${this.config.tmuxSession} 2>/dev/null || true`);
    } catch {
      // Ignore
    }

    this.workers.clear();
    this.results.clear();
    this.taskQueue = [];
  }

  private async acquireWorker(agentId: string): Promise<string | null> {
    // Find an idle worker
    for (const [id, worker] of this.workers) {
      if (worker.status === 'idle') {
        return id;
      }
    }
    return null;
  }

  private releaseWorker(workerId: string): void {
    const worker = this.workers.get(workerId);
    if (worker) {
      worker.status = 'idle';
      worker.taskId = undefined;
      worker.currentAction = undefined;
    }
  }

  private async executeInWorker(
    workerId: string,
    agent: AgentConfig,
    task: Task,
    context: ExecutionContext
  ): Promise<AgentExecutionResult> {
    const worker = this.workers.get(workerId)!;
    worker.status = 'busy';
    worker.currentAction = 'Executing task';

    const startTime = Date.now();

    return new Promise((resolve) => {
      // Create a unique tmux window for this task
      exec(`tmux new-window -t ${this.config.tmuxSession} -n ${workerId} 2>/dev/null || true`, (err: ExecException | null) => {
        if (err) {
          // Fall back to direct execution
          this.executeDirect(agent, task, context, startTime).then(resolve).catch((error) => {
            resolve({
              success: false,
              taskId: task.id,
              output: '',
              artifacts: [],
              error: String(error),
              duration: Date.now() - startTime,
            });
          });
          return;
        }

        // Build command based on agent type
        const command = this.buildCommand(agent, task, context);

        // Execute in tmux window
        const proc = spawn('tmux', [
          'send-keys',
          '-t',
          `${this.config.tmuxSession}:${workerId}`,
          command,
          'Enter',
        ], { shell: true });

        this.processes.set(workerId, proc);

        proc.on('error', () => {
          // Fall back to direct execution
          this.executeDirect(agent, task, context, startTime).then(resolve).catch((error) => {
            resolve({
              success: false,
              taskId: task.id,
              output: '',
              artifacts: [],
              error: String(error),
              duration: Date.now() - startTime,
            });
          });
        });

        proc.on('close', () => {
          this.processes.delete(workerId);
          // Give the command time to execute
          setTimeout(() => {
            worker.currentAction = 'Reading results';
            this.readTmuxOutput(workerId).then((output) => {
              resolve({
                success: true,
                taskId: task.id,
                output,
                artifacts: [],
                duration: Date.now() - startTime,
              });
            }).catch((error) => {
              resolve({
                success: false,
                taskId: task.id,
                output: '',
                artifacts: [],
                error: String(error),
                duration: Date.now() - startTime,
              });
            });
          }, 2000);
        });
      });
    });
  }

  private async executeDirect(
    agent: AgentConfig,
    task: Task,
    context: ExecutionContext,
    startTime: number
  ): Promise<AgentExecutionResult> {
    // Fallback: execute directly without tmux isolation
    const { createAgentAdapter } = await import('../agents/registry');
    const adapter = createAgentAdapter(agent);
    this.adapters.set(agent.id, adapter);

    try {
      const result = await adapter.execute(task, context);
      return result;
    } finally {
      // Note: We don't cleanup immediately as results might still be needed
      // The cleanup() method handles adapter cleanup
    }
  }

  private buildCommand(agent: AgentConfig, task: Task, _context: ExecutionContext): string {
    // Build the CLI command based on agent type
    const prompt = task.description;

    switch (agent.adapter.type) {
      case 'claude-code':
        return `claude-code --print --no-input-hydration --no-browser "${prompt.replace(/"/g, '\\"')}"`;

      case 'codex':
        return `codex --prompt "${prompt.replace(/"/g, '\\"')}"`;

      case 'cline':
        return `cline task "${prompt.replace(/"/g, '\\"')}"`;

      default:
        // For custom agents, use the configured command
        return `${agent.adapter.command} ${agent.adapter.args?.join(' ') || ''} "${prompt.replace(/"/g, '\\"')}"`;
    }
  }

  private async readTmuxOutput(workerId: string): Promise<string> {
    return new Promise((resolve, reject) => {
      exec(
        `tmux capture-pane -t ${this.config.tmuxSession}:${workerId} -p`,
        { shell: true, maxBuffer: 1024 * 1024 },
        (err: ExecException | null, stdout: string | Buffer) => {
          if (err) reject(err);
          else resolve(typeof stdout === 'string' ? stdout : stdout.toString());
        }
      );
    });
  }
}
