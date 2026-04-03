# Agent Swarm - Multi-Coding Agent Orchestration System

## Concept & Vision

**Agent Swarm** is a platform that lets developers orchestrate multiple AI coding agents (Claude Code CLI, Codex, Cline, etc.) to collaborate on codebases — dividing work autonomously, reviewing each other's output, and converging on complete solutions. Users define agent roles and capabilities through a clean UI, then dispatch a task and watch their team of AI agents self-organize, parallelize, and deliver.

The experience should feel like "having a senior engineer who instantly assembles a team of experts, delegates perfectly, reviews everything, and merges when ready."

---

## Design Language

### Aesthetic Direction
Inspired by **Linear meets Raycast** — minimal, dark-mode-first, keyboard-driven productivity tool. Clean surfaces with subtle depth. Information-dense but not cluttered. Every interaction should feel instant and intentional.

### Color Palette
```
Background:     #0D0D0F (near-black)
Surface:       #18181B (zinc-900)
Surface Alt:   #27272A (zinc-800)
Border:        #3F3F46 (zinc-700)
Text Primary:  #FAFAFA (zinc-50)
Text Secondary:#A1A1AA (zinc-400)
Accent Blue:   #3B82F6 (blue-500)    - Primary actions, active states
Accent Green:  #22C55E (green-500)   - Success, completed
Accent Amber:  #F59E0B (amber-500)    - Warnings, pending
Accent Red:    #EF4444 (red-500)     - Errors, destructive
Agent Colors:  #8B5CF6 (violet)      - Claude
               #10B981 (emerald)      - Codex
               #F97316 (orange)       - Cline
               #EC4899 (pink)         - Custom agents
```

### Typography
- **Headings**: JetBrains Mono (monospace, technical feel)
- **Body**: Inter (clean, readable)
- **Code/Logs**: JetBrains Mono or Fira Code

### Spatial System
- Base unit: 4px
- Padding: 8, 12, 16, 24, 32px
- Border radius: 6px (small), 8px (medium), 12px (large)
- Shadows: Subtle, layered (for depth on dark surfaces)

### Motion Philosophy
- **Instant** for small interactions (< 100ms feel)
- **Smooth** for state changes (150-200ms ease-out)
- **Purposeful** for larger transitions (300ms ease-in-out)
- Spring physics for drag/drop and interactive elements

---

## Core Concepts

### 1. Agent
An **Agent** is a configured coding AI (Claude Code, Codex, etc.) with:
- **Identity**: Name, color, avatar
- **Adapter**: How to invoke it (CLI command, Modal function, API)
- **Capabilities**: Strengths (frontend, backend, tests, review, refactor)
- **Personality**: Custom system prompt overlay
- **Environment**: Working directory scope, file glob patterns

### 2. Role
A **Role** defines how an agent behaves in the swarm:
- `orchestrator` - The controller that receives tasks, plans, delegates
- `worker` - Executes assigned tasks
- `reviewer` - Checks others' work, requests changes
- `reporter` - Aggregates results, formats output

### 3. Task
A **Task** is atomic work assigned to a specific agent:
- Description (natural language goal)
- Context (relevant files, prior results)
- Dependencies (blocks on other tasks)
- Status: pending | in_progress | review | completed | blocked
- Artifacts: files created/modified, logs, feedback

### 4. Swarm
A **Swarm** is a configured team of agents ready to work:
- Name, description
- List of agent configurations
- Orchestration pattern (sequential | parallel | hierarchical | group_chat)
- Shared context / project root
- Persistence settings (tmux sessions, Modal deployments)

### 5. Run
A **Run** is a single invocation of a swarm with a user prompt:
- Input prompt
- Task decomposition plan
- Execution trace (who did what, when)
- Final result / artifacts

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                         UI LAYER                            │
│  (Web Dashboard / CLI / API)                                │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                    CONTROLLER (Orchestrator)                 │
│  - Receives user prompts                                     │
│  - Decomposes into tasks                                     │
│  - Assigns to agents based on capabilities                   │
│  - Monitors progress, handles retries                         │
│  - Aggregates results                                        │
└─────────────────────────────────────────────────────────────┘
          │                    │                    │
          ▼                    ▼                    ▼
┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐
│  Agent Node 1   │  │  Agent Node 2   │  │  Agent Node N    │
│  (Claude Code)  │  │    (Codex)      │  │    (Cline)       │
│                 │  │                 │  │                 │
│  - Task exec    │  │  - Task exec    │  │  - Task exec     │
│  - File ops     │  │  - File ops     │  │  - File ops      │
│  - CLI calls    │  │  - API calls    │  │  - CLI calls     │
└─────────────────┘  └─────────────────┘  └─────────────────┘
          │                    │                    │
          ▼                    ▼                    ▼
┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐
│  Local Runner   │  │  Modal Runner   │  │  Remote Runner  │
│  (tmux/terminal)│  │  (cloud)        │  │  (SSH/API)     │
└─────────────────┘  └─────────────────┘  └─────────────────┘
```

---

## Orchestration Patterns

### 1. Sequential Pipeline
```
Task A → Task B → Task C → Result
```
Each agent completes their part before the next starts. Good for dependent changes.

### 2. Parallel Workers
```
        ┌→ Task A →
Prompt ─┤→ Task B → Aggregator → Result
        └→ Task C →
```
Multiple agents work on different parts simultaneously. Parts must be independent.

### 3. Hierarchical (Leader/Worker)
```
           ┌─ Worker 1 (frontend)
Leader ────┼─ Worker 2 (backend)
           └─ Worker 3 (tests)
```
Leader decomposes and delegates. Workers report back. Leader aggregates.

### 4. Review Loop
```
Worker → Reviewer → [Request Changes] → Worker → Reviewer → Approve → Merge
```
Iterative improvement until quality bar met.

### 5. Group Chat
```
Agent A ↔ Agent B ↔ Agent C (peer-to-peer messaging)
              ↓
         Moderator/Arbiter
```
Agents discuss, debate, and converge. Any-to-any communication.

---

## Agent Configuration Schema

```typescript
interface AgentConfig {
  id: string;
  name: string;
  color: string;
  adapter: {
    type: 'claude-code' | 'codex' | 'cline' | 'custom';
    command: string;           // CLI command template
    args?: string[];            // Default arguments
    env?: Record<string, string>;
    workingDirectory?: string;
  };
  role: 'orchestrator' | 'worker' | 'reviewer' | 'reporter';
  capabilities: string[];       // ['frontend', 'backend', 'tests', 'review', 'refactor']
  systemPrompt?: string;        // Additional instructions
  model?: string;               // Override default model
  maxConcurrency?: number;      // Max parallel tasks
}
```

---

## Swarm Configuration Schema

```typescript
interface SwarmConfig {
  id: string;
  name: string;
  description?: string;

  orchestrator: {
    type: 'sequential' | 'parallel' | 'hierarchical' | 'review-loop' | 'group-chat';
    options?: Record<string, any>;
  };

  agents: AgentConfig[];

  sharedContext: {
    projectRoot: string;
    filePatterns?: string[];    // Files relevant to this swarm
    excludes?: string[];         // Files to ignore
  };

  execution: {
    runner: 'local' | 'modal' | 'hybrid';
    modalConfig?: ModalConfig;
    tmuxSession?: string;       // For local runs
  };

  persistence: {
    saveLogs: boolean;
    saveArtifacts: boolean;
    resultsDirectory: string;
  };
}
```

---

## UI Components

### 1. Dashboard (Home)
- Swarm list with status indicators
- Quick-start recent swarms
- "New Swarm" wizard button
- Activity feed

### 2. Swarm Editor
- Visual editor for swarm configuration
- Drag-drop agent arrangement
- Pattern selector (visual flowchart)
- Test run button

### 3. Agent Configuration Panel
- Agent identity settings
- Adapter setup (command builder, test connection)
- Capability tags
- System prompt editor

### 4. Run Monitor
- Live task board (Kanban: Pending → In Progress → Review → Done)
- Agent activity feed (real-time logs)
- File change tracker
- Inter-agent messages

### 5. Results View
- Aggregated artifacts
- Diff viewer for changes
- Execution timeline
- Error report

---

## Key Features

### Core Features
1. **Agent Adapters**: Support Claude Code CLI, Codex CLI, Cline, custom commands
2. **Pattern Orchestration**: 5 different collaboration patterns
3. **Task Decomposition**: Automatic task splitting based on project structure
4. **Git Worktree Isolation**: Each agent works on an isolated branch
5. **tmux Integration**: Local terminal session management
6. **Modal Deployment**: Cloud runners for heavy workloads
7. **Real-time Monitoring**: Live log streaming, progress tracking
8. **Result Aggregation**: Merge/diff tool outputs into final result

### Advanced Features
1. **Agent Marketplace**: Share/import pre-built agent configs
2. **Template Library**: Swarm templates for common project types
3. **Context Transfer**: Agents share relevant context, not full codebase
4. **Retry Logic**: Automatic retry on agent failure with exponential backoff
5. **Conflict Resolution**: When agents modify same file, queue resolution
6. **Human-in-the-Loop**: Pause for approval at key checkpoints

---

## Technical Stack

- **Language**: TypeScript (Node.js)
- **UI**: React + Vite (web dashboard)
- **CLI**: Inquirer for interactive prompts
- **Local Runner**: tmux + child_process
- **Cloud Runner**: Modal Python SDK
- **IPC**: ZeroMQ for distributed communication (optional)
- **Persistence**: JSON files + git worktrees
- **State**: Zustand for UI state, files for config

---

## File Structure

```
agent-swarm/
├── src/
│   ├── core/
│   │   ├── agent.ts           # Base agent interface
│   │   ├── controller.ts      # Orchestrator logic
│   │   ├── task.ts           # Task definition
│   │   ├── result.ts         # Result aggregation
│   │   ├── config.ts         # Config validation
│   │   └── types.ts          # Shared type definitions
│   ├── agents/
│   │   ├── registry.ts       # Agent adapter registry
│   │   ├── claude-code.ts    # Claude Code adapter
│   │   ├── codex.ts          # Codex adapter
│   │   ├── cline.ts          # Cline adapter
│   │   └── types.ts          # Agent-specific types
│   ├── runners/
│   │   ├── base.ts           # Runner interface
│   │   ├── local.ts          # tmux/terminal runner
│   │   └── modal.ts          # Modal cloud runner
│   ├── orchestrator/
│   │   ├── index.ts          # Orchestrator factory
│   │   ├── sequential.ts     # Sequential pattern
│   │   ├── parallel.ts       # Parallel pattern
│   │   ├── hierarchical.ts   # Leader/worker pattern
│   │   ├── review-loop.ts    # Review iteration
│   │   └── group-chat.ts     # Peer-to-peer
│   ├── ui/
│   │   ├── components/        # React components
│   │   ├── pages/            # Page components
│   │   └── stores/           # Zustand stores
│   ├── cli/
│   │   └── index.ts          # CLI entry point
│   ├── api/
│   │   └── index.ts          # API server (optional)
│   └── index.ts              # Main entry
├── config/
│   ├── templates/             # Swarm templates
│   └── agents/                # Agent configurations
├── public/
│   └── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── DESIGN.md
├── README.md
└── CLAUDE.md                  # Context for this agent
```

---

## Edge Cases & Error Handling

1. **Agent Timeout**: Kill after N minutes, reassign task
2. **Merge Conflict**: If two agents modify same file, present diff to user
3. **Agent Crash**: Restart with full context, don't lose progress
4. **Modal Cold Start**: Pre-warm containers, show "warming up" status
5. **Rate Limiting**: Queue requests, respect API limits per agent
6. **Context Overflow**: Summarize old messages, keep recent context
7. **Incompatible Changes**: Reviewer flags, human decides

---

## Roadmap

### Phase 1: Core (MVP)
- [x] Project setup, design doc
- [ ] Basic agent adapters (Claude Code, Codex)
- [ ] Sequential orchestration
- [ ] Local tmux runner
- [ ] CLI interface
- [ ] Basic UI dashboard

### Phase 2: Orchestration
- [ ] Parallel pattern
- [ ] Hierarchical pattern
- [ ] Review loop pattern
- [ ] Git worktree integration
- [ ] Result aggregation

### Phase 3: Advanced
- [ ] Modal runner
- [ ] Group chat pattern
- [ ] Agent marketplace
- [ ] Swarm templates
- [ ] Real-time collaboration UI

### Phase 4: Production
- [ ] Conflict resolution
- [ ] Retry logic
- [ ] Human-in-the-loop
- [ ] Enterprise features
- [ ] Plugin system

---

## Inspiration & Prior Art

| Project | Key Insight |
|---------|-------------|
| ClawTeam | Git worktree isolation + CLI messaging is elegant |
| Swarms | Many orchestration patterns, enterprise focus |
| CrewAI | Role-based agents, clear task attribution |
| AutoGen | Conversation-based, human-in-loop |
| LangGraph | DAG-based state management |

---

## Philosophy

> "The best orchestration is the one you never see. Users define *what* they want. The swarm figures out *how*."

Key principles:
1. **Agents are people**: Give them names, roles, personalities
2. **Isolation enables parallelism**: Worktrees > shared state
3. **Communication is explicit**: Every message has a purpose
4. **Failure is recoverable**: Design for retries, not perfection
5. **Human is the moderator**: Final decisions on conflicts/quality
