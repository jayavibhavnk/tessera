#!/usr/bin/env node

/**
 * CLI - Command-line interface for Tessera
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import {
  type SwarmConfig,
  type OrchestrationPattern,
  getDefaultSwarmConfig,
  validateSwarmConfig,
  saveSwarmConfig,
  loadSwarmConfig,
  listSwarmConfigs,
  deleteSwarmConfig,
} from '../core';
import { getAgentRegistry } from '../agents';
import { LocalRunner } from '../runners';
import { createOrchestrator } from '../orchestrator';
import { formatDuration } from '../core/result';

interface CLIOptions {
  command: 'run' | 'create' | 'list' | 'delete' | 'agent-check';
  swarmId?: string;
  prompt?: string;
  pattern?: OrchestrationPattern;
  verbose?: boolean;
}

export async function runCLI(args: string[]): Promise<void> {
  const options = parseArgs(args);

  if (!options.command) {
    printHelp();
    return;
  }

  switch (options.command) {
    case 'run':
      await cmdRun(options);
      break;
    case 'create':
      await cmdCreate(options);
      break;
    case 'list':
      await cmdList();
      break;
    case 'delete':
      await cmdDelete(options);
      break;
    case 'agent-check':
      await cmdAgentCheck();
      break;
  }
}

function parseArgs(args: string[]): CLIOptions {
  const options: CLIOptions = { command: args[0] as CLIOptions['command'] };

  for (let i = 1; i < args.length; i++) {
    const arg = args[i];
    switch (arg) {
      case '--swarm':
      case '-s':
        options.swarmId = args[++i];
        break;
      case '--prompt':
      case '-p':
        options.prompt = args[++i];
        break;
      case '--pattern':
        options.pattern = args[++i] as OrchestrationPattern;
        break;
      case '--verbose':
      case '-v':
        options.verbose = true;
        break;
    }
  }

  return options;
}

async function cmdRun(options: CLIOptions): Promise<void> {
  if (!options.swarmId) {
    console.error('Error: --swarm <id> required');
    process.exit(1);
  }

  if (!options.prompt) {
    console.error('Error: --prompt <text> required');
    process.exit(1);
  }

  console.log('='.repeat(60));
  console.log('Tessera - Running');
  console.log('='.repeat(60));
  console.log(`Swarm: ${options.swarmId}`);
  console.log(`Prompt: ${options.prompt}`);
  console.log('');

  // Load swarm config
  const swarm = await loadSwarmConfig(options.swarmId);
  if (!swarm) {
    console.error(`Swarm not found: ${options.swarmId}`);
    process.exit(1);
  }

  // Override prompt
  swarm.description = options.prompt;

  // Initialize runner
  const runner = new LocalRunner({
    tmuxSession: `tessera-${swarm.id}`,
    baseDirectory: swarm.sharedContext.projectRoot,
    maxParallel: swarm.execution.maxParallel,
  });

  // Create orchestrator
  const orchestrator = createOrchestrator(swarm, runner);

  try {
    await orchestrator.initialize();

    console.log('Starting execution...\n');

    const result = await orchestrator.execute(options.prompt);

    console.log('');
    console.log('='.repeat(60));
    console.log('Results');
    console.log('='.repeat(60));
    console.log(`Status: ${result.success ? '✅ SUCCESS' : '❌ FAILED'}`);
    console.log(`Duration: ${formatDuration(result.duration)}`);
    console.log(`Tasks: ${result.tasksCompleted} completed, ${result.tasksFailed} failed`);
    console.log('');
    console.log('Summary:');
    console.log(result.summary);

    if (result.errors.length > 0) {
      console.log('');
      console.log('Errors:');
      for (const error of result.errors) {
        console.log(`  - ${error}`);
      }
    }

    if (options.verbose && result.artifacts.length > 0) {
      console.log('');
      console.log('Artifacts:');
      for (const artifact of result.artifacts) {
        console.log(`  - ${artifact}`);
      }
    }

    await orchestrator.cleanup();
  } catch (error) {
    console.error('Execution failed:', error);
    await orchestrator.cleanup();
    process.exit(1);
  }
}

async function cmdCreate(options: CLIOptions): Promise<void> {
  const projectRoot = process.cwd();

  // Get pattern
  const pattern = options.pattern || 'sequential';

  // Create default swarm
  const swarm = getDefaultSwarmConfig(projectRoot, {
    name: `swarm-${Date.now()}`,
    orchestrator: {
      type: pattern,
      options: {
        maxRetries: 3,
        timeout: 300000,
      },
    },
  });

  // Validate
  const errors = validateSwarmConfig(swarm);
  if (errors.length > 0) {
    console.error('Validation errors:');
    for (const err of errors) {
      console.error(`  - ${err.field}: ${err.message}`);
    }
    process.exit(1);
  }

  // Save
  await saveSwarmConfig(swarm);

  console.log(`Created swarm: ${swarm.id}`);
  console.log(`  Name: ${swarm.name}`);
  console.log(`  Pattern: ${pattern}`);
  console.log(`  Agents: ${swarm.agents.length}`);
  console.log('');
  console.log('To run: tessera run --swarm ' + swarm.id + ' --prompt "your task"');
}

async function cmdList(): Promise<void> {
  const swarms = await listSwarmConfigs();

  if (swarms.length === 0) {
    console.log('No swarms found. Create one with: tessera create');
    return;
  }

  console.log('Swarms:');
  console.log('');
  for (const swarm of swarms) {
    console.log(`  ${swarm.id}`);
    console.log(`    Name: ${swarm.name}`);
    console.log(`    Pattern: ${swarm.orchestrator.type}`);
    console.log(`    Agents: ${swarm.agents.length}`);
    console.log(`    Updated: ${swarm.updatedAt.toLocaleString()}`);
    console.log('');
  }
}

async function cmdDelete(options: CLIOptions): Promise<void> {
  if (!options.swarmId) {
    console.error('Error: --swarm <id> required');
    process.exit(1);
  }

  const deleted = await deleteSwarmConfig(options.swarmId);

  if (deleted) {
    console.log(`Deleted swarm: ${options.swarmId}`);
  } else {
    console.error(`Swarm not found: ${options.swarmId}`);
    process.exit(1);
  }
}

async function cmdAgentCheck(): Promise<void> {
  const registry = getAgentRegistry();

  console.log('Checking agent availability...\n');

  for (const type of registry.list()) {
    const info = registry.getTypeInfo(type);
    console.log(`${info.icon} ${info.name}`);

    // Create a test agent config
    const config = {
      id: 'test',
      name: 'Test',
      color: '#000',
      adapter: { type: type as any, command: type },
      role: 'worker' as const,
      capabilities: ['fullstack'],
    };

    try {
      const adapter = registry.create(config);
      const check = await adapter.checkAvailability();

      if (check.available) {
        console.log(`  ✅ Available${check.version ? ` (${check.version})` : ''}`);
      } else {
        console.log(`  ❌ Not available: ${check.reason}`);
      }
    } catch (error) {
      console.log(`  ❌ Error: ${error}`);
    }

    console.log('');
  }
}

function printHelp(): void {
  console.log(`
Tessera - Multi-Agent Coding Orchestration

Usage:
  tessera <command> [options]

Commands:
  run          Execute a team with a prompt
  create       Create a new team configuration
  list         List all teams
  delete       Delete a team
  agent-check  Check which agents are available

Options:
  --swarm <id>     Team ID (for run/delete)
  --prompt <text>  Prompt/task to execute
  --pattern <type> Orchestration pattern (for create)
  --verbose        Verbose output

Patterns:
  sequential    Tasks execute one after another
  parallel      Tasks execute concurrently
  hierarchical   Leader/worker pattern
  review-loop    Worker -> Review -> Iterate
  group-chat     Peer-to-peer discussion

Examples:
  tessera create --pattern sequential
  tessera run --swarm abc123 --prompt "Add user auth"
  tessera agent-check
`);
}

// Run CLI if executed directly
runCLI(process.argv.slice(2)).catch((err) => {
  console.error('CLI error:', err);
  process.exit(1);
});
