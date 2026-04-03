/**
 * OpenAI Codex CLI adapter
 */

import { spawn, type ChildProcess } from 'child_process';
import type { AgentAdapter, AgentExecutionResult, AvailabilityCheck, ExecutionContext } from './types';
import type { AgentConfig, Task, AgentMessage } from '../core/types';

export class CodexAdapter implements AgentAdapter {
  readonly type = 'codex';
  private process?: ChildProcess;

  constructor(private config: AgentConfig) {}

  async checkAvailability(): Promise<AvailabilityCheck> {
    return new Promise((resolve) => {
      const proc = spawn('codex', ['--version'], { shell: true });

      proc.on('error', (err) => {
        resolve({
          available: false,
          reason: `Codex not found: ${err.message}`,
        });
      });

      let output = '';
      proc.stdout?.on('data', (data) => {
        output += data.toString();
      });

      proc.on('close', (code) => {
        if (code === 0 && output.trim()) {
          resolve({
            available: true,
            version: output.trim(),
          });
        } else {
          // Try alternate command
          this.checkCodexWithHelp().then(resolve);
        }
      });

      setTimeout(() => {
        proc.kill();
        resolve({
          available: false,
          reason: 'Version check timed out',
        });
      }, 5000);
    });
  }

  private async checkCodexWithHelp(): Promise<AvailabilityCheck> {
    return new Promise((resolve) => {
      const proc = spawn('npx', ['-y', '@openai/codex', '--version'], {
        shell: true,
        timeout: 10000,
      });

      let output = '';
      proc.stdout?.on('data', (data) => {
        output += data.toString();
      });

      proc.on('close', (code) => {
        if (code === 0) {
          resolve({
            available: true,
            version: output.trim() || 'latest',
          });
        } else {
          resolve({
            available: false,
            reason: 'Codex not installed. Install with: npm install -g @openai/codex',
          });
        }
      });

      proc.on('error', () => {
        resolve({
          available: false,
          reason: 'Codex not installed',
        });
      });
    });
  }

  async execute(task: Task, context: ExecutionContext): Promise<AgentExecutionResult> {
    const startTime = Date.now();
    const artifacts: AgentExecutionResult['artifacts'] = [];
    let output = '';

    return new Promise((resolve) => {
      const prompt = this.buildPrompt(task, context);

      // Build command - Codex uses different CLI syntax
      const args = [
        '--prompt', prompt,
        ...(context.workingDirectory ? ['--dir', context.workingDirectory] : []),
      ];

      const proc = spawn('codex', args, {
        cwd: context.workingDirectory,
        env: {
          ...process.env,
          ...this.config.adapter.env,
          ...context.environment,
          // Codex requires OPENAI_API_KEY
          ...(process.env.OPENAI_API_KEY ? { OPENAI_API_KEY: process.env.OPENAI_API_KEY } : {}),
        },
        shell: true,
      });

      this.process = proc;

      proc.stdout?.on('data', (data) => {
        const chunk = data.toString();
        output += chunk;
        context.onLog?.(chunk);
      });

      proc.stderr?.on('data', (data) => {
        const chunk = data.toString();
        output += chunk;
        context.onLog?.(`[stderr] ${chunk}`);
      });

      proc.on('error', (err) => {
        resolve({
          success: false,
          taskId: task.id,
          output,
          artifacts,
          error: err.message,
          duration: Date.now() - startTime,
        });
      });

      proc.on('close', (code) => {
        const duration = Date.now() - startTime;
        const success = code === 0;

        this.parseArtifacts(output, artifacts);

        resolve({
          success,
          taskId: task.id,
          output,
          artifacts,
          error: success ? undefined : `Exit code: ${code}`,
          duration,
        });
      });

      context.abortSignal?.addEventListener('abort', () => {
        proc.kill('SIGTERM');
        resolve({
          success: false,
          taskId: task.id,
          output,
          artifacts,
          error: 'Task aborted',
          duration: Date.now() - startTime,
        });
      });
    });
  }

  async sendMessage(message: AgentMessage): Promise<void> {
    // Codex doesn't have built-in messaging, would need external queue
  }

  async getInbox(): Promise<AgentMessage[]> {
    return [];
  }

  async cleanup(): Promise<void> {
    if (this.process) {
      this.process.kill('SIGTERM');
      this.process = undefined;
    }
  }

  private buildPrompt(task: Task, context: ExecutionContext): string {
    const lines: string[] = [];

    lines.push(`# Task`);
    lines.push(task.description);
    lines.push('');

    if (task.context.relevantFiles.length > 0) {
      lines.push('# Relevant Files');
      for (const file of task.context.relevantFiles) {
        lines.push(`- ${file}`);
      }
      lines.push('');
    }

    if (task.context.priorResults) {
      lines.push('# Context');
      lines.push(task.context.priorResults);
      lines.push('');
    }

    lines.push('# Instructions');
    lines.push('Complete the task. Report changes made.');

    return lines.join('\n');
  }

  private parseArtifacts(output: string, artifacts: AgentExecutionResult['artifacts']): void {
    const fileRegex = /(?:Modified|Created|Updated):?\s*([^\s]+)/gi;
    let match;

    while ((match = fileRegex.exec(output)) !== null) {
      artifacts.push({
        path: match[1],
        content: '[Detected in output]',
      });
    }
  }
}

export function createCodexAdapter(config: AgentConfig): CodexAdapter {
  return new CodexAdapter(config);
}
