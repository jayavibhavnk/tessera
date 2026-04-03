/**
 * Result aggregation - collects and merges results from multiple agents
 */

import type { Task, TaskArtifact, RunResult, RunEvent } from './types';

/**
 * Aggregate results from all tasks into a final RunResult
 */
export function aggregateResults(
  tasks: Task[],
  events: RunEvent[],
  startTime: Date,
  endTime: Date
): RunResult {
  const duration = endTime.getTime() - startTime.getTime();
  const artifacts: TaskArtifact[] = [];
  const errors: string[] = [];
  const agentReports = new Map<string, string>();

  // Collect all artifacts and errors from tasks
  for (const task of tasks) {
    // Add task artifacts
    artifacts.push(...task.artifacts);

    // Collect errors
    if (task.status === 'failed' && task.error) {
      errors.push(`[${task.id}] ${task.error}`);
    }

    // Build agent reports
    if (task.assignedAgent) {
      const existing = agentReports.get(task.assignedAgent) || '';
      const taskSummary = formatTaskSummary(task);
      agentReports.set(
        task.assignedAgent,
        existing + taskSummary + '\n\n'
      );
    }
  }

  // Determine overall success
  const hasFailures = tasks.some(
    (t) => t.status === 'failed' || t.status === 'blocked'
  );
  const allCompleted = tasks.every(
    (t) =>
      t.status === 'completed' ||
      t.status === 'approved' ||
      t.status === 'pending'
  );

  // Generate summary
  const summary = generateSummary(tasks, duration);

  return {
    success: !hasFailures && allCompleted,
    summary,
    artifacts,
    errors,
    duration,
    agentReports,
  };
}

/**
 * Format a single task into a summary string
 */
function formatTaskSummary(task: Task): string {
  const lines: string[] = [];
  lines.push(`## Task: ${task.description}`);
  lines.push(`Status: ${task.status}`);

  if (task.startedAt && task.completedAt) {
    const duration = task.completedAt.getTime() - task.startedAt.getTime();
    lines.push(`Duration: ${formatDuration(duration)}`);
  }

  if (task.artifacts.length > 0) {
    lines.push('Artifacts:');
    for (const artifact of task.artifacts) {
      if (artifact.path) {
        lines.push(`  - ${artifact.path} (${artifact.type})`);
      } else if (artifact.content) {
        lines.push(`  - ${artifact.content.substring(0, 100)}...`);
      }
    }
  }

  if (task.reviewFeedback) {
    lines.push(`Review Feedback: ${task.reviewFeedback}`);
  }

  return lines.join('\n');
}

/**
 * Generate a human-readable summary of the run
 */
function generateSummary(tasks: Task[], duration: number): string {
  const stats = getTaskStats(tasks);

  const parts: string[] = [];

  if (stats.completed === stats.total) {
    parts.push('All tasks completed successfully.');
  } else if (stats.failed > 0) {
    parts.push(`${stats.failed} task(s) failed.`);
  } else if (stats.blocked > 0) {
    parts.push(`${stats.blocked} task(s) blocked.`);
  }

  parts.push(
    `${stats.completed}/${stats.total} tasks completed in ${formatDuration(duration)}.`
  );

  // Highlight key actions
  const fileChanges = tasks.flatMap((t) =>
    t.artifacts.filter((a) => a.type === 'file' || a.type === 'diff')
  );
  if (fileChanges.length > 0) {
    parts.push(`${fileChanges.length} file(s) modified.`);
  }

  return parts.join(' ');
}

/**
 * Get statistics from tasks
 */
function getTaskStats(tasks: Task[]): {
  total: number;
  completed: number;
  failed: number;
  blocked: number;
} {
  return {
    total: tasks.length,
    completed: tasks.filter(
      (t) => t.status === 'completed' || t.status === 'approved'
    ).length,
    failed: tasks.filter((t) => t.status === 'failed').length,
    blocked: tasks.filter((t) => t.status === 'blocked').length,
  };
}

/**
 * Format duration in human-readable form
 */
export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  if (ms < 3600000) return `${Math.floor(ms / 60000)}m ${Math.floor((ms % 60000) / 1000)}s`;
  return `${Math.floor(ms / 3600000)}h ${Math.floor((ms % 3600000) / 60000)}m`;
}

/**
 * Merge file artifacts that might be related
 */
export function mergeFileArtifacts(artifacts: TaskArtifact[]): TaskArtifact[] {
  const fileMap = new Map<string, TaskArtifact>();

  for (const artifact of artifacts) {
    if (artifact.type === 'file' && artifact.path) {
      const existing = fileMap.get(artifact.path);
      if (!existing) {
        fileMap.set(artifact.path, artifact);
      }
      // For now, later artifacts overwrite earlier ones
      // TODO: Could implement proper merging with diffs
    } else {
      // Non-file artifacts are kept as-is
    }
  }

  return [...fileMap.values()];
}

/**
 * Generate a diff summary from all diff artifacts
 */
export function generateDiffSummary(artifacts: TaskArtifact[]): string {
  const diffs = artifacts.filter((a) => a.type === 'diff' && a.diff);

  if (diffs.length === 0) return 'No code changes.';

  const lines: string[] = [];
  lines.push(`## Changes (${diffs.length} file(s) affected)\n`);

  for (const diff of diffs) {
    if (diff.path) {
      lines.push(`### ${diff.path}`);
      lines.push('```diff');
      lines.push(diff.diff!);
      lines.push('```\n');
    }
  }

  return lines.join('\n');
}

/**
 * Export results to a structured format
 */
export function exportResults(
  result: RunResult,
  format: 'markdown' | 'json' | 'text'
): string {
  switch (format) {
    case 'markdown':
      return exportAsMarkdown(result);
    case 'json':
      return JSON.stringify(result, null, 2);
    case 'text':
      return exportAsText(result);
    default:
      throw new Error(`Unknown export format: ${format}`);
  }
}

function exportAsMarkdown(result: RunResult): string {
  const lines: string[] = [];
  lines.push('# Run Results\n');

  lines.push(`**Status**: ${result.success ? '✅ Success' : '❌ Failed'}`);
  lines.push(`**Duration**: ${formatDuration(result.duration)}`);
  lines.push('\n## Summary\n');
  lines.push(result.summary);

  if (result.errors.length > 0) {
    lines.push('\n## Errors\n');
    for (const error of result.errors) {
      lines.push(`- ${error}`);
    }
  }

  if (result.artifacts.length > 0) {
    lines.push('\n## Artifacts\n');
    for (const artifact of result.artifacts) {
      if (artifact.path) {
        lines.push(`- ${artifact.path}`);
      }
    }
  }

  lines.push('\n## Agent Reports\n');
  for (const [agentId, report] of result.agentReports) {
    lines.push(`### ${agentId}\n`);
    lines.push(report);
  }

  return lines.join('\n');
}

function exportAsText(result: RunResult): string {
  const lines: string[] = [];
  lines.push('RUN RESULTS');
  lines.push('='.repeat(50));
  lines.push(`Status: ${result.success ? 'SUCCESS' : 'FAILED'}`);
  lines.push(`Duration: ${formatDuration(result.duration)}`);
  lines.push('\nSummary:\n' + result.summary);

  if (result.errors.length > 0) {
    lines.push('\nERRORS:');
    for (const error of result.errors) {
      lines.push(`  - ${error}`);
    }
  }

  if (result.artifacts.length > 0) {
    lines.push('\nARTIFACTS:');
    for (const artifact of result.artifacts) {
      if (artifact.path) {
        lines.push(`  - ${artifact.path}`);
      }
    }
  }

  return lines.join('\n');
}
