import React, { useState } from 'react';
import { useUIStore } from './stores';
import { Dashboard } from './pages/Dashboard';
import { SwarmEditor } from './pages/SwarmEditor';
import { RunMonitor } from './pages/RunMonitor';
import { Sidebar } from './components/Sidebar';
import './styles.css';

export function App() {
  const { sidebarOpen, activeTab } = useUIStore();
  const [currentPage, setCurrentPage] = useState<'dashboard' | 'editor' | 'monitor'>('dashboard');

  return (
    <div className="app">
      <Sidebar
        isOpen={sidebarOpen}
        activeTab={activeTab}
        onNavigate={setCurrentPage}
      />

      <main className="main-content">
        {currentPage === 'dashboard' && <Dashboard onSelectSwarm={() => setCurrentPage('editor')} />}
        {currentPage === 'editor' && <SwarmEditor onBack={() => setCurrentPage('dashboard')} />}
        {currentPage === 'monitor' && <RunMonitor onBack={() => setCurrentPage('dashboard')} />}
      </main>
    </div>
  );
}
