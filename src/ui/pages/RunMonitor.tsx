import React from 'react';
import type { TaskStatus } from '../../core/types';

interface RunMonitorProps {
  onBack: () => void;
}

const COLUMNS: { status: TaskStatus; label: string; color: string }[] = [
  { status: 'pending', label: 'Pending', color: '#A1A1AA' },
  { status: 'in_progress', label: 'In Progress', color: '#3B82F6' },
  { status: 'review', label: 'Review', color: '#F59E0B' },
  { status: 'completed', label: 'Completed', color: '#22C55E' },
];

// Mock data for demonstration
const MOCK_TASKS = [
  { id: '1', description: 'Implement user authentication', status: 'completed' as TaskStatus, agent: 'Claude' },
  { id: '2', description: 'Create API endpoints', status: 'in_progress' as TaskStatus, agent: 'Claude' },
  { id: '3', description: 'Write unit tests', status: 'pending' as TaskStatus, agent: 'Codex' },
  { id: '4', description: 'Review security', status: 'review' as TaskStatus, agent: 'Reviewer' },
];

export function RunMonitor({ onBack }: RunMonitorProps) {
  const progress = 45;

  return (
    <div className="run-monitor">
      <div className="run-header">
        <button className="btn btn-secondary" onClick={onBack}>
          ← Back
        </button>
        <h1 className="run-title">Active Run</h1>
        <button className="btn btn-secondary">Cancel</button>
      </div>

      <div className="run-progress">
        <div className="progress-bar">
          <div className="progress-fill" style={{ width: `${progress}%` }} />
        </div>
        <div className="progress-text">
          <span>Planning decomposition</span>
          <span>{progress}%</span>
        </div>
      </div>

      <div className="task-board">
        {COLUMNS.map((column) => (
          <div key={column.status} className="task-column">
            <div className="task-column-header">
              {column.label}
              <span className="task-count">
                {MOCK_TASKS.filter((t) => t.status === column.status).length}
              </span>
            </div>
            {MOCK_TASKS.filter((t) => t.status === column.status).map((task) => (
              <div key={task.id} className="task-card">
                <div className="task-description">{task.description}</div>
                <div className="task-agent">
                  <span
                    className="agent-dot"
                    style={{ background: column.color }}
                  />
                  {task.agent}
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
