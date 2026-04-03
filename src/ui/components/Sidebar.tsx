import React from 'react';

interface SidebarProps {
  isOpen: boolean;
  activeTab: 'swarms' | 'runs' | 'settings';
  onNavigate: (page: 'dashboard' | 'editor' | 'monitor') => void;
}

export function Sidebar({ isOpen, activeTab, onNavigate }: SidebarProps) {
  return (
    <aside className={`sidebar ${isOpen ? '' : 'collapsed'}`}>
      <div className="sidebar-header">
        <span className="sidebar-logo">◇</span>
        {isOpen && <span className="sidebar-title">Tessera</span>}
      </div>

      <nav className="sidebar-nav">
        <div
          className={`nav-item ${activeTab === 'swarms' ? 'active' : ''}`}
          onClick={() => onNavigate('dashboard')}
        >
          <span className="nav-icon">◇</span>
          {isOpen && <span>Swarms</span>}
        </div>

        <div
          className={`nav-item ${activeTab === 'runs' ? 'active' : ''}`}
          onClick={() => onNavigate('monitor')}
        >
          <span className="nav-icon">▶</span>
          {isOpen && <span>Runs</span>}
        </div>

        <div className="nav-item">
          <span className="nav-icon">⚙</span>
          {isOpen && <span>Settings</span>}
        </div>
      </nav>

      <div className="sidebar-footer" style={{ padding: '16px', borderTop: '1px solid var(--border)' }}>
        {isOpen && (
          <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
            <div>v0.1.0</div>
            <div style={{ marginTop: '4px' }}>Agent Swarm</div>
          </div>
        )}
      </div>
    </aside>
  );
}
