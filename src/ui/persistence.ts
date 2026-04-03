/**
 * Browser-compatible persistence for UI state
 *
 * Uses localStorage for swarm configurations in the browser
 */

import type { SwarmConfig, SwarmStatus } from '../core/types';

const SWARMS_KEY = 'tessera:swarms';
const RUNS_KEY = 'tessera:runs';

export function saveSwarmToStorage(swarm: SwarmConfig): void {
  const swarms = listSwarmsFromStorage();
  const index = swarms.findIndex((s) => s.id === swarm.id);
  if (index >= 0) {
    swarms[index] = swarm;
  } else {
    swarms.push(swarm);
  }
  localStorage.setItem(SWARMS_KEY, JSON.stringify(swarms));
}

export function loadSwarmFromStorage(swarmId: string): SwarmConfig | null {
  const swarms = listSwarmsFromStorage();
  return swarms.find((s) => s.id === swarmId) || null;
}

export function listSwarmsFromStorage(): SwarmConfig[] {
  const data = localStorage.getItem(SWARMS_KEY);
  if (!data) return [];
  try {
    return JSON.parse(data) as SwarmConfig[];
  } catch {
    return [];
  }
}

export function deleteSwarmFromStorage(swarmId: string): boolean {
  const swarms = listSwarmsFromStorage();
  const filtered = swarms.filter((s) => s.id !== swarmId);
  if (filtered.length === swarms.length) return false;
  localStorage.setItem(SWARMS_KEY, JSON.stringify(filtered));
  return true;
}

export function getSwarmStatuses(): SwarmStatus[] {
  const swarms = listSwarmsFromStorage();
  return swarms.map((s) => ({
    swarmId: s.id,
    name: s.name,
    agentCount: s.agents.length,
    isRunning: false,
  }));
}

export interface StoredRun {
  id: string;
  swarmId: string;
  prompt: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export function saveRunToStorage(run: StoredRun): void {
  const runs = listRunsFromStorage();
  const index = runs.findIndex((r) => r.id === run.id);
  if (index >= 0) {
    runs[index] = run;
  } else {
    runs.push(run);
  }
  localStorage.setItem(RUNS_KEY, JSON.stringify(runs));
}

export function listRunsFromStorage(): StoredRun[] {
  const data = localStorage.getItem(RUNS_KEY);
  if (!data) return [];
  try {
    return JSON.parse(data) as StoredRun[];
  } catch {
    return [];
  }
}
