import React, { useEffect, useState } from 'react';
import type { TaskStatus } from '../../core/types';
import { useUIStore } from '../stores';

interface RunMonitorProps {
  onBack: () => void;
}

const COLUMNS: { status: TaskStatus; label: string; color: string }[] = [
  { status: 'pending', label: 'Pending', color: '#A1A1AA' },
  { status: 'in_progress', label: 'In Progress', color: '#3B82F6' },
  { status: 'review', label: 'Review', color: '#F59E0B' },
  { status: 'completed', label: 'Completed', color: '#22C55E' },
];

export function RunMonitor({ onBack }: RunMonitorProps) {
  const { currentRun, runs } = useUIStore();
  const [progress, setProgress] = useState(0);

  // Use currentRun from store, or find most recent run
  const run = currentRun || (runs.length > 0 ? runs[runs.length - 1] : null);

  useEffect(() => {
    if (run?.tasks) {
      const completed = run.tasks.filter((t) => t.status === 'completed' || t.status === 'failed').length;
      const total = run.tasks.length;
      setProgress(total > 0 ? Math.round((completed / total) * 100) : 0);
    }
  }, [run]);

  if (!run) {
    return (
      <div className="run-monitor">
        <div className="run-header">
          <button className="btn btn-secondary" onClick={onBack}>
            ← Back
          </button>
          <h1 className="run-title">No Active Run</h1>
        </div>
        <div className="empty-state">
          <div className="empty-icon">◇</div>
          <div className="empty-title">No runs yet</div>
          <div className="empty-description">
            Start a run from the Dashboard to see live task progress
          </div>
        </div>
      </div>
    );
  }

  const tasks = run.tasks || [];
  const statusLabels: Record<string, string> = {
    initialized: 'Initializing',
    planning: 'Planning',
    executing: 'Executing',
    reviewing: 'Reviewing',
    completed: 'Completed',
    failed: 'Failed',
    cancelled: 'Cancelled',
  };

  return (
    <div className="run-monitor">
      <div className="run-header">
        <button className="btn btn-secondary" onClick={onBack}>
          ← Back
        </button>
        <h1 className="run-title">Active Run</h1>
        {run.status === 'executing' && (
          <button className="btn btn-secondary">Cancel</button>
        )}
      </div>

      <div className="run-status">
        Status: <span className={`status-badge status-${run.status}`}>{statusLabels[run.status] || run.status}</span>
      </div>

      <div className="run-progress">
        <div className="progress-bar">
          <div className="progress-fill" style={{ width: `${progress}%` }} />
        </div>
        <div className="progress-text">
          <span>{tasks.filter((t) => t.status === 'completed').length} of {tasks.length} tasks completed</span>
          <span>{progress}%</span>
        </div>
      </div>

      <div className="task-board">
        {COLUMNS.map((column) => {
          const columnTasks = tasks.filter((t) => t.status === column.status);
          return (
            <div key={column.status} className="task-column">
              <div className="task-column-header">
                {column.label}
                <span className="task-count">{columnTasks.length}</span>
              </div>
              {columnTasks.map((task) => (
                <div key={task.id} className="task-card">
                  <div className="task-description">{task.description}</div>
                  {task.assignedAgent && (
                    <div className="task-agent">
                      <span className="agent-dot" style={{ background: '#8B5CF6' }} />
                      Agent: {task.assignedAgent}
                    </div>
                  )}
                  {task.error && (
                    <div className="task-error">{task.error}</div>
                  )}
                  {task.reviewFeedback && (
                    <div className="task-feedback">{task.reviewFeedback}</div>
                  )}
                </div>
              ))}
              {columnTasks.length === 0 && (
                <div className="task-empty">No tasks</div>
              )}
            </div>
          );
        })}
      </div>

      {run.events && run.events.length > 0 && (
        <div className="run-events">
          <h3>Recent Events</h3>
          <div className="events-list">
            {run.events.slice(-10).reverse().map((event) => (
              <div key={event.id} className="event-item">
                <span className="event-time">
                  {new Date(event.timestamp).toLocaleTimeString()}
                </span>
                <span className="event-message">{event.message}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
