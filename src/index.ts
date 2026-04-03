/**
 * Agent Swarm - Main Entry Point
 *
 * A multi-agent orchestration system for coding tasks
 */

import { runCLI } from './cli';

// Run CLI if this is the main module
if (require.main === module) {
  const args = process.argv.slice(2);
  runCLI(args).catch((error) => {
    console.error('Fatal error:', error);
    process.exit(1);
  });
}

// Export everything for programmatic use
export * from './core';
export * from './agents';
export * from './runners';
export * from './orchestrator';

export { runCLI };
