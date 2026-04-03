/**
 * Agent-specific types
 */

import type { AgentConfig, Task, AgentMessage } from '../core/types';

/**
 * Result from an agent execution
 */
export interface AgentExecutionResult {
  success: boolean;
  taskId: string;
  output: string;
  artifacts: {
    path?: string;
    content?: string;
    diff?: string;
  }[];
  error?: string;
  duration: number;
}

/**
 * Agent adapter interface - all agent runners must implement this
 */
export interface AgentAdapter {
  /**
   * Unique identifier for this adapter type
   */
  readonly type: string;

  /**
   * Check if the agent is available (installed, configured, etc.)
   */
  checkAvailability(): Promise<AvailabilityCheck>;

  /**
   * Execute a task with this agent
   */
  execute(task: Task, context: ExecutionContext): Promise<AgentExecutionResult>;

  /**
   * Send a message to this agent (for inter-agent communication)
   */
  sendMessage(message: AgentMessage): Promise<void>;

  /**
   * Get the agent's inbox messages
   */
  getInbox(): Promise<AgentMessage[]>;

  /**
   * Clean up resources used by this agent
   */
  cleanup(): Promise<void>;
}

/**
 * Check result for agent availability
 */
export interface AvailabilityCheck {
  available: boolean;
  reason?: string;
  version?: string;
}

/**
 * Context passed to agent execution
 */
export interface ExecutionContext {
  agent: AgentConfig;
  workingDirectory: string;
  environment: Record<string, string>;
  onLog?: (message: string) => void;
  onProgress?: (progress: number, message: string) => void;
  abortSignal?: AbortSignal;
}

/**
 * Agent adapter registration
 */
export interface AgentAdapterRegistry {
  register(type: string, adapterFactory: AdapterFactory): void;
  get(type: string): AdapterFactory | undefined;
  list(): string[];
  create(config: AgentConfig): AgentAdapter;
}

export type AdapterFactory = (config: AgentConfig) => AgentAdapter;
