/**
 * Orchestrator factory - creates orchestrators based on pattern
 */

import type { SwarmConfig, OrchestrationPattern } from '../core/types';
import type { Runner } from '../runners/base';

import { SequentialOrchestrator } from './sequential';
import { ParallelOrchestrator } from './parallel';
import { HierarchicalOrchestrator } from './hierarchical';
import { ReviewLoopOrchestrator } from './review-loop';
import { GroupChatOrchestrator } from './group-chat';

export interface Orchestrator {
  /**
   * Initialize the orchestrator
   */
  initialize(): Promise<void>;

  /**
   * Execute the swarm with a given prompt
   */
  execute(prompt: string): Promise<OrchestratorResult>;

  /**
   * Get current execution status
   */
  getStatus(): OrchestratorStatus;

  /**
   * Cancel current execution
   */
  cancel(): Promise<void>;

  /**
   * Clean up resources
   */
  cleanup(): Promise<void>;
}

export interface OrchestratorResult {
  success: boolean;
  summary: string;
  artifacts: unknown[];
  errors: string[];
  duration: number;
  tasksCompleted: number;
  tasksFailed: number;
}

export interface OrchestratorStatus {
  pattern: OrchestrationPattern;
  phase: 'idle' | 'initializing' | 'planning' | 'executing' | 'aggregating' | 'complete' | 'failed';
  currentTask?: string;
  progress: number;
  agents: AgentStatus[];
}

export interface AgentStatus {
  id: string;
  name: string;
  status: 'idle' | 'busy' | 'waiting' | 'error';
  currentTask?: string;
  lastActivity?: Date;
}

/**
 * Create an orchestrator based on the swarm config
 */
export function createOrchestrator(
  config: SwarmConfig,
  runner: Runner
): Orchestrator {
  switch (config.orchestrator.type) {
    case 'sequential':
      return new SequentialOrchestrator(config, runner);
    case 'parallel':
      return new ParallelOrchestrator(config, runner);
    case 'hierarchical':
      return new HierarchicalOrchestrator(config, runner);
    case 'review-loop':
      return new ReviewLoopOrchestrator(config, runner);
    case 'group-chat':
      return new GroupChatOrchestrator(config, runner);
    default:
      throw new Error(`Unknown orchestration pattern: ${config.orchestrator.type}`);
  }
}
