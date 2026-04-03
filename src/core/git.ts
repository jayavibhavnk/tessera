/**
 * Git worktree integration for agent isolation
 *
 * Each agent works on an isolated git branch/worktree
 * to prevent conflicts and enable parallel execution
 */

import { exec } from 'child_process';
import { promisify } from 'util';
import { existsSync } from 'fs';
import { join } from 'path';

const execAsync = promisify(exec);

export interface WorktreeInfo {
  path: string;
  branch: string;
  commit?: string;
}

export interface WorktreeManager {
  /**
   * Create a new worktree for an agent
   */
  createWorktree(agentId: string, baseBranch?: string): Promise<WorktreeInfo>;

  /**
   * Switch to a worktree's branch
   */
  switchToWorktree(agentId: string): Promise<void>;

  /**
   * Merge a worktree's changes back to main
   */
  mergeWorktree(agentId: string, message?: string): Promise<void>;

  /**
   * Delete a worktree
   */
  deleteWorktree(agentId: string): Promise<void>;

  /**
   * Get all worktrees for this swarm
   */
  listWorktrees(): Promise<WorktreeInfo[]>;

  /**
   * Get the main branch worktree path
   */
  getMainWorktree(): string;
}

export function createWorktreeManager(projectRoot: string): WorktreeManager {
  const baseBranch = 'main';
  const worktreesBase = join(projectRoot, '.agent-swarm', 'worktrees');

  async function branchExists(branch: string): Promise<boolean> {
    try {
      await execAsync(`git -C "${projectRoot}" rev-parse --verify "${branch}"`);
      return true;
    } catch {
      return false;
    }
  }

  return {
    async createWorktree(agentId: string, agentBranch?: string): Promise<WorktreeInfo> {
      const branch = agentBranch || `agent/${agentId}`;
      const worktreePath = join(worktreesBase, agentId);

      // Create worktree directory if it doesn't exist
      await execAsync(`mkdir -p "${worktreePath}"`);

      // Check if branch already exists
      const exists = await branchExists(branch);

      if (!exists) {
        // Create the branch from main
        await execAsync(
          `git -C "${projectRoot}" branch "${branch}" "${baseBranch}" 2>/dev/null || git -C "${projectRoot}" checkout -b "${branch}" "${baseBranch}"`
        );
      }

      // Add worktree if not already exists
      try {
        await execAsync(
          `git -C "${projectRoot}" worktree add "${worktreePath}" "${branch}" -B "${branch}-worktree"`
        );
      } catch {
        // Worktree might already exist, try to just switch
      }

      return {
        path: worktreePath,
        branch,
      };
    },

    async switchToWorktree(agentId: string): Promise<void> {
      const worktreePath = join(worktreesBase, agentId);

      if (!existsSync(worktreePath)) {
        throw new Error(`Worktree for agent ${agentId} does not exist`);
      }

      // Change to worktree directory for subsequent commands
      process.chdir(worktreePath);
    },

    async mergeWorktree(agentId: string, message?: string): Promise<void> {
      const worktreePath = join(worktreesBase, agentId);
      const branch = `agent/${agentId}`;

      try {
        // Merge the worktree branch into main
        await execAsync(
          `git -C "${projectRoot}" merge "${branch}" -m "${message || `Merge agent/${agentId} changes`}"`
        );
      } catch (error) {
        console.warn(`Merge conflict for agent ${agentId}:`, error);
        throw error;
      }
    },

    async deleteWorktree(agentId: string): Promise<void> {
      const worktreePath = join(worktreesBase, agentId);
      const branch = `agent/${agentId}`;

      try {
        // Remove worktree
        await execAsync(`git -C "${projectRoot}" worktree remove "${worktreePath}" --force`);
        // Remove branch
        await execAsync(`git -C "${projectRoot}" branch -D "${branch}"`);
      } catch {
        // Ignore errors when cleaning up
      }
    },

    async listWorktrees(): Promise<WorktreeInfo[]> {
      try {
        const { stdout } = await execAsync(
          `git -C "${projectRoot}" worktree list --porcelain`
        );

        const worktrees: WorktreeInfo[] = [];
        const lines = stdout.split('\n');
        let current: Partial<WorktreeInfo> = {};

        for (const line of lines) {
          if (line.startsWith('worktree ')) {
            current.path = line.slice(9);
          } else if (line.startsWith('branch ')) {
            current.branch = line.slice(8);
          }
        }

        if (current.path && current.branch) {
          worktrees.push(current as WorktreeInfo);
        }

        return worktrees;
      } catch {
        return [];
      }
    },

    getMainWorktree(): string {
      return projectRoot;
    },
  };
}

/**
 * Check if git is available and the project is a git repository
 */
export async function isGitRepository(path: string): Promise<boolean> {
  try {
    await execAsync(`git -C "${path}" rev-parse --git-dir`);
    return true;
  } catch {
    return false;
  }
}

/**
 * Get the current git status of a worktree
 */
export async function getGitStatus(worktreePath: string): Promise<{
  clean: boolean;
  branch: string;
  changes: string[];
}> {
  try {
    const { stdout: branch } = await execAsync(
      `git -C "${worktreePath}" branch --show-current`
    );
    const { stdout: status } = await execAsync(
      `git -C "${worktreePath}" status --porcelain`
    );

    const changes = status
      .split('\n')
      .filter((line) => line.trim())
      .map((line) => line.trim());

    return {
      clean: changes.length === 0,
      branch: branch.trim(),
      changes,
    };
  } catch {
    return {
      clean: true,
      branch: 'unknown',
      changes: [],
    };
  }
}

/**
 * Get the diff between main and a worktree branch
 */
export async function getWorktreeDiff(
  projectRoot: string,
  worktreeBranch: string
): Promise<string> {
  try {
    const { stdout } = await execAsync(
      `git -C "${projectRoot}" diff main...${worktreeBranch}`
    );
    return stdout;
  } catch {
    return '';
  }
}
