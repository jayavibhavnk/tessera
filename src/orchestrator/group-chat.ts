/**
 * Group chat orchestration - peer-to-peer agent collaboration
 *
 * Agents communicate directly with each other in a group chat.
 * A moderator or consensus mechanism determines completion.
 */

import { v4 as uuid } from 'uuid';
import type { SwarmConfig, Task, RunEvent, AgentConfig, TaskContext, OrchestratorPhase } from '../core/types';
import { createTask, updateTaskStatus } from '../core/task';
import type { Runner } from '../runners/base';
import { createAgentAdapter } from '../agents/registry';
import type { AgentExecutionResult, AgentAdapter } from '../agents/types';
import type { Orchestrator, OrchestratorResult, OrchestratorStatus } from './index';

interface ChatMessage {
  id: string;
  from: string;
  content: string;
  timestamp: Date;
}

export class GroupChatOrchestrator implements Orchestrator {
  private config: SwarmConfig;
  private runner: Runner;
  private tasks: Task[] = [];
  private events: RunEvent[] = [];
  private phase: OrchestratorPhase = 'idle';
  private progress = 0;
  private startTime?: Date;
  private cancelled = false;
  private abortController = new AbortController();

  // Group chat state
  private chatHistory: ChatMessage[] = [];
  private agentAdapters: Map<string, AgentAdapter> = new Map();
  private agentVotes: Map<string, 'approve' | 'reject'> = new Map();
  private lastAgreementRound = 0;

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

    // Initialize agent adapters
    for (const agent of this.config.agents) {
      this.agentAdapters.set(agent.id, createAgentAdapter(agent));
    }

    const moderator = this.config.agents.find(
      (a) => a.id === this.config.orchestrator.options?.moderatorId
    );

    this.addEvent('system', 'Group chat orchestration initialized', {
      agentCount: this.config.agents.length,
      moderator: moderator?.name || 'None (consensus-based)',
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

    const maxRounds = this.config.orchestrator.options?.reviewIterations || 5;
    const moderator = this.config.agents.find(
      (a) => a.id === this.config.orchestrator.options?.moderatorId
    );

    // Create main task
    const mainTask = createTask(prompt, this.toTaskContext(), []);
    this.tasks.push(mainTask);

    // Initialize chat with the prompt
    this.addSystemMessage(`Task: ${prompt}`);

    let round = 0;
    let consensus = false;
    let finalOutput = '';

    while (round < maxRounds && !consensus && !this.cancelled) {
      round++;
      this.phase = 'executing';
      this.progress = (round / maxRounds) * 100;

      this.addEvent('system', `Group chat round ${round}/${maxRounds}`);

      // Each agent contributes to the discussion
      for (const agent of this.config.agents) {
        if (this.cancelled) break;

        this.addEvent('agent_message', `${agent.name} is thinking...`, { agentId: agent.id });

        try {
          const contribution = await this.getAgentContribution(agent, prompt);

          this.addChatMessage(agent.name, contribution);
          this.addEvent('agent_message', `${agent.name}: ${contribution.substring(0, 100)}...`, {
            agentId: agent.id,
          });

          finalOutput += `\n\n${agent.name}:\n${contribution}`;
        } catch (error) {
          const errorMsg = error instanceof Error ? error.message : String(error);
          errors.push(`${agent.name}: ${errorMsg}`);
          this.addChatMessage(agent.name, `[Error: ${errorMsg}]`);
        }
      }

      // Check for consensus or use moderator
      if (moderator) {
        this.phase = 'reviewing';
        consensus = await this.checkModeratorConsensus(moderator, finalOutput);
      } else {
        // Check for implicit consensus based on agent agreement
        consensus = this.checkAgentAgreement();
      }
    }

    if (consensus) {
      tasksCompleted++;
      this.tasks[0] = updateTaskStatus(this.tasks[0], 'completed');
      this.addEvent('system', 'Consensus reached!');
    } else if (this.cancelled) {
      this.phase = 'failed';
      this.addEvent('system', 'Execution cancelled');
    } else {
      this.addEvent('system', `Max rounds (${maxRounds}) reached without full consensus`);
      // Still mark as completed since agents have contributed
      tasksCompleted++;
      this.tasks[0] = updateTaskStatus(this.tasks[0], 'completed');
    }

    this.progress = 100;
    const duration = Date.now() - startTime;

    return {
      success: tasksFailed === 0 && !this.cancelled,
      summary: this.generateSummary(consensus, round, finalOutput),
      artifacts: this.tasks.flatMap((t) => t.artifacts),
      errors,
      duration,
      tasksCompleted,
      tasksFailed,
    };
  }

  private async getAgentContribution(agent: AgentConfig, taskPrompt: string): Promise<string> {
    const adapter = this.agentAdapters.get(agent.id);
    if (!adapter) {
      throw new Error(`No adapter for agent ${agent.id}`);
    }

    // Build context from chat history
    const chatContext = this.chatHistory
      .slice(-10) // Last 10 messages
      .map((m) => `${m.from}: ${m.content}`)
      .join('\n');

    const task: Task = {
      id: uuid(),
      description: `Contribute to this discussion about: ${taskPrompt}\n\nRecent chat:\n${chatContext}`,
      status: 'in_progress',
      dependencies: [],
      artifacts: [],
      context: this.toTaskContext(),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await adapter.execute(task, {
      agent,
      workingDirectory: this.config.sharedContext.projectRoot,
      environment: this.config.sharedContext.environment || {},
      abortSignal: this.abortController.signal,
    });

    if (!result.success) {
      throw new Error(result.error || 'Contribution failed');
    }

    return result.output;
  }

  private async checkModeratorConsensus(
    moderator: AgentConfig,
    discussion: string
  ): Promise<boolean> {
    const adapter = this.agentAdapters.get(moderator.id);
    if (!adapter) {
      return false;
    }

    const task: Task = {
      id: uuid(),
      description: `Review this group discussion and determine if consensus has been reached.\n\nDiscussion:\n${discussion}\n\nRespond with CONSENSUS: YES if the agents have reached agreement, or CONSENSUS: NO if more discussion is needed.`,
      status: 'in_progress',
      dependencies: [],
      artifacts: [],
      context: this.toTaskContext(),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await adapter.execute(task, {
      agent: moderator,
      workingDirectory: this.config.sharedContext.projectRoot,
      environment: this.config.sharedContext.environment || {},
      abortSignal: this.abortController.signal,
    });

    if (!result.success) {
      return false;
    }

    return result.output.toLowerCase().includes('consensus: yes');
  }

  private checkAgentAgreement(): boolean {
    // After at least 2 rounds, check if agents have reached agreement
    // Agreement is measured by agents explicitly stating "AGREE" or "APPROVED" in their responses
    const recentMessages = this.chatHistory.slice(-this.config.agents.length);
    let approvals = 0;
    let rejections = 0;

    for (const msg of recentMessages) {
      const content = msg.content.toLowerCase();
      if (content.includes('agree') || content.includes('approved') || content.includes('consensus')) {
        approvals++;
      } else if (content.includes('disagree') || content.includes('rejected') || content.includes('needs more')) {
        rejections++;
      }
    }

    const totalAgents = this.config.agents.length;
    const threshold = Math.ceil(totalAgents * 0.6); // 60% approval needed

    // Track if agreement has been stable for 2 consecutive rounds
    if (approvals >= threshold && rejections < threshold / 2) {
      if (this.lastAgreementRound === 0) {
        this.lastAgreementRound = 1;
      } else {
        // Stable agreement for consecutive rounds
        return true;
      }
    } else {
      this.lastAgreementRound = 0;
    }

    // Fallback to max rounds
    return false;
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
    this.agentAdapters.clear();
    this.chatHistory = [];
    this.agentVotes.clear();
    this.lastAgreementRound = 0;
  }

  private addChatMessage(from: string, content: string): void {
    this.chatHistory.push({
      id: uuid(),
      from,
      content,
      timestamp: new Date(),
    });

    // Store as artifact
    if (this.tasks[0]) {
      this.tasks[0].artifacts.push({
        type: 'message',
        content: `${from}: ${content}`,
      });
    }
  }

  private addSystemMessage(content: string): void {
    this.addChatMessage('SYSTEM', content);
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

  private generateSummary(consensus: boolean, rounds: number, output: string): string {
    if (consensus) {
      return `Group discussion reached consensus after ${rounds} round(s).`;
    }
    return `Group discussion completed after ${rounds} round(s) with ${this.config.agents.length} agents participating.`;
  }
}
