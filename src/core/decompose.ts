/**
 * Advanced task decomposition
 *
 * Smarter task decomposition based on project structure,
 * file types, and semantic analysis of the prompt.
 */

import type { TaskContext, AgentConfig, Capability } from './types';
import { createTask } from './task';

interface DecompositionResult {
  tasks: {
    description: string;
    capabilities: Capability[];
    priority: number;
  }[];
  estimatedDuration: string;
  parallelPossible: boolean;
}

/**
 * Analyze a prompt and decompose it into tasks
 */
export function decomposePromptAdvanced(
  prompt: string,
  context: TaskContext,
  agents: AgentConfig[]
): ReturnType<typeof createTask>[] {
  const decomposition = analyzePrompt(prompt, context);
  const tasks = [];

  for (const item of decomposition.tasks) {
    // Find best matching agent
    const agent = findBestAgent(agents, item.capabilities);

    const task = createTask(
      item.description,
      context,
      [],
      agent?.id
    );

    tasks.push(task);
  }

  return tasks;
}

/**
 * Analyze the prompt to understand what needs to be done
 */
function analyzePrompt(
  prompt: string,
  context: TaskContext
): DecompositionResult {
  const promptLower = prompt.toLowerCase();

  // Detect project type from context
  const projectType = detectProjectType(context);
  const isComplexPrompt = promptLower.length > 200;

  // Detect required capabilities
  const requiredCapabilities = detectRequiredCapabilities(promptLower, projectType);

  // Generate task breakdown
  const tasks = generateTaskBreakdown(prompt, projectType, requiredCapabilities, isComplexPrompt);

  return {
    tasks,
    estimatedDuration: estimateDuration(tasks),
    parallelPossible: canRunParallel(tasks),
  };
}

/**
 * Detect the type of project from file patterns
 */
function detectProjectType(context: TaskContext): 'frontend' | 'backend' | 'fullstack' | 'mobile' | 'api' | 'unknown' {
  const files = context.relevantFiles.join(' ').toLowerCase();

  if (files.includes('package.json') || files.includes('src/')) {
    if (files.includes('react') || files.includes('vue') || files.includes('angular') || files.includes('svelte')) {
      return 'frontend';
    }
    if (files.includes('server') || files.includes('api') || files.includes('route')) {
      return 'backend';
    }
    if (files.includes('app/') || files.includes('ios') || files.includes('android')) {
      return 'mobile';
    }
    return 'fullstack';
  }

  if (files.includes('requirements.txt') || files.includes('pyproject') || files.includes('django') || files.includes('flask')) {
    return 'backend';
  }

  if (files.includes('cargo.toml') || files.includes('rust')) {
    return 'backend';
  }

  if (files.includes('go.mod')) {
    return 'api';
  }

  return 'unknown';
}

/**
 * Detect required capabilities based on prompt keywords
 */
function detectRequiredCapabilities(
  prompt: string,
  projectType: string
): Capability[] {
  const capabilities: Set<Capability> = new Set();

  // Always need fullstack or appropriate type
  if (projectType === 'frontend' || prompt.includes('ui') || prompt.includes('component') || prompt.includes('button')) {
    capabilities.add('frontend');
  }
  if (projectType === 'backend' || projectType === 'api') {
    capabilities.add('backend');
  }
  if (projectType === 'fullstack') {
    capabilities.add('fullstack');
  }

  // Detect from keywords
  const keywordMap: [RegExp, Capability][] = [
    [/test|spec|testing|jest|vitest|pytest/i, 'tests'],
    [/refactor|restructure|clean up/i, 'refactor'],
    [/deploy|docker|ci|cd|pipeline|kubernetes/i, 'devops'],
    [/database|schema|migration|sql|mongodb/i, 'database'],
    [/auth|login|password|permission|oauth/i, 'security'],
    [/optimize|speed|performance|benchmark/i, 'performance'],
    [/document|readme|comment/i, 'documentation'],
    [/api|rest|endpoint|route/i, 'backend'],
    [/mobile|ios|android|react.?native/i, 'mobile'],
    [/security|vulnerability|audit/i, 'security'],
  ];

  for (const [regex, capability] of keywordMap) {
    if (regex.test(prompt)) {
      capabilities.add(capability);
    }
  }

  // If nothing detected, assume fullstack
  if (capabilities.size === 0) {
    capabilities.add('fullstack');
  }

  return Array.from(capabilities);
}

/**
 * Generate a task breakdown based on analysis
 */
function generateTaskBreakdown(
  prompt: string,
  projectType: string,
  capabilities: Capability[],
  isComplex: boolean
): { description: string; capabilities: Capability[]; priority: number }[] {
  const tasks: { description: string; capabilities: Capability[]; priority: number }[] = [];

  // For complex prompts, break into multiple phases
  if (isComplex) {
    // Planning phase
    tasks.push({
      description: `Analyze requirements and create implementation plan: ${prompt}`,
      capabilities: ['fullstack'],
      priority: 1,
    });
  }

  // Main implementation tasks based on capabilities
  if (capabilities.includes('database')) {
    tasks.push({
      description: `Set up database and models for: ${prompt}`,
      capabilities: ['database'],
      priority: 2,
    });
  }

  if (capabilities.includes('backend') || capabilities.includes('fullstack')) {
    tasks.push({
      description: `Implement backend logic for: ${prompt}`,
      capabilities: ['backend'],
      priority: 3,
    });
  }

  if (capabilities.includes('frontend')) {
    tasks.push({
      description: `Implement frontend components for: ${prompt}`,
      capabilities: ['frontend'],
      priority: 4,
    });
  }

  if (capabilities.includes('tests')) {
    tasks.push({
      description: `Write tests for: ${prompt}`,
      capabilities: ['tests'],
      priority: 5,
    });
  }

  if (capabilities.includes('documentation')) {
    tasks.push({
      description: `Document the implementation: ${prompt}`,
      capabilities: ['documentation'],
      priority: 6,
    });
  }

  // If only one capability and not complex, single task
  if (tasks.length === 0) {
    tasks.push({
      description: prompt,
      capabilities: ['fullstack'],
      priority: 1,
    });
  }

  return tasks;
}

/**
 * Check if tasks can run in parallel
 */
function canRunParallel(
  tasks: { description: string; capabilities: Capability[]; priority: number }[]
): boolean {
  // Tasks can run in parallel if:
  // 1. They have different priorities
  // 2. No database task (which should usually go first)

  const hasDatabase = tasks.some((t) => t.capabilities.includes('database'));
  if (hasDatabase) {
    return false;
  }

  // If tasks have clear sequential priority, don't parallelize
  const priorities = tasks.map((t) => t.priority);
  const hasGaps = priorities.some((p, i) => i > 0 && p - priorities[i - 1] > 1);

  return !hasGaps;
}

/**
 * Estimate how long the tasks will take
 */
function estimateDuration(
  tasks: { description: string; capabilities: Capability[]; priority: number }[]
): string {
  const baseTime = tasks.length * 5; // 5 minutes base per task

  for (const task of tasks) {
    if (task.capabilities.includes('tests')) {
      // Tests take longer
    }
    if (task.capabilities.includes('refactor')) {
      // Refactoring takes longer
    }
  }

  if (baseTime < 15) return '~10-15 minutes';
  if (baseTime < 30) return '~20-30 minutes';
  if (baseTime < 60) return '~30-60 minutes';
  return '~1+ hours';
}

/**
 * Find the best agent for given capabilities
 */
function findBestAgent(
  agents: AgentConfig[],
  neededCapabilities: Capability[]
): AgentConfig | undefined {
  if (agents.length === 0) return undefined;

  const scored = agents.map((agent) => {
    let score = 0;

    // Role scoring
    if (agent.role === 'worker') score += 10;
    if (agent.role === 'orchestrator') score += 5;

    // Capability matching
    for (const cap of neededCapabilities) {
      if (agent.capabilities.includes(cap)) {
        score += 10;
      }
    }

    // Preferred if has any matching capability
    const hasMatch = neededCapabilities.some((cap) =>
      agent.capabilities.includes(cap)
    );
    if (hasMatch) {
      score += 20;
    }

    return { agent, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.agent;
}

/**
 * Check for potential conflicts between tasks
 */
export function detectTaskConflicts(
  tasks: ReturnType<typeof createTask>[]
): Map<string, string[]> {
  const conflicts = new Map<string, string[]>();
  const fileTaskMap = new Map<string, string[]>();

  // Map files to tasks
  for (const task of tasks) {
    for (const file of task.context.relevantFiles) {
      const existing = fileTaskMap.get(file) || [];
      existing.push(task.id);
      fileTaskMap.set(file, existing);
    }
  }

  // Find conflicts
  for (const [file, taskIds] of fileTaskMap) {
    if (taskIds.length > 1) {
      for (const taskId of taskIds) {
        const others = taskIds.filter((id) => id !== taskId);
        conflicts.set(taskId, others);
      }
    }
  }

  return conflicts;
}
