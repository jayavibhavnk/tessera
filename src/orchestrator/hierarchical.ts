/**
 * Hierarchical orchestration - Leader/Worker pattern
 *
 * A leader agent decomposes tasks and delegates to worker agents.
 * Workers report back to the leader who aggregates results.
 */

import { v4 as uuid } from 'uuid';
import type { SwarmConfig, Task, RunEvent, AgentConfig, TaskContext, OrchestratorPhase } from '../core/types';
import { createTask } from '../core/task';
import type { Runner } from '../runners/base';
import { createAgentAdapter } from '../agents/registry';
import type { AgentExecutionResult } from '../agents/types';
import type { Orchestrator, OrchestratorResult, OrchestratorStatus } from './index';

export class HierarchicalOrchestrator implements Orchestrator {
  private config: SwarmConfig;
  private runner: Runner;
  private tasks: Task[] = [];
  private events: RunEvent[] = [];
  private phase: OrchestratorPhase = 'idle';
  private progress = 0;
  private startTime?: Date;
  private cancelled = false;
  private abortController = new AbortController();

  constructor(config: SwarmConfig, runner: Runner) {
    this.config = config;
    this.runner = runner;
  }

  /**
   * Convert SharedContext to TaskContext
   */
  private toTaskContext(): TaskContext {
    return {
      relevantFiles: this.config.sharedContext.filePatterns || [],
      excludedFiles: this.config.sharedContext.excludes || [],
      projectRoot: this.config.sharedContext.projectRoot,
    };
  }

  async initialize(): Promise<void> {
    this.phase = 'initializing';
    await this.runner.initialize();

    // Identify leader and workers
    const leader = this.config.agents.find((a) => a.role === 'orchestrator');
    const workers = this.config.agents.filter((a) => a.role === 'worker');

    if (!leader && !workers.length) {
      throw new Error('Hierarchical orchestration requires at least one orchestrator or worker agent');
    }

    this.addEvent('system', 'Hierarchical orchestration initialized', {
      leader: leader?.name || 'None (using first agent as leader)',
      workerCount: workers.length || this.config.agents.length - 1,
    });

    this.phase = 'idle';
  }

  async execute(prompt: string): Promise<OrchestratorResult> {
    this.startTime = new Date();
    this.cancelled = false;
    this.abortController = new AbortController();
    this.phase = 'planning';
    this.progress = 0;

    const startTime = Date.now();
    let tasksCompleted = 0;
    let tasksFailed = 0;
    const errors: string[] = [];

    // Identify leader (use first orchestrator or first agent)
    const leader =
      this.config.agents.find((a) => a.role === 'orchestrator') ||
      this.config.agents.find((a) => a.role === 'worker') ||
      this.config.agents[0];

    const workers = this.config.agents.filter((a) => a.id !== leader.id && a.role !== 'reporter');

    this.addEvent('system', `Leader: ${leader.name}`, { leaderId: leader.id });
    this.addEvent('system', `Workers: ${workers.map((w) => w.name).join(', ')}`, {
      workerIds: workers.map((w) => w.id),
    });

    // Phase 1: Leader decomposes the task
    this.phase = 'planning';
    this.addEvent('system', 'Leader decomposing task...');

    let taskPlan: string;
    try {
      taskPlan = await this.leaderDecompose(leader, prompt);
      this.addEvent('system', 'Task decomposition complete', { plan: taskPlan });
    } catch (error) {
      tasksFailed++;
      errors.push(`Leader decomposition failed: ${error}`);
      this.phase = 'failed';
      return {
        success: false,
        summary: 'Failed to decompose task',
        artifacts: [],
        errors,
        duration: Date.now() - startTime,
        tasksCompleted: 0,
        tasksFailed: 1,
      };
    }

    // Phase 2: Leader assigns tasks to workers
    this.phase = 'executing';
    const assignments = this.leaderAssign(workers, taskPlan);

    this.addEvent('system', 'Tasks assigned to workers', { assignments });

    // Phase 3: Workers execute in parallel
    const workerPromises = assignments.map(async (assignment) => {
      const { worker, taskDescription } = assignment;
      const taskContext = this.toTaskContext();

      const task = createTask(
        taskDescription,
        taskContext,
        [],
        worker.id
      );
      this.tasks.push(task);

      this.addEvent('task_started', `${worker.name}: ${taskDescription}`, { workerId: worker.id });

      try {
        const result = await this.executeTask(worker, task, taskPlan);

        if (result.success) {
          tasksCompleted++;
          this.addEvent('task_completed', `${worker.name} completed`, {
            workerId: worker.id,
            duration: result.duration,
          });
        } else {
          tasksFailed++;
          errors.push(`${worker.name}: ${result.error}`);
          this.addEvent('task_failed', `${worker.name} failed`, {
            workerId: worker.id,
            error: result.error,
          });
        }

        this.progress += 100 / workers.length;

        return result;
      } catch (error) {
        tasksFailed++;
        const errorMsg = error instanceof Error ? error.message : String(error);
        errors.push(`${worker.name}: ${errorMsg}`);
        return {
          success: false,
          taskId: task.id,
          output: '',
          artifacts: [],
          error: errorMsg,
          duration: 0,
        };
      }
    });

    const results = await Promise.all(workerPromises);

    // Phase 4: Leader aggregates results
    this.phase = 'aggregating';
    this.addEvent('system', 'Leader aggregating results...');

    let aggregatedSummary: string;
    try {
      aggregatedSummary = await this.leaderAggregate(leader, results, prompt);
    } catch (error) {
      errors.push(`Aggregation failed: ${error}`);
      aggregatedSummary = results.map((r) => r.output).join('\n\n');
    }

    this.progress = 100;
    const duration = Date.now() - startTime;
    const success = tasksFailed === 0 && !this.cancelled;

    this.phase = success ? 'complete' : 'failed';

    return {
      success,
      summary: aggregatedSummary || this.generateSummary(tasksCompleted, tasksFailed),
      artifacts: this.tasks.flatMap((t) => t.artifacts),
      errors,
      duration,
      tasksCompleted,
      tasksFailed,
    };
  }

  private async leaderDecompose(leader: AgentConfig, prompt: string): Promise<string> {
    const adapter = createAgentAdapter(leader);
    const taskContext = this.toTaskContext();

    const task: Task = {
      id: uuid(),
      description: `Decompose this task into subtasks: ${prompt}`,
      status: 'in_progress',
      dependencies: [],
      artifacts: [],
      context: taskContext,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await adapter.execute(task, {
      agent: leader,
      workingDirectory: this.config.sharedContext.projectRoot,
      environment: this.config.sharedContext.environment || {},
      abortSignal: this.abortController.signal,
    });

    if (!result.success) {
      throw new Error(result.error || 'Decomposition failed');
    }

    return result.output;
  }

  private leaderAssign(
    workers: AgentConfig[],
    taskPlan: string
  ): { worker: AgentConfig; taskDescription: string }[] {
    // Parse the task plan and assign to workers
    const subtasks = taskPlan
      .split(/[.\n]/)
      .map((s) => s.trim())
      .filter((s) => s.length > 10);

    const assignments: { worker: AgentConfig; taskDescription: string }[] = [];

    for (let i = 0; i < subtasks.length; i++) {
      const worker = workers[i % workers.length];
      assignments.push({
        worker,
        taskDescription: subtasks[i],
      });
    }

    return assignments;
  }

  private async executeTask(
    agent: AgentConfig,
    task: Task,
    context: string
  ): Promise<AgentExecutionResult> {
    const adapter = createAgentAdapter(agent);

    // Add context about the overall task
    task.context.priorResults = context;

    return adapter.execute(task, {
      agent,
      workingDirectory: this.config.sharedContext.projectRoot,
      environment: this.config.sharedContext.environment || {},
      abortSignal: this.abortController.signal,
      onLog: (message) => {
        this.addEvent('agent_message', message, { agentId: agent.id, taskId: task.id });
      },
    });
  }

  private async leaderAggregate(
    leader: AgentConfig,
    results: AgentExecutionResult[],
    originalPrompt: string
  ): Promise<string> {
    const adapter = createAgentAdapter(leader);
    const taskContext = this.toTaskContext();

    const combinedOutput = results.map((r, i) => `Result ${i + 1}:\n${r.output}`).join('\n\n');

    const task: Task = {
      id: uuid(),
      description: `Aggregate these results into a final summary:\n\nOriginal task: ${originalPrompt}\n\n${combinedOutput}`,
      status: 'in_progress',
      dependencies: [],
      artifacts: [],
      context: taskContext,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await adapter.execute(task, {
      agent: leader,
      workingDirectory: this.config.sharedContext.projectRoot,
      environment: this.config.sharedContext.environment || {},
      abortSignal: this.abortController.signal,
    });

    return result.success ? result.output : combinedOutput;
  }

  getStatus(): OrchestratorStatus {
    return {
      pattern: this.config.orchestrator.type,
      phase: this.phase,
      progress: this.progress,
      agents: this.config.agents.map((a) => ({
        id: a.id,
        name: a.name,
        status: 'idle' as const,
      })),
    };
  }

  async cancel(): Promise<void> {
    this.cancelled = true;
    this.abortController.abort();
    this.addEvent('system', 'Execution cancelled');
  }

  async cleanup(): Promise<void> {
    this.abortController.abort();
    await this.runner.cleanup();
  }

  private addEvent(type: RunEvent['type'], message: string, data?: unknown): void {
    this.events.push({
      id: uuid(),
      timestamp: new Date(),
      type,
      message,
      data,
    });
  }

  private generateSummary(completed: number, failed: number): string {
    if (failed === 0) {
      return `Hierarchical execution complete. ${completed} task(s) completed with leader-worker pattern.`;
    }
    return `Hierarchical execution complete with ${failed} failure(s). ${completed}/${completed + failed} tasks succeeded.`;
  }
}
