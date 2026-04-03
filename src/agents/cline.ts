/**
 * Cline CLI adapter
 */

import { spawn, type ChildProcess } from 'child_process';
import type { AgentAdapter, AgentExecutionResult, AvailabilityCheck, ExecutionContext } from './types';
import type { AgentConfig, Task, AgentMessage } from '../core/types';

export class ClineAdapter implements AgentAdapter {
  readonly type = 'cline';
  private process?: ChildProcess;
  private messageQueue: AgentMessage[] = [];
  private inbox: Map<string, AgentMessage[]> = new Map();

  constructor(private config: AgentConfig) {}

  async checkAvailability(): Promise<AvailabilityCheck> {
    return new Promise((resolve) => {
      // Check for cline CLI
      const proc = spawn('cline', ['--version'], { shell: true });

      proc.on('error', () => {
        // Try npx
        this.checkClineWithNpx().then(resolve);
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
          this.checkClineWithNpx().then(resolve);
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

  private async checkClineWithNpx(): Promise<AvailabilityCheck> {
    return new Promise((resolve) => {
      const proc = spawn('npx', ['-y', 'cline', '--version'], {
        shell: true,
        timeout: 15000,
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
            reason: 'Cline not installed. Install with: npm install -g @anthropic-ai/cline',
          });
        }
      });

      proc.on('error', () => {
        resolve({
          available: false,
          reason: 'Cline not installed',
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

      const args = [
        'task',
        prompt,
        ...(this.config.model ? ['--model', this.config.model] : []),
      ];

      const proc = spawn('cline', args, {
        cwd: context.workingDirectory,
        env: {
          ...process.env,
          ...this.config.adapter.env,
          ...context.environment,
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
    // Store message in local queue for inter-agent communication
    this.messageQueue.push(message);

    // If direct message, add to recipient's inbox
    if (message.to !== 'broadcast') {
      const recipientMessages = this.inbox.get(message.to) || [];
      recipientMessages.push(message);
      this.inbox.set(message.to, recipientMessages);
    }
  }

  async getInbox(): Promise<AgentMessage[]> {
    const myMessages = this.inbox.get(this.config.id) || [];
    // Clear messages after reading
    this.inbox.set(this.config.id, []);
    return myMessages;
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
      lines.push('Files to work with:');
      for (const file of task.context.relevantFiles) {
        lines.push(`  - ${file}`);
      }
      lines.push('');
    }

    if (task.context.priorResults) {
      lines.push('Previous context:');
      lines.push(task.context.priorResults);
      lines.push('');
    }

    lines.push('Requirements:');
    lines.push('- Complete the task efficiently');
    lines.push('- Make minimal, focused changes');
    lines.push('- Report any issues');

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

export function createClineAdapter(config: AgentConfig): ClineAdapter {
  return new ClineAdapter(config);
}
