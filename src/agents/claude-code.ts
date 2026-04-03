/**
 * Claude Code CLI adapter
 */

import { spawn, type ChildProcess } from 'child_process';
import type { AgentAdapter, AgentExecutionResult, AvailabilityCheck, ExecutionContext } from './types';
import type { AgentConfig, Task, AgentMessage } from '../core/types';

export class ClaudeCodeAdapter implements AgentAdapter {
  readonly type = 'claude-code';
  private process?: ChildProcess;
  private messageQueue: AgentMessage[] = [];

  constructor(private config: AgentConfig) {}

  async checkAvailability(): Promise<AvailabilityCheck> {
    return new Promise((resolve) => {
      const proc = spawn('claude-code', ['--version'], { shell: true });

      proc.on('error', (err) => {
        resolve({
          available: false,
          reason: `Claude Code not found: ${err.message}`,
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
          resolve({
            available: false,
            reason: code ? `Exit code: ${code}` : 'No version output',
          });
        }
      });

      // Timeout after 5 seconds
      setTimeout(() => {
        proc.kill();
        resolve({
          available: false,
          reason: 'Version check timed out',
        });
      }, 5000);
    });
  }

  async execute(task: Task, context: ExecutionContext): Promise<AgentExecutionResult> {
    const startTime = Date.now();
    const artifacts: AgentExecutionResult['artifacts'] = [];
    let output = '';

    return new Promise((resolve) => {
      // Build the command with task prompt
      const prompt = this.buildPrompt(task, context);
      const args = [
        '--print',
        '--no-input-hydration',
        '--no-browser',
        ...(this.config.model ? ['--model', this.config.model] : []),
        ...(this.config.systemPrompt ? ['--system-prompt', this.config.systemPrompt] : []),
      ];

      const proc = spawn('claude-code', args, {
        cwd: context.workingDirectory,
        env: { ...process.env, ...this.config.adapter.env, ...context.environment },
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

      // Send the prompt via stdin
      proc.stdin?.write(prompt);
      proc.stdin?.end();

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

        // Parse output for artifacts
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

      // Handle abort signal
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
    this.messageQueue.push(message);
    // In a full implementation, this would use a message bus or CLI command
    // like `oh inbox send` from ClawTeam
  }

  async getInbox(): Promise<AgentMessage[]> {
    // In a full implementation, this would query the agent's inbox
    // return messages from a message queue or CLI
    return this.messageQueue.splice(0);
  }

  async cleanup(): Promise<void> {
    if (this.process) {
      this.process.kill('SIGTERM');
      this.process = undefined;
    }
  }

  private buildPrompt(task: Task, context: ExecutionContext): string {
    const lines: string[] = [];

    lines.push(`Task: ${task.description}`);
    lines.push('');

    if (task.context.relevantFiles.length > 0) {
      lines.push('Relevant files:');
      for (const file of task.context.relevantFiles) {
        lines.push(`  - ${file}`);
      }
      lines.push('');
    }

    if (task.context.priorResults) {
      lines.push('Context from previous tasks:');
      lines.push(task.context.priorResults);
      lines.push('');
    }

    lines.push('Instructions:');
    lines.push('1. Complete the task described above');
    lines.push('2. Make minimal changes - only what was requested');
    lines.push('3. Report any errors or issues');

    return lines.join('\n');
  }

  private parseArtifacts(output: string, artifacts: AgentExecutionResult['artifacts']): void {
    // Simple artifact detection from output
    // In a real implementation, this would parse structured output or use file watching
    const fileRegex = /(?:Modified|Created|Updated):?\s*([^\s]+)/gi;
    let match;

    while ((match = fileRegex.exec(output)) !== null) {
      artifacts.push({
        path: match[1],
        content: `[Detected in output]`,
      });
    }
  }
}

export function createClaudeCodeAdapter(config: AgentConfig): ClaudeCodeAdapter {
  return new ClaudeCodeAdapter(config);
}
