/**
 * Modal runner - executes agents in Modal cloud containers
 *
 * Modal provides serverless GPU access for running AI agents
 */

import type { AgentConfig, Task, ModalConfig } from '../core/types';
import type { AgentExecutionResult, ExecutionContext } from '../agents/types';
import type { Runner, RunnerConfig, RunnerStatus, WorkerStatus } from './base';

// Modal client interface - will be populated when Modal SDK is available
interface ModalClient {
  volume?: unknown;
  image?: unknown;
}

export interface ModalRunnerConfig extends RunnerConfig {
  modalConfig: ModalConfig;
  workspace?: string;
  secretName?: string;
}

export class ModalRunner implements Runner {
  private config: ModalRunnerConfig;
  private workers: Map<string, WorkerStatus> = new Map();
  private results: Map<string, AgentExecutionResult> = new Map();
  private client: ModalClient = {};
  private initialized = false;

  constructor(config: Partial<ModalRunnerConfig> = {}) {
    this.config = {
      maxParallel: config.maxParallel || 5,
      timeout: config.timeout || 600000, // 10 min for Modal
      modalConfig: config.modalConfig || {
        gpu: 't4',
        memory: 4,
        timeout: 600,
      },
      workspace: config.workspace,
      secretName: config.secretName,
    };

    // Initialize worker slots
    for (let i = 0; i < this.config.maxParallel; i++) {
      const workerId = `modal-worker-${i}`;
      this.workers.set(workerId, {
        id: workerId,
        agentId: '',
        status: 'idle',
      });
    }
  }

  async initialize(): Promise<void> {
    // Import Modal SDK if available
    try {
      // In a real implementation, this would initialize Modal client
      // const { Client } = await import('@modal/modal-client');
      // this.client = new Client();

      // For now, we'll simulate the Modal connection
      console.log('[ModalRunner] Initializing Modal client...');
      console.log('[ModalRunner] GPU:', this.config.modalConfig.gpu);
      console.log('[ModalRunner] Memory:', this.config.modalConfig.memory, 'GB');

      this.initialized = true;
    } catch (error) {
      console.warn('[ModalRunner] Modal SDK not available, running in simulation mode');
      this.initialized = true;
    }
  }

  async execute(
    agent: AgentConfig,
    task: Task,
    context: ExecutionContext
  ): Promise<AgentExecutionResult> {
    if (!this.initialized) {
      await this.initialize();
    }

    const workerId = await this.acquireWorker(agent.id);
    if (!workerId) {
      throw new Error('No available Modal workers');
    }

    const worker = this.workers.get(workerId)!;
    worker.status = 'busy';
    worker.taskId = task.id;
    worker.agentId = agent.id;

    try {
      const result = await this.executeInModal(workerId, agent, task, context);
      this.results.set(task.id, result);
      return result;
    } finally {
      this.releaseWorker(workerId);
    }
  }

  async executeParallel(
    agents: AgentConfig[],
    tasks: Task[],
    context: ExecutionContext
  ): Promise<AgentExecutionResult[]> {
    // Execute all tasks in parallel using Modal's concurrency
    const promises = agents.map((agent, i) => {
      const task = tasks[i] || tasks[0];
      return this.execute(agent, task, context);
    });

    return Promise.all(promises);
  }

  getStatus(): RunnerStatus {
    const workers = Array.from(this.workers.values());
    return {
      running: workers.filter((w) => w.status === 'busy').length,
      queued: 0,
      completed: Array.from(this.results.values()).filter((r) => r.success).length,
      failed: Array.from(this.results.values()).filter((r) => !r.success).length,
      workers,
    };
  }

  async cleanup(): Promise<void> {
    // Modal handles cleanup automatically when containers stop
    this.workers.clear();
    this.results.clear();
    this.initialized = false;
  }

  private async acquireWorker(agentId: string): Promise<string | null> {
    for (const [id, worker] of this.workers) {
      if (worker.status === 'idle') {
        return id;
      }
    }
    return null;
  }

  private releaseWorker(workerId: string): void {
    const worker = this.workers.get(workerId);
    if (worker) {
      worker.status = 'idle';
      worker.taskId = undefined;
      worker.currentAction = undefined;
    }
  }

  private async executeInModal(
    workerId: string,
    agent: AgentConfig,
    task: Task,
    context: ExecutionContext
  ): Promise<AgentExecutionResult> {
    const startTime = Date.now();
    const worker = this.workers.get(workerId)!;
    worker.currentAction = 'Starting Modal container';

    try {
      // Build the Modal function call
      const modalFunction = this.createModalFunction(agent, task);

      worker.currentAction = 'Running in Modal';

      // In a real implementation, this would call:
      // const result = await modalFunction.remote(
      //   task.description,
      //   context.workingDirectory,
      //   { gpu: this.config.modalConfig.gpu, memory: this.config.modalConfig.memory }
      // );

      // For now, simulate execution
      await this.simulateExecution(task, context);

      worker.currentAction = 'Collecting results';

      return {
        success: true,
        taskId: task.id,
        output: `Executed in Modal: ${task.description}`,
        artifacts: [],
        duration: Date.now() - startTime,
      };
    } catch (error) {
      return {
        success: false,
        taskId: task.id,
        output: '',
        artifacts: [],
        error: error instanceof Error ? error.message : 'Unknown error',
        duration: Date.now() - startTime,
      };
    }
  }

  private createModalFunction(agent: AgentConfig, task: Task): string {
    // This would create a Modal function definition
    // In practice, Modal uses Python decorators
    return `
@stub.function(
    gpu="${this.config.modalConfig.gpu || 't4'}",
    memory=${this.config.modalConfig.memory || 4096},
    timeout=${this.config.modalConfig.timeout || 600},
    secrets=[modal.Secret.from_name("${this.config.secretName || 'openai-api-key'}")]
)
def run_agent_task(prompt: str, workdir: str):
    # Agent execution code here
    pass
`;
  }

  private async simulateExecution(
    task: Task,
    context: ExecutionContext
  ): Promise<void> {
    // Simulate Modal cold start + execution
    const coldStart = 3000 + Math.random() * 2000; // 3-5 seconds
    const execution = 5000 + Math.random() * 5000; // 5-10 seconds

    await new Promise((resolve) => setTimeout(resolve, coldStart + execution));

    context.onLog?.(`[Modal] Container started`);
    context.onLog?.(`[Modal] Executing: ${task.description}`);
    context.onLog?.(`[Modal] Task completed`);
  }
}

/**
 * Modal deployment configuration
 */
export function createModalDeployment(config: ModalRunnerConfig): ModalDeployment {
  return new ModalDeployment(config);
}

export class ModalDeployment {
  constructor(private config: ModalRunnerConfig) {}

  /**
   * Generate Modal spec for deployment
   */
  generateSpec(): ModalSpec {
    return {
      name: 'agent-swarm-runner',
      pythonRequirements: [
        'modal>=0.60',
        'openai>=1.0',
        'anthropic>=0.18',
      ],
      image: this.config.modalConfig.image,
      gpu: this.config.modalConfig.gpu,
      memory: this.config.modalConfig.memory,
      timeout: this.config.modalConfig.timeout,
    };
  }
}

interface ModalSpec {
  name: string;
  pythonRequirements: string[];
  image?: string;
  gpu?: string;
  memory?: number;
  timeout?: number;
}
