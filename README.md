# Tessera

> Where multiple AI coding agents become one cohesive force

Tessera is a multi-agent coding orchestration system that coordinates AI coding agents (Claude Code, Codex, Cline, and more) to collaborate on software projects. Like the tesserae of a mosaic, each agent contributes a unique piece—together they form something greater than any single agent could achieve alone.

## Features

- **Multiple Orchestration Patterns**: Sequential, parallel, hierarchical, review-loop, and group-chat
- **Agent Agnostic**: Works with Claude Code CLI, OpenAI Codex, Cline, and custom agents
- **Local or Cloud**: Run agents locally via tmux or deploy to Modal for GPU-accelerated execution
- **Git Worktree Isolation**: Each agent works on an isolated git branch
- **Real-time Monitoring**: Track progress and inter-agent communication

## Installation

```bash
npm install
npm run build
```

## Quick Start

```bash
# Check available agents
tessera agent-check

# Create a new team
tessera create --pattern review-loop

# Run a task
tessera run --swarm <id> --prompt "Add user authentication"
```

## The Name

**Tessera** (noun): One of the small pieces of stone, glass, or other material that form a mosaic. Each tessera is incomplete on its own—but together, they create something beautiful and complete.

In Tessera, each AI agent is a tessera: specialized, focused, contributing its piece. The orchestration layer is what brings them together into a cohesive whole.

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                         UI/CLI                               │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                    Orchestrator Layer                         │
│  Sequential | Parallel | Hierarchical | Review | Group-Chat  │
└─────────────────────────────────────────────────────────────┘
          │                    │                    │
          ▼                    ▼                    ▼
┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐
│  Claude Code    │  │    Codex        │  │     Cline      │
└─────────────────┘  └─────────────────┘  └─────────────────┘
          │                    │                    │
          ▼                    ▼                    ▼
┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐
│  Local (tmux)   │  │   Modal (GPU)   │  │    Hybrid      │
└─────────────────┘  └─────────────────┘  └─────────────────┘
```

## Orchestration Patterns

| Pattern | Best For |
|---------|----------|
| **Sequential** | Linear workflows where each step depends on the previous |
| **Parallel** | Independent tasks that can be executed simultaneously |
| **Hierarchical** | Leader coordinates specialized workers |
| **Review Loop** | Quality-critical work requiring iteration and approval |
| **Group Chat** | Complex decisions requiring discussion and consensus |

## Documentation

- [DESIGN.md](./DESIGN.md) - Full system design and architecture
- [CLAUDE.md](./CLAUDE.md) - Context for Claude Code sessions

## License

MIT
