import React from 'react';
import { useUIStore } from '../stores';
import type { SwarmStatus, OrchestrationPattern } from '../../core/types';

interface DashboardProps {
  onSelectSwarm: () => void;
}

const PATTERN_LABELS: Record<OrchestrationPattern, string> = {
  sequential: 'Sequential',
  parallel: 'Parallel',
  hierarchical: 'Hierarchical',
  'review-loop': 'Review Loop',
  'group-chat': 'Group Chat',
};

const AGENT_COLORS = ['#8B5CF6', '#10B981', '#F97316', '#EC4899', '#3B82F6', '#22C55E'];

export function Dashboard({ onSelectSwarm }: DashboardProps) {
  const { swarms } = useUIStore();

  return (
    <div className="dashboard">
      <div className="dashboard-header">
        <h1 className="dashboard-title">Swarms</h1>
        <button className="btn btn-primary" onClick={onSelectSwarm}>
          + New Swarm
        </button>
      </div>

      {swarms.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">◇</div>
          <div className="empty-title">No swarms yet</div>
          <div className="empty-description">
            Create your first swarm to start orchestrating agents
          </div>
          <button className="btn btn-primary" onClick={onSelectSwarm}>
            Create Swarm
          </button>
        </div>
      ) : (
        <div className="swarm-grid">
          {swarms.map((swarm) => (
            <SwarmCard key={swarm.swarmId} swarm={swarm} />
          ))}
        </div>
      )}
    </div>
  );
}

function SwarmCard({ swarm }: { swarm: SwarmStatus }) {
  return (
    <div className="swarm-card">
      <div className="swarm-card-header">
        <span className="swarm-name">{swarm.name}</span>
        <span className="swarm-pattern">
          {PATTERN_LABELS[swarm.name as OrchestrationPattern] || swarm.name}
        </span>
      </div>
      <div className="swarm-description">
        Agent swarm with {swarm.agentCount} agent(s)
      </div>
      <div className="swarm-agents">
        {Array.from({ length: Math.min(swarm.agentCount, 6) }).map((_, i) => (
          <span
            key={i}
            className="agent-dot"
            style={{ background: AGENT_COLORS[i % AGENT_COLORS.length] }}
          />
        ))}
      </div>
      <div className="swarm-footer">
        <span>
          <span className={`status-dot ${swarm.isRunning ? 'running' : 'idle'}`} />
          {' '}
          {swarm.isRunning ? 'Running' : 'Idle'}
        </span>
        {swarm.lastRun && <span>{swarm.lastRun}</span>}
      </div>
    </div>
  );
}
