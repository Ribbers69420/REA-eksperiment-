'use client';

import { useSyncExternalStore } from 'react';
import {
  autoCorrectEnvConfig,
  type NormalizedEnvConfig,
  type PersistedEnvConfigInput,
} from './self-heal-engine';

export interface WorkbenchEnvConfig extends NormalizedEnvConfig {
  savedAt: string | null;
  wizardCompleted: boolean;
}

export const DEFAULT_WORKBENCH_ENV_CONFIG: WorkbenchEnvConfig = {
  targetOs: 'windows_11_x64',
  ghidraPath: '',
  javaHome: '',
  hopperPath: '',
  ghidraHeadlessMaxMem: '2G',
  reaStartupTimeoutMs: '330000',
  reaDecompileTimeoutSec: '60',
  reaAnalysisProvider: 'auto',
  savedAt: null,
  wizardCompleted: false,
};

const ENV_STORAGE_KEY = 'rea_workbench_env_config_v1';

const envListeners = new Set<() => void>();
let envCachedRaw: string | null | undefined = undefined;
let envCachedValue: WorkbenchEnvConfig = DEFAULT_WORKBENCH_ENV_CONFIG;

function normalizeStoredConfig(rawObj: unknown): WorkbenchEnvConfig {
  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) {
    return DEFAULT_WORKBENCH_ENV_CONFIG;
  }
  const rec = rawObj as Record<string, unknown>;
  const { normalized } = autoCorrectEnvConfig({
    targetOs: typeof rec.targetOs === 'string' ? rec.targetOs : undefined,
    ghidraPath: typeof rec.ghidraPath === 'string' ? rec.ghidraPath : undefined,
    javaHome: typeof rec.javaHome === 'string' ? rec.javaHome : undefined,
    hopperPath: typeof rec.hopperPath === 'string' ? rec.hopperPath : undefined,
    ghidraHeadlessMaxMem:
      typeof rec.ghidraHeadlessMaxMem === 'string' ? rec.ghidraHeadlessMaxMem : undefined,
    reaStartupTimeoutMs:
      typeof rec.reaStartupTimeoutMs === 'string' ? rec.reaStartupTimeoutMs : undefined,
    reaDecompileTimeoutSec:
      typeof rec.reaDecompileTimeoutSec === 'string' ? rec.reaDecompileTimeoutSec : undefined,
    reaAnalysisProvider:
      typeof rec.reaAnalysisProvider === 'string' ? rec.reaAnalysisProvider : undefined,
  });

  return {
    ...normalized,
    savedAt: typeof rec.savedAt === 'string' ? rec.savedAt : null,
    wizardCompleted: Boolean(rec.wizardCompleted),
  };
}

function readEnvConfigSnapshot(): WorkbenchEnvConfig {
  if (typeof window === 'undefined') return DEFAULT_WORKBENCH_ENV_CONFIG;
  try {
    const raw = window.localStorage.getItem(ENV_STORAGE_KEY);
    if (raw === envCachedRaw) return envCachedValue;
    envCachedRaw = raw;
    if (!raw) {
      envCachedValue = DEFAULT_WORKBENCH_ENV_CONFIG;
      return envCachedValue;
    }
    envCachedValue = normalizeStoredConfig(JSON.parse(raw));
  } catch {
    envCachedRaw = null;
    envCachedValue = DEFAULT_WORKBENCH_ENV_CONFIG;
  }
  return envCachedValue;
}

function subscribeEnvConfig(listener: () => void): () => void {
  envListeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === ENV_STORAGE_KEY) {
      envCachedRaw = undefined;
      listener();
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }
  return () => {
    envListeners.delete(listener);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage);
    }
  };
}

export function saveWorkbenchEnvConfig(
  patch: PersistedEnvConfigInput & { wizardCompleted?: boolean }
): WorkbenchEnvConfig {
  const prev = readEnvConfigSnapshot();
  const merged: PersistedEnvConfigInput = {
    targetOs: patch.targetOs ?? prev.targetOs,
    ghidraPath: patch.ghidraPath ?? prev.ghidraPath,
    javaHome: patch.javaHome ?? prev.javaHome,
    hopperPath: patch.hopperPath ?? prev.hopperPath,
    ghidraHeadlessMaxMem: patch.ghidraHeadlessMaxMem ?? prev.ghidraHeadlessMaxMem,
    reaStartupTimeoutMs: patch.reaStartupTimeoutMs ?? prev.reaStartupTimeoutMs,
    reaDecompileTimeoutSec: patch.reaDecompileTimeoutSec ?? prev.reaDecompileTimeoutSec,
    reaAnalysisProvider: patch.reaAnalysisProvider ?? prev.reaAnalysisProvider,
  };

  // Never store API keys or secrets in localStorage — strictly allowlisted config only
  const { normalized } = autoCorrectEnvConfig(merged);
  const next: WorkbenchEnvConfig = {
    ...normalized,
    savedAt: new Date().toISOString(),
    wizardCompleted: patch.wizardCompleted ?? prev.wizardCompleted,
  };

  const serialized = JSON.stringify(next);
  envCachedRaw = serialized;
  envCachedValue = next;

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(ENV_STORAGE_KEY, serialized);
    } catch {
      // Ignore storage quota or private-mode failures
    }
  }
  envListeners.forEach((fn) => fn());
  return next;
}

export function resetWorkbenchEnvConfig(): void {
  const serialized = JSON.stringify(DEFAULT_WORKBENCH_ENV_CONFIG);
  envCachedRaw = serialized;
  envCachedValue = DEFAULT_WORKBENCH_ENV_CONFIG;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(ENV_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
  envListeners.forEach((fn) => fn());
}

export function getWorkbenchEnvConfigSnapshot(): WorkbenchEnvConfig {
  return readEnvConfigSnapshot();
}

export function useWorkbenchEnvConfig(): WorkbenchEnvConfig {
  return useSyncExternalStore(
    subscribeEnvConfig,
    readEnvConfigSnapshot,
    () => DEFAULT_WORKBENCH_ENV_CONFIG
  );
}
