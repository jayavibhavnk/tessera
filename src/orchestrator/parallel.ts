/**
 * Parallel orchestration - tasks execute concurrently
 *
 * Multiple agents work on different tasks simultaneously.
 * Requires tasks to be independent (no dependencies).
 */

import { v4 as uuid } from 'uuid';
import type { SwarmConfig, Task, RunEvent, TaskContext, OrchestratorPhase } from '../core/types';
import { createTask } from '../core/task';
import type { Runner } from '../runners/base';
import { createAgentAdapter } from '../agents/registry';
import type { AgentExecutionResult } from '../agents/types';
import type { Orchestrator, OrchestratorResult, OrchestratorStatus } from './index';

export class ParallelOrchestrator implements Orchestrator {
  private config: SwarmConfig;
  private runner: Runner;
  private tasks: Task[] = [];
  private events: RunEvent[] = [];
  private phase: OrchestratorPhase = 'idle';
  private progress = 0;
  private startTime?: Date;
  private cancelled = false;
  private abortControllers: Map<string, AbortController> = new Map();

  constructor(config: SwarmConfig, runner: Runner) {
    this.config = config;
    this.runner = runner;
  }

  async initialize(): Promise<void> {
    this.phase = 'initializing';
    await this.runner.initialize();

    // For parallel execution, each agent gets its own task
    const prompt = this.config.description || 'Complete the task';

    // Convert SharedContext to TaskContext
    const taskContext: TaskContext = {
      relevantFiles: this.config.sharedContext.filePatterns || [],
      excludedFiles: this.config.sharedContext.excludes || [],
      projectRoot: this.config.sharedContext.projectRoot,
    };

    // Create one task per agent
    this.tasks = this.config.agents.map((agent) => {
      const task = createTask(
        `${prompt} (assigned to ${agent.name})`,
        taskContext,
        [],
        agent.id
      );
      return task;
    });

    this.addEvent('system', 'Parallel execution initialized', {
      taskCount: this.tasks.length,
      maxParallel: this.config.execution.maxParallel || this.config.agents.length,
    });

    this.phase = 'idle';
  }

  async execute(prompt: string): Promise<OrchestratorResult> {
    this.startTime = new Date();
    this.cancelled = false;
    this.phase = 'planning';
    this.progress = 0;

    this.addEvent('system', 'Starting parallel execution', { prompt });

    const startTime = Date.now();
    const maxParallel = this.config.execution.maxParallel || this.config.agents.length;

    // Execute tasks in parallel batches
    const results: AgentExecutionResult[] = [];
    let tasksCompleted = 0;
    let tasksFailed = 0;
    const errors: string[] = [];

    for (let i = 0; i < this.tasks.length; i += maxParallel) {
      if (this.cancelled) {
        this.phase = 'failed';
        break;
      }

      const batch = this.tasks.slice(i, i + maxParallel);
      this.phase = 'executing';

      this.addEvent('system', `Starting batch of ${batch.length} parallel tasks`);

      // Execute batch in parallel
      const batchPromises = batch.map(async (task, batchIndex) => {
        const globalIndex = i + batchIndex;
        const agent = this.config.agents.find((a) => a.id === task.assignedAgent);

        if (!agent) {
          return {
            success: false,
            taskId: task.id,
            output: '',
            artifacts: [],
            error: 'No agent assigned',
            duration: 0,
          };
        }

        // Create abort controller for this task
        const abortController = new AbortController();
        this.abortControllers.set(task.id, abortController);

        this.tasks[globalIndex] = {
          ...task,
          status: 'in_progress',
        };

        this.addEvent('task_started', `Starting: ${task.description}`, { taskId: task.id, agentId: agent.id });

        try {
          const result = await this.executeTask(agent, task);

          if (result.success) {
            tasksCompleted++;
            this.tasks[globalIndex] = { ...this.tasks[globalIndex], status: 'completed' };
            this.addEvent('task_completed', `Completed: ${task.description}`, { taskId: task.id });
          } else {
            tasksFailed++;
            this.tasks[globalIndex] = { ...this.tasks[globalIndex], status: 'failed', error: result.error };
            errors.push(result.error || 'Unknown error');
            this.addEvent('task_failed', `Failed: ${task.description}`, { taskId: task.id, error: result.error });
          }

          this.progress = ((i + batchIndex + 1) / this.tasks.length) * 100;

          return result;
        } finally {
          this.abortControllers.delete(task.id);
        }
      });

      const batchResults = await Promise.all(batchPromises);
      results.push(...batchResults);
    }

    this.phase = 'aggregating';
    this.progress = 100;

    const duration = Date.now() - startTime;
    const success = tasksFailed === 0 && !this.cancelled;

    this.phase = success ? 'complete' : 'failed';

    return {
      success,
      summary: this.generateSummary(tasksCompleted, tasksFailed),
      artifacts: this.tasks.flatMap((t) => t.artifacts),
      errors,
      duration,
      tasksCompleted,
      tasksFailed,
    };
  }

  private async executeTask(
    agent: typeof this.config.agents[0],
    task: Task
  ): Promise<AgentExecutionResult> {
    const adapter = createAgentAdapter(agent);
    const abortController = this.abortControllers.get(task.id);

    const executionContext = {
      agent,
      workingDirectory: this.config.sharedContext.projectRoot,
      environment: this.config.sharedContext.environment || {},
      onLog: (message: string) => {
        this.addEvent('agent_message', message, { agentId: agent.id, taskId: task.id });
      },
      abortSignal: abortController?.signal,
    };

    return adapter.execute(task, executionContext);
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

    // Abort all running tasks
    for (const controller of this.abortControllers.values()) {
      controller.abort();
    }

    this.addEvent('system', 'Execution cancelled');
  }

  async cleanup(): Promise<void> {
    await this.runner.cleanup();
    this.abortControllers.clear();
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
      return `All ${completed} task(s) completed in parallel.`;
    }
    return `${completed}/${completed + failed} tasks completed in parallel. ${failed} task(s) failed.`;
  }
}
