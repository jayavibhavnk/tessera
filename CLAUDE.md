# Tessera - Claude Code Context

Tessera is a multi-agent coding orchestration system. When working in this codebase, keep these guidelines in mind:

## Project Structure

```
src/
├── core/           # Core types, task management, config, results
├── agents/         # Agent adapters (Claude Code, Codex, Cline)
├── runners/        # Execution runners (local tmux, Modal cloud)
├── orchestrator/   # Orchestration patterns (sequential, parallel, etc.)
├── cli/            # Command-line interface
└── index.ts        # Main entry point

config/
├── swarms/         # Team configuration files
└── templates/      # Team templates
```

## Key Concepts

1. **Agents**: Coding AIs (Claude Code, Codex, Cline) with adapters
2. **Tasks**: Atomic units of work assigned to agents
3. **Team/Swarm**: A configured team of agents with an orchestration pattern
4. **Orchestrator**: Coordinates agent execution (5 patterns available)
5. **Runner**: Executes agents locally (tmux) or remotely (Modal)

## Orchestration Patterns

- **sequential**: Tasks complete one-by-one, output feeds next
- **parallel**: Tasks run concurrently, independent execution
- **hierarchical**: Leader decomposes, workers execute, leader aggregates
- **review-loop**: Worker -> Reviewer -> Iterate until approved
- **group-chat**: Agents discuss peer-to-peer, consensus-based

## Working on This Codebase

- Use TypeScript strict mode
- Commit frequently with descriptive messages
- Run `npm run build` after changes
- Test CLI with `npm run dev`

## Important Notes

- This project is in early development (v0.1.0)
- Modal runner is a stub - actual Modal SDK integration needed
- UI is not yet implemented - only CLI available
- Git worktree isolation planned but not yet implemented
