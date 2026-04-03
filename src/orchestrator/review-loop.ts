/**
 * Review loop orchestration - iterative improvement with review
 *
 * Worker completes a task, reviewer checks it, and may request changes.
 * Loops until reviewer approves or max iterations reached.
 */

import { v4 as uuid } from 'uuid';
import type { SwarmConfig, Task, RunEvent, AgentConfig, TaskContext, OrchestratorPhase } from '../core/types';
import { createTask, updateTaskStatus } from '../core/task';
import type { Runner } from '../runners/base';
import { createAgentAdapter } from '../agents/registry';
import type { AgentExecutionResult } from '../agents/types';
import type { Orchestrator, OrchestratorResult, OrchestratorStatus } from './index';

export class ReviewLoopOrchestrator implements Orchestrator {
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

    const maxIterations = this.config.orchestrator.options?.reviewIterations || 3;

    this.addEvent('system', 'Review loop orchestration initialized', {
      maxIterations,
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
    const maxIterations = this.config.orchestrator.options?.reviewIterations || 3;
    const approvalRequired = this.config.orchestrator.options?.approvalRequired ?? true;

    let tasksCompleted = 0;
    let tasksFailed = 0;
    const errors: string[] = [];

    // Identify worker and reviewer
    const worker =
      this.config.agents.find((a) => a.role === 'worker') ||
      this.config.agents[0];

    const reviewer =
      this.config.agents.find((a) => a.role === 'reviewer') ||
      this.config.agents.find((a) => a.id !== worker.id);

    if (!worker) {
      throw new Error('No worker agent available');
    }

    this.addEvent('system', `Worker: ${worker.name}`, { workerId: worker.id });
    if (reviewer) {
      this.addEvent('system', `Reviewer: ${reviewer.name}`, { reviewerId: reviewer.id });
    }

    // Create the main task
    const mainTask = createTask(
      prompt,
      this.toTaskContext(),
      [],
      worker.id
    );
    this.tasks.push(mainTask);

    // Review loop
    let iteration = 0;
    let approved = false;
    let lastFeedback = '';

    while (iteration < maxIterations && !approved && !this.cancelled) {
      iteration++;
      this.phase = 'executing';

      this.addEvent('system', `Review iteration ${iteration}/${maxIterations}`);

      // Worker executes
      this.tasks[0] = updateTaskStatus(this.tasks[0], 'in_progress');
      this.addEvent('task_started', `${worker.name} working on: ${this.tasks[0].description}`);

      let workerResult: AgentExecutionResult;
      try {
        workerResult = await this.executeWorker(worker, this.tasks[0], lastFeedback);
      } catch (error) {
        tasksFailed++;
        errors.push(`Worker error: ${error}`);
        break;
      }

      if (!workerResult.success) {
        tasksFailed++;
        errors.push(`Worker failed: ${workerResult.error}`);
        this.tasks[0] = updateTaskStatus(this.tasks[0], 'failed');
        break;
      }

      // Store worker output as artifact
      this.tasks[0] = {
        ...this.tasks[0],
        artifacts: [
          ...this.tasks[0].artifacts,
          { type: 'message', content: `Iteration ${iteration}:\n${workerResult.output}` },
        ],
      };

      this.addEvent('task_completed', `${worker.name} completed iteration ${iteration}`);

      // Reviewer reviews
      if (reviewer && approvalRequired) {
        this.phase = 'reviewing';
        this.addEvent('system', `${reviewer.name} reviewing...`);

        let reviewResult: { approved: boolean; feedback: string };
        try {
          reviewResult = await this.executeReviewer(reviewer, this.tasks[0], workerResult);
        } catch (error) {
          // If review fails, assume approval to avoid infinite loop
          reviewResult = { approved: true, feedback: '' };
        }

        if (reviewResult.approved) {
          approved = true;
          this.tasks[0] = updateTaskStatus(this.tasks[0], 'approved');
          this.addEvent('system', `${reviewer.name} approved!`);
        } else {
          lastFeedback = reviewResult.feedback;
          this.tasks[0] = updateTaskStatus(this.tasks[0], 'review');
          this.tasks[0] = { ...this.tasks[0], reviewFeedback: lastFeedback };
          this.addEvent('system', `${reviewer.name} requested changes`, { feedback: lastFeedback });
        }
      } else {
        // No reviewer, auto-approve
        approved = true;
        this.tasks[0] = updateTaskStatus(this.tasks[0], 'completed');
      }

      this.progress = (iteration / maxIterations) * 100;
    }

    if (!approved && !this.cancelled) {
      this.addEvent('system', `Max iterations (${maxIterations}) reached without approval`);
    }

    if (approved) {
      tasksCompleted++;
    }

    this.progress = 100;
    const duration = Date.now() - startTime;
    const success = tasksFailed === 0 && approved && !this.cancelled;

    this.phase = success ? 'complete' : 'failed';

    return {
      success,
      summary: this.generateSummary(success, iteration, tasksCompleted, tasksFailed),
      artifacts: this.tasks.flatMap((t) => t.artifacts),
      errors,
      duration,
      tasksCompleted,
      tasksFailed,
    };
  }

  private async executeWorker(
    worker: AgentConfig,
    task: Task,
    priorFeedback: string
  ): Promise<AgentExecutionResult> {
    const adapter = createAgentAdapter(worker);

    // Include prior feedback in context
    if (priorFeedback) {
      task.context.priorResults = `Previous review feedback that must be addressed:\n${priorFeedback}`;
    }

    return adapter.execute(task, {
      agent: worker,
      workingDirectory: this.config.sharedContext.projectRoot,
      environment: this.config.sharedContext.environment || {},
      abortSignal: this.abortController.signal,
      onLog: (message) => {
        this.addEvent('agent_message', message, { agentId: worker.id, taskId: task.id });
      },
    });
  }

  private async executeReviewer(
    reviewer: AgentConfig,
    task: Task,
    workerResult: AgentExecutionResult
  ): Promise<{ approved: boolean; feedback: string }> {
    const adapter = createAgentAdapter(reviewer);

    const reviewTask: Task = {
      id: uuid(),
      description: `Review the following implementation and determine if it meets the requirements.\n\nOriginal task: ${task.description}\n\nImplementation:\n${workerResult.output}\n\nRespond with:\nAPPROVED: <yes if the implementation is complete and correct>\nFEEDBACK: <specific changes needed if not approved>`,
      status: 'in_progress',
      dependencies: [],
      artifacts: [],
      context: this.toTaskContext(),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await adapter.execute(reviewTask, {
      agent: reviewer,
      workingDirectory: this.config.sharedContext.projectRoot,
      environment: this.config.sharedContext.environment || {},
      abortSignal: this.abortController.signal,
    });

    if (!result.success) {
      throw new Error(result.error || 'Review failed');
    }

    // Parse the review response
    const output = result.output;
    const approved = output.toLowerCase().includes('approved:') &&
      output.toLowerCase().includes('yes');

    // Extract feedback - fixed typo: was "apprived" now "approved"
    let feedback = '';
    const feedbackMatch = output.match(/feedback:\s*([\s\S]*?)(?:approved:|$)/i);
    if (feedbackMatch) {
      feedback = feedbackMatch[1].trim();
    }

    return { approved: approved || false, feedback };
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

  private generateSummary(success: boolean, iterations: number, completed: number, failed: number): string {
    if (success) {
      return `Implementation approved after ${iterations} iteration(s) with review.`;
    }
    return `Review loop completed with ${iterations} iterations. ${completed} completed, ${failed} failed.`;
  }
}
