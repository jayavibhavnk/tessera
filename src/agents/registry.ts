/**
 * Agent registry - manages agent adapters
 */

import type { AgentConfig, AgentAdapterType } from '../core/types';
import type { AgentAdapter, AdapterFactory, AgentAdapterRegistry } from './types';
import { ClaudeCodeAdapter, createClaudeCodeAdapter } from './claude-code';
import { CodexAdapter, createCodexAdapter } from './codex';
import { ClineAdapter, createClineAdapter } from './cline';

export class AgentRegistry implements AgentAdapterRegistry {
  private factories = new Map<string, AdapterFactory>();

  constructor() {
    // Register built-in adapters
    this.register('claude-code', createClaudeCodeAdapter);
    this.register('codex', createCodexAdapter);
    this.register('cline', createClineAdapter);
  }

  register(type: string, factory: AdapterFactory): void {
    this.factories.set(type, factory);
  }

  get(type: string): AdapterFactory | undefined {
    return this.factories.get(type);
  }

  list(): string[] {
    return Array.from(this.factories.keys());
  }

  create(config: AgentConfig): AgentAdapter {
    const factory = this.factories.get(config.adapter.type);

    if (!factory) {
      throw new Error(`Unknown agent adapter type: ${config.adapter.type}. Available: ${this.list().join(', ')}`);
    }

    return factory(config);
  }

  /**
   * Get all supported agent types
   */
  getSupportedTypes(): AgentAdapterType[] {
    return ['claude-code', 'codex', 'cline', 'custom'] as AgentAdapterType[];
  }

  /**
   * Get display info for an agent type
   */
  getTypeInfo(type: string): { name: string; description: string; icon: string } {
    const info: Record<string, { name: string; description: string; icon: string }> = {
      'claude-code': {
        name: 'Claude Code',
        description: 'Anthropic\'s CLI agent with Claude models',
        icon: '🤖',
      },
      'codex': {
        name: 'OpenAI Codex',
        description: 'OpenAI\'s coding agent powered by GPT-4',
        icon: '💻',
      },
      'cline': {
        name: 'Cline',
        description: 'Anthropic\'s open-source coding agent',
        icon: '⚡',
      },
      'custom': {
        name: 'Custom',
        description: 'Run any CLI command as an agent',
        icon: '🔧',
      },
    };

    return info[type] || { name: type, description: 'Custom agent', icon: '🤖' };
  }
}

// Singleton instance
let globalRegistry: AgentRegistry | null = null;

export function getAgentRegistry(): AgentRegistry {
  if (!globalRegistry) {
    globalRegistry = new AgentRegistry();
  }
  return globalRegistry;
}

export function createAgentAdapter(config: AgentConfig): AgentAdapter {
  return getAgentRegistry().create(config);
}
