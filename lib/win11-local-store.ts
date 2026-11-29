'use client';

import { useSyncExternalStore } from 'react';
import { DEFAULT_WIN11_BUILDER_STATE, type Win11BuilderState } from './win11-workbench';

const CHECKLIST_STORAGE_KEY = 'rea_win11_workbench_checklist_v1';
const BUILDER_STORAGE_KEY = 'rea_win11_workbench_builder_v1';

const EMPTY_CHECKLIST: Record<string, boolean> = {};

const checklistListeners = new Set<() => void>();
let checklistCachedRaw: string | null | undefined = undefined;
let checklistCachedValue: Record<string, boolean> = EMPTY_CHECKLIST;

function readChecklistSnapshot(): Record<string, boolean> {
  if (typeof window === 'undefined') return EMPTY_CHECKLIST;
  try {
    const raw = window.localStorage.getItem(CHECKLIST_STORAGE_KEY);
    if (raw === checklistCachedRaw) return checklistCachedValue;
    checklistCachedRaw = raw;
    if (!raw) {
      checklistCachedValue = EMPTY_CHECKLIST;
      return checklistCachedValue;
    }
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const normalized: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'boolean') normalized[k] = v;
      }
      checklistCachedValue = normalized;
    } else {
      checklistCachedValue = EMPTY_CHECKLIST;
    }
  } catch {
    checklistCachedRaw = null;
    checklistCachedValue = EMPTY_CHECKLIST;
  }
  return checklistCachedValue;
}

function subscribeChecklist(listener: () => void): () => void {
  checklistListeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === CHECKLIST_STORAGE_KEY) {
      checklistCachedRaw = undefined;
      listener();
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }
  return () => {
    checklistListeners.delete(listener);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage);
    }
  };
}

export function setWin11ChecklistState(next: Record<string, boolean>): void {
  const serialized = JSON.stringify(next);
  checklistCachedRaw = serialized;
  checklistCachedValue = next;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CHECKLIST_STORAGE_KEY, serialized);
    } catch {
      // Ignore storage quota / privacy mode failures
    }
  }
  checklistListeners.forEach((fn) => fn());
}

export function toggleWin11ChecklistStep(stepId: string): void {
  const current = readChecklistSnapshot();
  setWin11ChecklistState({
    ...current,
    [stepId]: !current[stepId],
  });
}

export function resetWin11Checklist(): void {
  setWin11ChecklistState({});
}

export function useWin11Checklist(): Record<string, boolean> {
  return useSyncExternalStore(
    subscribeChecklist,
    readChecklistSnapshot,
    () => EMPTY_CHECKLIST
  );
}

// --- Shared Win11 PowerShell & MCP Builder Store ---

const builderListeners = new Set<() => void>();
let builderCachedRaw: string | null | undefined = undefined;
let builderCachedValue: Win11BuilderState = DEFAULT_WIN11_BUILDER_STATE;

function readBuilderSnapshot(): Win11BuilderState {
  if (typeof window === 'undefined') return DEFAULT_WIN11_BUILDER_STATE;
  try {
    const raw = window.localStorage.getItem(BUILDER_STORAGE_KEY);
    if (raw === builderCachedRaw) return builderCachedValue;
    builderCachedRaw = raw;
    if (!raw) {
      builderCachedValue = DEFAULT_WIN11_BUILDER_STATE;
      return builderCachedValue;
    }
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      builderCachedValue = {
        ...DEFAULT_WIN11_BUILDER_STATE,
        ...parsed,
      };
    } else {
      builderCachedValue = DEFAULT_WIN11_BUILDER_STATE;
    }
  } catch {
    builderCachedRaw = null;
    builderCachedValue = DEFAULT_WIN11_BUILDER_STATE;
  }
  return builderCachedValue;
}

function subscribeBuilder(listener: () => void): () => void {
  builderListeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === BUILDER_STORAGE_KEY) {
      builderCachedRaw = undefined;
      listener();
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }
  return () => {
    builderListeners.delete(listener);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage);
    }
  };
}

export function updateWin11BuilderState(
  updater: Partial<Win11BuilderState> | ((prev: Win11BuilderState) => Win11BuilderState)
): void {
  const prev = readBuilderSnapshot();
  const next =
    typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
  const serialized = JSON.stringify(next);
  builderCachedRaw = serialized;
  builderCachedValue = next;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(BUILDER_STORAGE_KEY, serialized);
    } catch {
      // Ignore storage quota / privacy mode failures
    }
  }
  builderListeners.forEach((fn) => fn());
}

export function resetWin11BuilderState(): void {
  updateWin11BuilderState({ ...DEFAULT_WIN11_BUILDER_STATE });
}

export function useWin11BuilderState(): Win11BuilderState {
  return useSyncExternalStore(
    subscribeBuilder,
    readBuilderSnapshot,
    () => DEFAULT_WIN11_BUILDER_STATE
  );
}
