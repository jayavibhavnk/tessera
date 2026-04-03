/**
 * UI State Store (Zustand)
 *
 * Centralized state management for the Tessera UI
 */

import { create } from 'zustand';
import type { SwarmConfig, Run, RunStatus, SwarmStatus } from '../../core/types';

interface UIState {
  // Swarms
  swarms: SwarmStatus[];
  currentSwarm: SwarmConfig | null;

  // Runs
  runs: Run[];
  currentRun: Run | null;

  // UI State
  isLoading: boolean;
  error: string | null;
  sidebarOpen: boolean;
  activeTab: 'swarms' | 'runs' | 'settings';

  // Actions
  setSwarms: (swarms: SwarmStatus[]) => void;
  setCurrentSwarm: (swarm: SwarmConfig | null) => void;
  addSwarm: (swarm: SwarmStatus) => void;
  removeSwarm: (swarmId: string) => void;

  setRuns: (runs: Run[]) => void;
  setCurrentRun: (run: Run | null) => void;
  addRun: (run: Run) => void;
  updateRunStatus: (runId: string, status: RunStatus) => void;

  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  toggleSidebar: () => void;
  setActiveTab: (tab: 'swarms' | 'runs' | 'settings') => void;
}

export const useUIStore = create<UIState>((set) => ({
  // Initial state
  swarms: [],
  currentSwarm: null,
  runs: [],
  currentRun: null,
  isLoading: false,
  error: null,
  sidebarOpen: true,
  activeTab: 'swarms',

  // Swarm actions
  setSwarms: (swarms) => set({ swarms }),
  setCurrentSwarm: (swarm) => set({ currentSwarm: swarm }),
  addSwarm: (swarm) => set((state) => ({ swarms: [...state.swarms, swarm] })),
  removeSwarm: (swarmId) =>
    set((state) => ({
      swarms: state.swarms.filter((s) => s.swarmId !== swarmId),
    })),

  // Run actions
  setRuns: (runs) => set({ runs }),
  setCurrentRun: (run) => set({ currentRun: run }),
  addRun: (run) => set((state) => ({ runs: [...state.runs, run] })),
  updateRunStatus: (runId, status) =>
    set((state) => ({
      runs: state.runs.map((r) =>
        r.id === runId ? { ...r, status } : r
      ),
      currentRun:
        state.currentRun?.id === runId
          ? { ...state.currentRun, status }
          : state.currentRun,
    })),

  // UI actions
  setLoading: (isLoading) => set({ isLoading }),
  setError: (error) => set({ error }),
  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
  setActiveTab: (activeTab) => set({ activeTab }),
}));
