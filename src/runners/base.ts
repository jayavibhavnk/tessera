/**
 * Base runner interface - defines contract for all execution runners
 */

import type { AgentConfig, Task } from '../core/types';
import type { AgentExecutionResult, ExecutionContext } from '../agents/types';

export interface RunnerConfig {
  maxParallel: number;
  timeout?: number;
}

export interface Runner {
  /**
   * Initialize the runner (e.g., create tmux session, warm up Modal)
   */
  initialize(): Promise<void>;

  /**
   * Execute a task with a specific agent
   */
  execute(
    agent: AgentConfig,
    task: Task,
    context: ExecutionContext
  ): Promise<AgentExecutionResult>;

  /**
   * Execute multiple tasks in parallel
   */
  executeParallel(
    agents: AgentConfig[],
    tasks: Task[],
    context: ExecutionContext
  ): Promise<AgentExecutionResult[]>;

  /**
   * Get current status of running tasks
   */
  getStatus(): RunnerStatus;

  /**
   * Clean up all resources
   */
  cleanup(): Promise<void>;
}

export interface RunnerStatus {
  running: number;
  queued: number;
  completed: number;
  failed: number;
  workers: WorkerStatus[];
}

export interface WorkerStatus {
  id: string;
  taskId?: string;
  agentId: string;
  status: 'idle' | 'busy' | 'starting' | 'stopping';
  startedAt?: Date;
  currentAction?: string;
}

export interface TaskQueueItem {
  id: string;
  task: Task;
  agent: AgentConfig;
  context: ExecutionContext;
  priority: number;
  addedAt: Date;
}
