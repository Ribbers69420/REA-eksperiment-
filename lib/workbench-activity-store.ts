'use client';

import { useSyncExternalStore } from 'react';
import type { ReadinessStatus } from './readiness-engine';

export type ActivityCategory =
  | 'validation'
  | 'self_heal'
  | 'dependencies'
  | 'setup_wizard'
  | 'runtime';

export type ActivityOutcome = 'passed' | 'warning' | 'failed';

export interface ActivityDependencyCheck {
  name: string;
  status: ReadinessStatus;
  detail: string;
}

export interface WorkbenchActivityEntry {
  id: string;
  timestamp: string;
  category: ActivityCategory;
  outcome: ActivityOutcome;
  title: string;
  summary: string;
  durationMs: number;
  hostLabel?: string;
  score?: number;
  checks: ActivityDependencyCheck[];
  output: string;
}

const ACTIVITY_STORAGE_KEY = 'rea_workbench_activity_log_v1';
const MAX_ENTRIES = 100;
const EMPTY_ENTRIES: WorkbenchActivityEntry[] = [];

const activityListeners = new Set<() => void>();
let activityCachedRaw: string | null | undefined = undefined;
let activityCachedValue: WorkbenchActivityEntry[] = EMPTY_ENTRIES;

function readActivitySnapshot(): WorkbenchActivityEntry[] {
  if (typeof window === 'undefined') return EMPTY_ENTRIES;
  try {
    const raw = window.localStorage.getItem(ACTIVITY_STORAGE_KEY);
    if (raw === activityCachedRaw) return activityCachedValue;
    activityCachedRaw = raw;
    if (!raw) {
      activityCachedValue = EMPTY_ENTRIES;
      return activityCachedValue;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      activityCachedValue = parsed.filter(
        (item): item is WorkbenchActivityEntry =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          typeof item.timestamp === 'string' &&
          typeof item.title === 'string'
      );
    } else {
      activityCachedValue = EMPTY_ENTRIES;
    }
  } catch {
    activityCachedRaw = null;
    activityCachedValue = EMPTY_ENTRIES;
  }
  return activityCachedValue;
}

function subscribeActivity(listener: () => void): () => void {
  activityListeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === ACTIVITY_STORAGE_KEY) {
      activityCachedRaw = undefined;
      listener();
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }
  return () => {
    activityListeners.delete(listener);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage);
    }
  };
}

function commitEntries(next: WorkbenchActivityEntry[]): void {
  const capped = next.slice(0, MAX_ENTRIES);
  const serialized = JSON.stringify(capped);
  activityCachedRaw = serialized;
  activityCachedValue = capped;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(ACTIVITY_STORAGE_KEY, serialized);
    } catch {
      // Ignore storage quota failures
    }
  }
  activityListeners.forEach((fn) => fn());
}

export function appendWorkbenchActivity(
  entry: Omit<WorkbenchActivityEntry, 'id' | 'timestamp'> & { timestamp?: string }
): WorkbenchActivityEntry {
  const created: WorkbenchActivityEntry = {
    ...entry,
    id: `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: entry.timestamp || new Date().toISOString(),
  };
  const current = readActivitySnapshot();
  commitEntries([created, ...current]);
  return created;
}

export function clearWorkbenchActivityLog(): void {
  commitEntries([]);
}

export function useWorkbenchActivityLog(): WorkbenchActivityEntry[] {
  return useSyncExternalStore(
    subscribeActivity,
    readActivitySnapshot,
    () => EMPTY_ENTRIES
  );
}
