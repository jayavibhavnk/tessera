import React, { useState } from 'react';
import type { OrchestrationPattern, AgentConfig, AgentRole } from '../../core/types';

interface SwarmEditorProps {
  onBack: () => void;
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

export function SwarmEditor({ onBack }: SwarmEditorProps) {
  const [name, setName] = useState('My Swarm');
  const [pattern, setPattern] = useState<OrchestrationPattern>('sequential');
  const [agents, setAgents] = useState<AgentConfig[]>([
    {
      id: 'agent-1',
      name: 'Orchestrator',
      color: '#8B5CF6',
      adapter: { type: 'claude-code', command: 'claude-code' },
      role: 'orchestrator',
      capabilities: ['fullstack'],
    },
  ]);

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

  return (
    <div className="swarm-editor">
      <div className="editor-header">
        <button className="btn btn-secondary" onClick={onBack}>
          ← Back
        </button>
        <h1 className="editor-title">Create Swarm</h1>
        <button className="btn btn-primary" onClick={() => {}}>
          Save Swarm
        </button>
      </div>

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
                      adapter: { ...agent.adapter, type: (e.target as HTMLSelectElement).value as any },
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
