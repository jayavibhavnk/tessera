/**
 * Core type definitions for Agent Swarm
 * Shared types used across all modules
 */

// ============================================================================
// Agent Types
// ============================================================================

export type AgentAdapterType = 'claude-code' | 'codex' | 'cline' | 'custom';

export type AgentRole = 'orchestrator' | 'worker' | 'reviewer' | 'reporter';

export type Capability =
  | 'frontend'
  | 'backend'
  | 'fullstack'
  | 'tests'
  | 'review'
  | 'refactor'
  | 'devops'
  | 'database'
  | 'mobile'
  | 'documentation'
  | 'security'
  | 'performance'
  | string; // Custom capabilities allowed

export interface AgentAdapterConfig {
  type: AgentAdapterType;
  command: string; // CLI command template, e.g., "claude-code" or "npx @anthropic-ai/claude-code"
  args?: string[];
  env?: Record<string, string>;
  workingDirectory?: string;
}

export interface AgentConfig {
  id: string;
  name: string;
  color: string;
  avatar?: string;
  adapter: AgentAdapterConfig;
  role: AgentRole;
  capabilities: Capability[];
  systemPrompt?: string;
  model?: string;
  maxConcurrency?: number;
  temperature?: number;
}

// ============================================================================
// Task Types
// ============================================================================

export type TaskStatus =
  | 'pending'
  | 'in_progress'
  | 'review'
  | 'approved'
  | 'completed'
  | 'blocked'
  | 'failed';

export interface TaskDependency {
  taskId: string;
  type: 'blocks' | 'depends_on';
}

export interface Task {
  id: string;
  description: string;
  assignedAgent?: string; // Agent ID
  status: TaskStatus;
  dependencies: TaskDependency[];
  artifacts: TaskArtifact[];
  context: TaskContext;
  createdAt: Date;
  updatedAt: Date;
  startedAt?: Date;
  completedAt?: Date;
  error?: string;
  reviewFeedback?: string;
}

export interface TaskArtifact {
  type: 'file' | 'directory' | 'diff' | 'log' | 'message';
  path?: string;
  content?: string;
  diff?: string;
}

export interface TaskContext {
  relevantFiles: string[];
  excludedFiles: string[];
  projectRoot: string;
  priorResults?: string; // Results from dependent tasks
}

// ============================================================================
// Orchestration Types
// ============================================================================

export type OrchestratorPhase =
  | 'idle'
  | 'initializing'
  | 'planning'
  | 'executing'
  | 'reviewing'
  | 'aggregating'
  | 'complete'
  | 'failed';

export type OrchestrationPattern =
  | 'sequential'
  | 'parallel'
  | 'hierarchical'
  | 'review-loop'
  | 'group-chat';

export interface OrchestratorConfig {
  type: OrchestrationPattern;
  options?: {
    maxRetries?: number;
    timeout?: number;
    approvalRequired?: boolean;
    reviewIterations?: number;
    moderatorId?: string; // For group-chat
    [key: string]: unknown;
  };
}

// ============================================================================
// Swarm Types
// ============================================================================

export interface ModalConfig {
  image?: string;
  gpu?: 't4' | 'a10g' | 'a100';
  memory?: number; // GB
  timeout?: number; // seconds
  regions?: string[];
}

export interface ExecutionConfig {
  runner: 'local' | 'modal' | 'hybrid';
  modalConfig?: ModalConfig;
  tmuxSession?: string;
  maxParallel?: number;
}

export interface PersistenceConfig {
  saveLogs: boolean;
  saveArtifacts: boolean;
  resultsDirectory: string;
}

export interface SharedContext {
  projectRoot: string;
  filePatterns?: string[];
  excludes?: string[];
  environment?: Record<string, string>;
}

export interface SwarmConfig {
  id: string;
  name: string;
  description?: string;
  version: string;
  orchestrator: OrchestratorConfig;
  agents: AgentConfig[];
  sharedContext: SharedContext;
  execution: ExecutionConfig;
  persistence: PersistenceConfig;
  createdAt: Date;
  updatedAt: Date;
}

// ============================================================================
// Run Types
// ============================================================================

export type RunStatus = 'initialized' | 'planning' | 'executing' | 'reviewing' | 'completed' | 'failed' | 'cancelled';

export interface RunEvent {
  id: string;
  timestamp: Date;
  type: 'task_created' | 'task_started' | 'task_completed' | 'task_failed' | 'agent_message' | 'user_approval' | 'system';
  taskId?: string;
  agentId?: string;
  message: string;
  data?: unknown;
}

export interface AgentActivity {
  agentId: string;
  taskId?: string;
  status: 'idle' | 'working' | 'reviewing' | 'waiting';
  currentAction?: string;
  lastSeen: Date;
  logs: string[];
}

export interface Run {
  id: string;
  swarmId: string;
  prompt: string;
  status: RunStatus;
  tasks: Task[];
  events: RunEvent[];
  agentActivities: Map<string, AgentActivity>;
  createdAt: Date;
  updatedAt: Date;
  completedAt?: Date;
  result?: RunResult;
}

export interface RunResult {
  success: boolean;
  summary: string;
  artifacts: TaskArtifact[];
  errors: string[];
  duration: number; // ms
  agentReports: Map<string, string>; // agentId -> report
}

// ============================================================================
// Communication Types
// ============================================================================

export interface AgentMessage {
  id: string;
  from: string; // Agent ID
  to: string | 'broadcast'; // Agent ID or broadcast
  type: 'task' | 'result' | 'review' | 'status' | 'error' | 'approval';
  payload: unknown;
  timestamp: Date;
  inReplyTo?: string; // Message ID
}

export interface Inbox {
  agentId: string;
  messages: AgentMessage[];
  unreadCount: number;
}

// ============================================================================
// UI Types
// ============================================================================

export interface DashboardStats {
  totalSwarms: number;
  activeRuns: number;
  totalAgents: number;
  lastRunAt?: Date;
}

export interface SwarmStatus {
  swarmId: string;
  name: string;
  agentCount: number;
  isRunning: boolean;
  lastRun?: RunStatus;
}
