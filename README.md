# Agent Swarm

Multi-agent coding orchestration system that coordinates AI coding agents (Claude Code, Codex, Cline) to collaborate on software projects.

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
agent-swarm agent-check

# Create a new swarm
agent-swarm create --pattern sequential

# Run a task
agent-swarm run --swarm <id> --prompt "Add user authentication"
```

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                         UI/CLI                               │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                    Orchestrator Layer                        │
│  Sequential | Parallel | Hierarchical | Review | Group-Chat  │
└─────────────────────────────────────────────────────────────┘
          │                    │                    │
          ▼                    ▼                    ▼
┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐
│  Claude Code    │  │    Codex        │  │     Cline       │
└─────────────────┘  └─────────────────┘  └─────────────────┘
          │                    │                    │
          ▼                    ▼                    ▼
┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐
│  Local (tmux)   │  │   Modal (GPU)   │  │    Hybrid       │
└─────────────────┘  └─────────────────┘  └─────────────────┘
```

## Documentation

- [DESIGN.md](./DESIGN.md) - Full system design and architecture
- [CLAUDE.md](./CLAUDE.md) - Context for Claude Code sessions

## License

MIT
