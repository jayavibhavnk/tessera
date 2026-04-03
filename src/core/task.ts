/**
 * Task management - task creation, decomposition, and state machine
 */

import { v4 as uuid } from 'uuid';
import type {
  Task,
  TaskStatus,
  TaskDependency,
  TaskArtifact,
  TaskContext,
  Capability,
  AgentConfig,
} from './types';

/**
 * Create a new task
 */
export function createTask(
  description: string,
  context: TaskContext,
  dependencies: TaskDependency[] = [],
  assignedAgent?: string
): Task {
  const now = new Date();
  return {
    id: uuid(),
    description,
    assignedAgent,
    status: 'pending',
    dependencies,
    artifacts: [],
    context,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Update task status with state machine validation
 */
export function updateTaskStatus(task: Task, newStatus: TaskStatus): Task {
  const validTransitions: Record<TaskStatus, TaskStatus[]> = {
    pending: ['in_progress', 'blocked'],
    in_progress: ['review', 'completed', 'failed', 'blocked'],
    review: ['in_progress', 'approved', 'failed'], // back to work or approve/fail
    approved: ['completed'],
    completed: [], // terminal
    blocked: ['pending', 'in_progress'], // unblocked
    failed: ['in_progress'], // retry
  };

  if (!validTransitions[task.status].includes(newStatus)) {
    throw new Error(
      `Invalid status transition: ${task.status} -> ${newStatus}`
    );
  }

  const updated = {
    ...task,
    status: newStatus,
    updatedAt: new Date(),
  };

  if (newStatus === 'in_progress' && !task.startedAt) {
    updated.startedAt = new Date();
  }

  if (newStatus === 'completed' || newStatus === 'approved') {
    updated.completedAt = new Date();
  }

  return updated;
}

/**
 * Add artifact to task
 */
export function addArtifact(task: Task, artifact: TaskArtifact): Task {
  return {
    ...task,
    artifacts: [...task.artifacts, artifact],
    updatedAt: new Date(),
  };
}

/**
 * Check if task dependencies are satisfied
 */
export function areDependenciesMet(task: Task, completedTaskIds: Set<string>): boolean {
  return task.dependencies.every((dep) => {
    if (dep.type === 'blocks') return true; // "blocks" is a forward reference
    return completedTaskIds.has(dep.taskId);
  });
}

/**
 * Get all tasks blocked by a given task
 */
export function getBlockedTasks(taskId: string, allTasks: Task[]): Task[] {
  return allTasks.filter((t) =>
    t.dependencies.some((d) => d.taskId === taskId && d.type === 'depends_on')
  );
}

/**
 * Decompose a prompt into tasks based on project structure and agent capabilities
 * This is a simple heuristic-based decomposition
 */
export function decomposePrompt(
  prompt: string,
  context: TaskContext,
  agents: AgentConfig[]
): Task[] {
  const tasks: Task[] = [];
  const capabilityKeywords: Record<Capability, string[]> = {
    frontend: ['ui', '界面', 'button', 'component', 'react', 'vue', 'css', 'html', 'frontend', 'front-end'],
    backend: ['api', 'server', 'endpoint', 'backend', 'back-end', 'route', 'middleware'],
    fullstack: ['feature', 'crud', 'full', 'complete'],
    tests: ['test', 'spec', 'testing', 'jest', 'vitest', 'unittest', 'spec'],
    review: ['review', 'check', 'audit', 'review'],
    refactor: ['refactor', 'restructure', 'improve', 'clean'],
    devops: ['deploy', 'docker', 'ci', 'cd', 'pipeline', 'kubernetes', 'k8s'],
    database: ['db', 'database', 'schema', 'migration', 'sql', 'mongodb'],
    mobile: ['mobile', 'ios', 'android', 'react native', 'flutter'],
    documentation: ['doc', 'readme', 'comment', 'docs'],
    security: ['security', 'auth', 'permission', 'oauth', 'jwt'],
    performance: ['perf', 'optimize', 'speed', 'performance', 'benchmark'],
  };

  // Determine which capabilities are needed based on prompt analysis
  const neededCapabilities = new Set<Capability>();
  const promptLower = prompt.toLowerCase();

  for (const [capability, keywords] of Object.entries(capabilityKeywords)) {
    if (keywords.some((kw) => promptLower.includes(kw))) {
      neededCapabilities.add(capability as Capability);
    }
  }

  // If no specific capability detected, assume fullstack
  if (neededCapabilities.size === 0) {
    neededCapabilities.add('fullstack');
  }

  // Create tasks based on detected capabilities
  if (neededCapabilities.has('frontend') || neededCapabilities.has('fullstack')) {
    tasks.push(
      createTask(
        `Implement frontend for: ${prompt}`,
        context,
        [],
        findBestAgent(agents, ['frontend', 'fullstack'])
      )
    );
  }

  if (neededCapabilities.has('backend') || neededCapabilities.has('fullstack')) {
    tasks.push(
      createTask(
        `Implement backend for: ${prompt}`,
        context,
        [],
        findBestAgent(agents, ['backend', 'fullstack'])
      )
    );
  }

  if (neededCapabilities.has('database') || neededCapabilities.has('fullstack')) {
    tasks.push(
      createTask(
        `Set up database for: ${prompt}`,
        context,
        [],
        findBestAgent(agents, ['database', 'backend'])
      )
    );
  }

  if (neededCapabilities.has('tests')) {
    tasks.push(
      createTask(
        `Write tests for: ${prompt}`,
        context,
        [],
        findBestAgent(agents, ['tests'])
      )
    );
  }

  if (neededCapabilities.has('review')) {
    tasks.push(
      createTask(
        `Review implementation of: ${prompt}`,
        context,
        [],
        findBestAgent(agents, ['review'])
      )
    );
  }

  if (neededCapabilities.has('documentation')) {
    tasks.push(
      createTask(
        `Document: ${prompt}`,
        context,
        [],
        findBestAgent(agents, ['documentation'])
      )
    );
  }

  // If we couldn't create specific tasks, create a single comprehensive task
  if (tasks.length === 0) {
    tasks.push(
      createTask(
        `Complete: ${prompt}`,
        context,
        [],
        findBestAgent(agents, ['fullstack', 'frontend', 'backend'])
      )
    );
  }

  return tasks;
}

/**
 * Find the best agent for given capabilities
 * Prioritizes agents with exact role match and specific capabilities
 */
function findBestAgent(
  agents: AgentConfig[],
  neededCapabilities: Capability[]
): string | undefined {
  const scored = agents.map((agent) => {
    let score = 0;

    // Role scoring
    if (agent.role === 'worker') score += 10;
    if (agent.role === 'orchestrator') score += 5;

    // Capability matching
    const matchedCapabilities = agent.capabilities.filter((c) =>
      neededCapabilities.includes(c)
    );
    score += matchedCapabilities.length * 5;

    // Preferred if has the capability
    if (matchedCapabilities.length > 0) {
      score += 20;
    }

    return { agent, score };
  });

  scored.sort((a, b) => b.score - a.score);

  return scored[0]?.agent.id;
}

/**
 * Detect file changes that might cause conflicts
 */
export function detectPotentialConflicts(
  tasks: Task[],
  allTasks: Task[]
): Map<string, string[]> {
  const conflicts = new Map<string, string[]>();
  const fileTaskMap = new Map<string, string[]>();

  // Map files to tasks
  for (const task of allTasks) {
    for (const file of task.context.relevantFiles) {
      const existing = fileTaskMap.get(file) || [];
      existing.push(task.id);
      fileTaskMap.set(file, existing);
    }
  }

  // Find tasks with overlapping files
  for (const [file, taskIds] of fileTaskMap) {
    if (taskIds.length > 1) {
      for (const taskId of taskIds) {
        const others = taskIds.filter((id) => id !== taskId);
        const existing = conflicts.get(taskId) || [];
        conflicts.set(taskId, [...new Set([...existing, ...others])]);
      }
    }
  }

  return conflicts;
}

/**
 * Get task statistics
 */
export function getTaskStats(tasks: Task[]): {
  total: number;
  pending: number;
  inProgress: number;
  review: number;
  completed: number;
  blocked: number;
  failed: number;
} {
  return {
    total: tasks.length,
    pending: tasks.filter((t) => t.status === 'pending').length,
    inProgress: tasks.filter((t) => t.status === 'in_progress').length,
    review: tasks.filter((t) => t.status === 'review').length,
    completed: tasks.filter((t) => t.status === 'completed' || t.status === 'approved').length,
    blocked: tasks.filter((t) => t.status === 'blocked').length,
    failed: tasks.filter((t) => t.status === 'failed').length,
  };
}
