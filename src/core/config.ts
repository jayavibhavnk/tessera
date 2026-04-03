/**
 * Configuration management - validation, defaults, and persistence
 */

import { readFile, writeFile, mkdir } from 'fs/promises';
import { existsSync } from 'fs';
import { join, dirname } from 'path';
import type {
  SwarmConfig,
  AgentConfig,
  OrchestratorConfig,
  SharedContext,
  ExecutionConfig,
  PersistenceConfig,
} from './types';

// ============================================================================
// Validation
// ============================================================================

export interface ValidationError {
  field: string;
  message: string;
}

export function validateAgentConfig(agent: AgentConfig): ValidationError[] {
  const errors: ValidationError[] = [];

  if (!agent.id || agent.id.trim() === '') {
    errors.push({ field: 'id', message: 'Agent ID is required' });
  }

  if (!agent.name || agent.name.trim() === '') {
    errors.push({ field: 'name', message: 'Agent name is required' });
  }

  if (!agent.adapter?.command || agent.adapter.command.trim() === '') {
    errors.push({ field: 'adapter.command', message: 'Adapter command is required' });
  }

  if (!agent.adapter?.type) {
    errors.push({ field: 'adapter.type', message: 'Adapter type is required' });
  }

  if (!agent.role) {
    errors.push({ field: 'role', message: 'Agent role is required' });
  }

  if (!agent.capabilities || agent.capabilities.length === 0) {
    errors.push({
      field: 'capabilities',
      message: 'At least one capability is required',
    });
  }

  // Validate hex color
  if (agent.color && !/^#[0-9A-Fa-f]{6}$/.test(agent.color)) {
    errors.push({ field: 'color', message: 'Color must be a valid hex color (e.g., #3B82F6)' });
  }

  return errors;
}

export function validateSwarmConfig(swarm: SwarmConfig): ValidationError[] {
  const errors: ValidationError[] = [];

  if (!swarm.id || swarm.id.trim() === '') {
    errors.push({ field: 'id', message: 'Swarm ID is required' });
  }

  if (!swarm.name || swarm.name.trim() === '') {
    errors.push({ field: 'name', message: 'Swarm name is required' });
  }

  if (!swarm.orchestrator?.type) {
    errors.push({ field: 'orchestrator.type', message: 'Orchestrator type is required' });
  }

  if (!swarm.agents || swarm.agents.length === 0) {
    errors.push({ field: 'agents', message: 'At least one agent is required' });
  }

  // Validate each agent
  for (const agent of swarm.agents) {
    const agentErrors = validateAgentConfig(agent);
    for (const err of agentErrors) {
      errors.push({ field: `agents.${err.field}`, message: err.message });
    }
  }

  // Validate orchestrator must have an orchestrator agent
  if (swarm.orchestrator?.type !== 'parallel') {
    const hasOrchestrator = swarm.agents.some((a) => a.role === 'orchestrator');
    if (!hasOrchestrator) {
      errors.push({
        field: 'agents',
        message: 'Swarm needs at least one orchestrator agent (for non-parallel patterns)',
      });
    }
  }

  return errors;
}

// ============================================================================
// Defaults
// ============================================================================

export function getDefaultAgentConfig(overrides: Partial<AgentConfig> = {}): AgentConfig {
  return {
    id: `agent-${Date.now()}`,
    name: 'New Agent',
    color: '#8B5CF6',
    adapter: {
      type: 'claude-code',
      command: 'claude-code',
    },
    role: 'worker',
    capabilities: ['fullstack'],
    maxConcurrency: 1,
    temperature: 0.7,
    ...overrides,
  };
}

export function getDefaultOrchestratorConfig(): OrchestratorConfig {
  return {
    type: 'sequential',
    options: {
      maxRetries: 3,
      timeout: 300000, // 5 minutes
      approvalRequired: false,
    },
  };
}

export function getDefaultSharedContext(projectRoot: string): SharedContext {
  return {
    projectRoot,
    filePatterns: ['**/*'],
    excludes: [
      'node_modules/**',
      '.git/**',
      'dist/**',
      'build/**',
      '*.log',
      '.env',
    ],
    environment: {},
  };
}

export function getDefaultExecutionConfig(): ExecutionConfig {
  return {
    runner: 'local',
    maxParallel: 3,
  };
}

export function getDefaultPersistenceConfig(): PersistenceConfig {
  return {
    saveLogs: true,
    saveArtifacts: true,
    resultsDirectory: '.agent-swarm/results',
  };
}

export function getDefaultSwarmConfig(
  projectRoot: string,
  overrides: Partial<SwarmConfig> = {}
): SwarmConfig {
  const now = new Date();
  return {
    id: `swarm-${Date.now()}`,
    name: 'New Swarm',
    version: '1.0.0',
    orchestrator: getDefaultOrchestratorConfig(),
    agents: [getDefaultAgentConfig({ role: 'orchestrator', name: 'Main Orchestrator' })],
    sharedContext: getDefaultSharedContext(projectRoot),
    execution: getDefaultExecutionConfig(),
    persistence: getDefaultPersistenceConfig(),
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

// ============================================================================
// Persistence
// ============================================================================

export async function saveSwarmConfig(
  swarm: SwarmConfig,
  directory: string = './config/swarms'
): Promise<void> {
  const filePath = join(directory, `${swarm.id}.json`);
  const dirPath = dirname(filePath);

  if (!existsSync(dirPath)) {
    await mkdir(dirPath, { recursive: true });
  }

  await writeFile(filePath, JSON.stringify(swarm, null, 2), 'utf-8');
}

export async function loadSwarmConfig(
  swarmId: string,
  directory: string = './config/swarms'
): Promise<SwarmConfig | null> {
  const filePath = join(directory, `${swarmId}.json`);

  if (!existsSync(filePath)) {
    return null;
  }

  const content = await readFile(filePath, 'utf-8');
  const swarm = JSON.parse(content) as SwarmConfig;

  // Restore Date objects
  swarm.createdAt = new Date(swarm.createdAt);
  swarm.updatedAt = new Date(swarm.updatedAt);

  return swarm;
}

export async function listSwarmConfigs(
  directory: string = './config/swarms'
): Promise<SwarmConfig[]> {
  if (!existsSync(directory)) {
    return [];
  }

  const { readdir } = await import('fs/promises');
  const files = await readdir(directory);
  const swarms: SwarmConfig[] = [];

  for (const file of files) {
    if (file.endsWith('.json')) {
      const content = await readFile(join(directory, file), 'utf-8');
      const swarm = JSON.parse(content) as SwarmConfig;
      swarm.createdAt = new Date(swarm.createdAt);
      swarm.updatedAt = new Date(swarm.updatedAt);
      swarms.push(swarm);
    }
  }

  return swarms;
}

export async function deleteSwarmConfig(
  swarmId: string,
  directory: string = './config/swarms'
): Promise<boolean> {
  const filePath = join(directory, `${swarmId}.json`);

  if (!existsSync(filePath)) {
    return false;
  }

  const { unlink } = await import('fs/promises');
  await unlink(filePath);
  return true;
}

// ============================================================================
// Import/Export
// ============================================================================

export function exportSwarmToJson(swarm: SwarmConfig): string {
  return JSON.stringify(swarm, null, 2);
}

export function importSwarmFromJson(json: string): SwarmConfig {
  const swarm = JSON.parse(json) as SwarmConfig;

  // Validate
  const errors = validateSwarmConfig(swarm);
  if (errors.length > 0) {
    throw new Error(
      `Invalid swarm config: ${errors.map((e) => e.message).join(', ')}`
    );
  }

  return swarm;
}
