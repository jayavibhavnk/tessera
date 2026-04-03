/**
 * Agent messaging system
 *
 * Allows agents to communicate with each other
 * through an event emitter based message bus.
 */

import { EventEmitter } from 'events';
import type { AgentMessage } from './types';
import { v4 as uuid } from 'uuid';

export interface MessagingConfig {
  persistMessages?: boolean;
  maxHistory?: number;
}

export class AgentMessaging extends EventEmitter {
  private messages: AgentMessage[] = [];
  private config: Required<MessagingConfig>;
  private subscriptions: Map<string, Set<string>> = new Map(); // agentId -> set of message types

  constructor(config: MessagingConfig = {}) {
    super();
    this.config = {
      persistMessages: config.persistMessages ?? true,
      maxHistory: config.maxHistory ?? 1000,
    };
  }

  /**
   * Send a message from one agent to another (or broadcast)
   */
  async send(message: Omit<AgentMessage, 'id' | 'timestamp'>): Promise<AgentMessage> {
    const fullMessage: AgentMessage = {
      ...message,
      id: uuid(),
      timestamp: new Date(),
    };

    // Store message
    if (this.config.persistMessages) {
      this.messages.push(fullMessage);
      this.trimHistory();
    }

    // Emit to subscribers
    this.emit('message', fullMessage);

    // Emit to specific recipient
    if (message.to !== 'broadcast') {
      this.emit(`message:${message.to}`, fullMessage);
    } else {
      this.emit('broadcast', fullMessage);
    }

    return fullMessage;
  }

  /**
   * Subscribe to messages for an agent
   */
  subscribe(agentId: string, messageTypes?: AgentMessage['type'][]): void {
    if (!this.subscriptions.has(agentId)) {
      this.subscriptions.set(agentId, new Set());
    }

    const types = messageTypes || ['task', 'result', 'review', 'status', 'error', 'approval'];
    for (const type of types) {
      this.subscriptions.get(agentId)!.add(type);
    }
  }

  /**
   * Unsubscribe an agent
   */
  unsubscribe(agentId: string): void {
    this.subscriptions.delete(agentId);
  }

  /**
   * Get messages for a specific agent
   */
  getMessages(agentId: string, types?: AgentMessage['type'][]): AgentMessage[] {
    return this.messages.filter((msg) => {
      if (msg.to !== agentId && msg.to !== 'broadcast') return false;
      if (msg.from === agentId) return false; // Don't show own messages
      if (types && !types.includes(msg.type)) return false;
      return true;
    });
  }

  /**
   * Get message history
   */
  getHistory(limit?: number): AgentMessage[] {
    if (limit) {
      return this.messages.slice(-limit);
    }
    return [...this.messages];
  }

  /**
   * Clear message history
   */
  clearHistory(): void {
    this.messages = [];
  }

  /**
   * Send a task message
   */
  async sendTask(
    from: string,
    to: string,
    taskDescription: string,
    taskId: string
  ): Promise<AgentMessage> {
    return this.send({
      from,
      to,
      type: 'task',
      payload: { description: taskDescription, taskId },
    });
  }

  /**
   * Send a result message
   */
  async sendResult(
    from: string,
    to: string,
    result: unknown,
    taskId: string
  ): Promise<AgentMessage> {
    return this.send({
      from,
      to,
      type: 'result',
      payload: { result, taskId },
    });
  }

  /**
   * Send a review message
   */
  async sendReview(
    from: string,
    to: string,
    approved: boolean,
    feedback: string,
    taskId: string
  ): Promise<AgentMessage> {
    return this.send({
      from,
      to,
      type: 'review',
      payload: { approved, feedback, taskId },
    });
  }

  /**
   * Send a status update
   */
  async sendStatus(
    from: string,
    to: string | 'broadcast',
    status: string,
    progress?: number
  ): Promise<AgentMessage> {
    return this.send({
      from,
      to,
      type: 'status',
      payload: { status, progress },
    });
  }

  /**
   * Send an error message
   */
  async sendError(
    from: string,
    to: string | 'broadcast',
    error: string,
    taskId?: string
  ): Promise<AgentMessage> {
    return this.send({
      from,
      to,
      type: 'error',
      payload: { error, taskId },
    });
  }

  /**
   * Request approval from another agent
   */
  async requestApproval(
    from: string,
    to: string,
    taskId: string,
    reason: string
  ): Promise<AgentMessage> {
    return this.send({
      from,
      to,
      type: 'approval',
      payload: { taskId, reason },
    });
  }

  private trimHistory(): void {
    if (this.messages.length > this.config.maxHistory) {
      this.messages = this.messages.slice(-this.config.maxHistory);
    }
  }
}

// Singleton instance
let globalMessaging: AgentMessaging | null = null;

export function getMessaging(): AgentMessaging {
  if (!globalMessaging) {
    globalMessaging = new AgentMessaging();
  }
  return globalMessaging;
}

export function createMessaging(config?: MessagingConfig): AgentMessaging {
  return new AgentMessaging(config);
}
