import React, { useState, useCallback } from 'react';
import type { OrchestrationPattern, AgentConfig, AgentRole, SwarmConfig, OrchestratorConfig, SharedContext, ExecutionConfig, PersistenceConfig } from '../../core/types';
import { useUIStore } from '../stores';
import { saveSwarmToStorage } from '../persistence';

// Browser-compatible swarm config creation (without Node.js path/fs)
function createSwarmConfig(name: string, pattern: OrchestrationPattern, agents: AgentConfig[], existingId?: string): SwarmConfig {
  const now = new Date();
  return {
    id: existingId || `swarm-${Date.now()}`,
    name,
    version: '1.0.0',
    orchestrator: {
      type: pattern,
      options: {
        maxRetries: 3,
        timeout: 300000,
      },
    } as OrchestratorConfig,
    agents,
    sharedContext: {
      projectRoot: './',
      filePatterns: ['**/*'],
      excludes: ['node_modules/**', '.git/**', 'dist/**'],
    } as SharedContext,
    execution: {
      runner: 'local',
      maxParallel: 3,
    } as ExecutionConfig,
    persistence: {
      saveLogs: true,
      saveArtifacts: true,
      resultsDirectory: '.agent-swarm/results',
    } as PersistenceConfig,
    createdAt: now,
    updatedAt: now,
  };
}

interface SwarmEditorProps {
  onBack: () => void;
  onSave?: () => void;
}

const PATTERNS: { value: OrchestrationPattern; label: string; description: string }[] = [
  { value: 'sequential', label: 'Sequential', description: 'Tasks execute one after another' },
  { value: 'parallel', label: 'Parallel', description: 'Multiple agents work simultaneously' },
  { value: 'hierarchical', label: 'Hierarchical', description: 'Leader coordinates workers' },
  { value: 'review-loop', label: 'Review Loop', description: 'Worker -> Reviewer -> Iterate' },
  { value: 'group-chat', label: 'Group Chat', description: 'Agents discuss peer-to-peer' },
];

const AGENT_ROLES: AgentRole[] = ['orchestrator', 'worker', 'reviewer', 'reporter'];
const ROLE_LABELS: Record<AgentRole, string> = {
  orchestrator: 'Orchestrator',
  worker: 'Worker',
  reviewer: 'Reviewer',
  reporter: 'Reporter',
};

export function SwarmEditor({ onBack, onSave }: SwarmEditorProps) {
  const { currentSwarm, setCurrentSwarm, addSwarm } = useUIStore();
  const [name, setName] = useState(currentSwarm?.name || 'My Swarm');
  const [pattern, setPattern] = useState<OrchestrationPattern>(currentSwarm?.orchestrator.type || 'sequential');
  const [agents, setAgents] = useState<AgentConfig[]>(
    currentSwarm?.agents || [
      {
        id: 'agent-1',
        name: 'Orchestrator',
        color: '#8B5CF6',
        adapter: { type: 'claude-code', command: 'claude-code' },
        role: 'orchestrator',
        capabilities: ['fullstack'],
      },
    ]
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const addAgent = () => {
    const newAgent: AgentConfig = {
      id: `agent-${Date.now()}`,
      name: `Agent ${agents.length + 1}`,
      color: '#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0'),
      adapter: { type: 'claude-code', command: 'claude-code' },
      role: 'worker',
      capabilities: ['fullstack'],
    };
    setAgents([...agents, newAgent]);
  };

  const removeAgent = (id: string) => {
    setAgents(agents.filter((a) => a.id !== id));
  };

  const updateAgent = (id: string, updates: Partial<AgentConfig>) => {
    setAgents(agents.map((a) => (a.id === id ? { ...a, ...updates } : a)));
  };

  const handleSave = useCallback(async () => {
    setError(null);
    setSaving(true);

    try {
      // Basic validation
      if (!name.trim()) {
        setError('Swarm name is required');
        setSaving(false);
        return;
      }
      if (agents.length === 0) {
        setError('At least one agent is required');
        setSaving(false);
        return;
      }
      for (const agent of agents) {
        if (!agent.name.trim()) {
          setError('All agents must have names');
          setSaving(false);
          return;
        }
      }

      // Build swarm config from current state
      const swarm = createSwarmConfig(
        name.trim(),
        pattern,
        agents.map((a) => ({
          ...a,
          id: a.id.startsWith('agent-') ? a.id : `agent-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        })),
        currentSwarm?.id
      );

      // Save to localStorage
      saveSwarmToStorage(swarm);

      // Update store
      setCurrentSwarm(swarm);
      addSwarm({
        swarmId: swarm.id,
        name: swarm.name,
        agentCount: swarm.agents.length,
        isRunning: false,
      });

      onSave?.();
      onBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save swarm');
    } finally {
      setSaving(false);
    }
  }, [name, pattern, agents, currentSwarm, setCurrentSwarm, addSwarm, onBack, onSave]);

  return (
    <div className="swarm-editor">
      <div className="editor-header">
        <button className="btn btn-secondary" onClick={onBack}>
          ← Back
        </button>
        <h1 className="editor-title">{currentSwarm ? 'Edit Swarm' : 'Create Swarm'}</h1>
        <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
          {saving ? 'Saving...' : 'Save Swarm'}
        </button>
      </div>

      {error && (
        <div className="editor-error">
          {error}
        </div>
      )}

      <div className="editor-section">
        <label className="editor-label">Swarm Name</label>
        <input
          type="text"
          className="editor-input"
          value={name}
          onChange={(e) => setName((e.target as HTMLInputElement).value)}
          placeholder="My Swarm"
        />
      </div>

      <div className="editor-section">
        <label className="editor-label">Orchestration Pattern</label>
        <div className="pattern-grid">
          {PATTERNS.map((p) => (
            <div
              key={p.value}
              className={`pattern-card ${pattern === p.value ? 'selected' : ''}`}
              onClick={() => setPattern(p.value)}
            >
              <div className="pattern-label">{p.label}</div>
              <div className="pattern-description">{p.description}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="editor-section">
        <div className="section-header">
          <label className="editor-label">Agents</label>
          <button className="btn btn-secondary" onClick={addAgent}>
            + Add Agent
          </button>
        </div>

        <div className="agent-list">
          {agents.map((agent) => (
            <div key={agent.id} className="agent-card">
              <div className="agent-header">
                <input
                  type="color"
                  value={agent.color}
                  onChange={(e) => updateAgent(agent.id, { color: (e.target as HTMLInputElement).value })}
                  className="color-picker"
                />
                <input
                  type="text"
                  value={agent.name}
                  onChange={(e) => updateAgent(agent.id, { name: (e.target as HTMLInputElement).value })}
                  className="agent-name-input"
                />
                <select
                  value={agent.role}
                  onChange={(e) => updateAgent(agent.id, { role: (e.target as HTMLSelectElement).value as AgentRole })}
                  className="agent-role-select"
                >
                  {AGENT_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {ROLE_LABELS[role]}
                    </option>
                  ))}
                </select>
                <select
                  value={agent.adapter.type}
                  onChange={(e) =>
                    updateAgent(agent.id, {
                      adapter: { ...agent.adapter, type: (e.target as HTMLSelectElement).value as AgentConfig['adapter']['type'] },
                    })
                  }
                  className="agent-type-select"
                >
                  <option value="claude-code">Claude Code</option>
                  <option value="codex">Codex</option>
                  <option value="cline">Cline</option>
                  <option value="custom">Custom</option>
                </select>
                {agents.length > 1 && (
                  <button className="btn-icon" onClick={() => removeAgent(agent.id)}>
                    ×
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
