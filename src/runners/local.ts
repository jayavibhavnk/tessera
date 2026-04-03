/**
 * Local runner - executes agents in tmux sessions
 *
 * Uses tmux windows for isolation and parallelism
 */

import { spawn, type ChildProcess } from 'child_process';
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

  constructor(config: Partial<LocalRunnerConfig> = {}) {
    this.config = {
      maxParallel: config.maxParallel || 3,
      timeout: config.timeout || 300000,
      tmuxSession: config.tmuxSession || 'agent-swarm',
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
      throw new Error('No available workers');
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
    }
  }

  async executeParallel(
    agents: AgentConfig[],
    tasks: Task[],
    context: ExecutionContext
  ): Promise<AgentExecutionResult[]> {
    const promises = agents.map((agent, i) => {
      const task = tasks[i] || tasks[0]; // Reuse first task if not enough
      return this.execute(agent, task, context);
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
    for (const [id, proc] of this.processes) {
      proc.kill('SIGTERM');
      this.processes.delete(id);
    }

    // Kill tmux session
    try {
      await execAsync(`tmux kill-session -t ${this.config.tmuxSession} 2>/dev/null || true`);
    } catch {
      // Ignore
    }

    this.workers.clear();
    this.results.clear();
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
    const windowName = `${this.config.tmuxSession}-${workerId}`;

    return new Promise((resolve) => {
      // Create a unique tmux window for this task
      exec(`tmux new-window -t ${this.config.tmuxSession} -n ${workerId} 2>/dev/null || true`, async (err) => {
        if (err) {
          // Fall back to direct execution
          resolve(this.executeDirect(agent, task, context, startTime));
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

        proc.on('close', () => {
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
                error: error.message,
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
    return adapter.execute(task, context);
  }

  private buildCommand(agent: AgentConfig, task: Task, context: ExecutionContext): string {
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
        (err, stdout) => {
          if (err) reject(err);
          else resolve(stdout);
        }
      );
    });
  }
}
