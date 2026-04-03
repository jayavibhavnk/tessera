/**
 * Sequential orchestration - tasks execute one after another
 *
 * Each task completes before the next starts.
 * Output from one task feeds into the next as context.
 */

import { v4 as uuid } from 'uuid';
import type { SwarmConfig, Task, RunEvent, TaskContext, OrchestratorPhase } from '../core/types';
import { createTask, updateTaskStatus, addArtifact } from '../core/task';
import type { Runner } from '../runners/base';
import { createAgentAdapter } from '../agents/registry';
import type { AgentExecutionResult } from '../agents/types';
import type { Orchestrator, OrchestratorResult, OrchestratorStatus } from './index';

export class SequentialOrchestrator implements Orchestrator {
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

  async initialize(): Promise<void> {
    this.phase = 'initializing';
    await this.runner.initialize();

    // Create tasks from prompt decomposition
    const prompt = this.config.description || 'Complete the task';

    // Convert SharedContext to TaskContext
    const taskContext: TaskContext = {
      relevantFiles: this.config.sharedContext.filePatterns || [],
      excludedFiles: this.config.sharedContext.excludes || [],
      projectRoot: this.config.sharedContext.projectRoot,
    };

    const { decomposePrompt } = await import('../core/task');
    this.tasks = decomposePrompt(prompt, taskContext, this.config.agents);

    this.addEvent('system', 'Tasks decomposed', {
      taskCount: this.tasks.length,
      tasks: this.tasks.map((t) => ({ id: t.id, description: t.description })),
    });

    this.phase = 'idle';
  }

  async execute(prompt: string): Promise<OrchestratorResult> {
    this.startTime = new Date();
    this.cancelled = false;
    this.abortController = new AbortController();
    this.phase = 'planning';
    this.progress = 0;

    this.addEvent('system', 'Starting sequential execution', { prompt });

    const startTime = Date.now();
    let tasksCompleted = 0;
    let tasksFailed = 0;
    const errors: string[] = [];

    for (let i = 0; i < this.tasks.length; i++) {
      if (this.cancelled) {
        this.phase = 'failed';
        break;
      }

      const task = this.tasks[i];
      this.phase = 'executing';
      this.progress = (i / this.tasks.length) * 100;

      this.addEvent('task_started', `Starting task: ${task.description}`, { taskId: task.id });

      try {
        // Find agent for this task
        const agent = this.config.agents.find((a) => a.id === task.assignedAgent)
          || this.config.agents.find((a) => a.role === 'worker')
          || this.config.agents[0];

        // Execute task
        const result = await this.executeTask(agent, task, this.getPriorResults(task));

        if (result.success) {
          tasksCompleted++;
          this.tasks[i] = updateTaskStatus(task, 'completed');
          this.tasks[i] = addArtifact(this.tasks[i], {
            type: 'message',
            content: result.output,
          });

          this.addEvent('task_completed', `Completed: ${task.description}`, {
            taskId: task.id,
            duration: result.duration,
          });
        } else {
          tasksFailed++;
          this.tasks[i] = updateTaskStatus(task, 'failed');
          this.tasks[i] = { ...this.tasks[i], error: result.error };
          errors.push(result.error || 'Unknown error');

          this.addEvent('task_failed', `Failed: ${task.description}`, {
            taskId: task.id,
            error: result.error,
          });
        }
      } catch (error) {
        tasksFailed++;
        this.tasks[i] = updateTaskStatus(task, 'failed');
        this.tasks[i] = { ...this.tasks[i], error: String(error) };
        errors.push(String(error));
      }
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
    task: Task,
    priorResults?: string
  ): Promise<AgentExecutionResult> {
    const adapter = createAgentAdapter(agent);

    const executionContext = {
      agent,
      workingDirectory: this.config.sharedContext.projectRoot,
      environment: this.config.sharedContext.environment || {},
      onLog: (message: string) => {
        this.addEvent('agent_message', message, { agentId: agent.id, taskId: task.id });
      },
      abortSignal: this.abortController.signal,
    };

    // Add prior results to task context if available
    if (priorResults) {
      task.context.priorResults = priorResults;
    }

    return adapter.execute(task, executionContext);
  }

  private getPriorResults(currentTask: Task): string | undefined {
    // Find all completed tasks that this task depends on
    const completedTasks = this.tasks.filter(
      (t) =>
        (t.status === 'completed' || t.status === 'approved') &&
        t.dependencies.some((d) => d.taskId === currentTask.id)
    );

    if (completedTasks.length === 0) return undefined;

    return completedTasks
      .map((t) => `## ${t.description}\n${t.artifacts.map((a) => a.content || '').join('\n')}`)
      .join('\n\n');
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

  private addEvent(
    type: RunEvent['type'],
    message: string,
    data?: unknown
  ): void {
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
      return `All ${completed} task(s) completed successfully in sequential order.`;
    }
    return `${completed}/${completed + failed} tasks completed. ${failed} task(s) failed.`;
  }
}
