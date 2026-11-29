'use client';

import { useSyncExternalStore } from 'react';
import {
  autoCorrectEnvConfig,
  type NormalizedEnvConfig,
  type PersistedEnvConfigInput,
} from './self-heal-engine';

const STORAGE_KEY = 'rea_workbench_env_config_v1';

export interface WorkbenchEnvConfig extends NormalizedEnvConfig {
  savedAt: string | null;
  wizardCompleted: boolean;
}

export interface WorkbenchEnvExportBundle {
  resolvedVars: Record<string, string>;
  dotenv: string;
  powershell: string;
  posix: string;
  mcpJson: string;
}

const DEFAULT_ENV_CONFIG: WorkbenchEnvConfig = {
  targetOs: 'windows_11_x64',
  ghidraPath: '',
  javaHome: '',
  hopperPath: '',
  ghidraHeadlessMaxMem: '2G',
  reaStartupTimeoutMs: '330000',
  reaDecompileTimeoutSec: '60',
  reaAnalysisProvider: 'auto',
  reaLogLevel: 'info',
  savedAt: null,
  wizardCompleted: false,
};

let cachedRaw: string | null = null;
let cachedSnapshot: WorkbenchEnvConfig = DEFAULT_ENV_CONFIG;
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

export function getWorkbenchEnvConfigSnapshot(): WorkbenchEnvConfig {
  if (typeof window === 'undefined') {
    return DEFAULT_ENV_CONFIG;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) {
      return cachedSnapshot;
    }
    cachedRaw = raw;
    if (!raw) {
      cachedSnapshot = DEFAULT_ENV_CONFIG;
      return cachedSnapshot;
    }
    const parsed = JSON.parse(raw) as Partial<WorkbenchEnvConfig>;
    const { normalized } = autoCorrectEnvConfig(parsed);
    cachedSnapshot = {
      ...normalized,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : null,
      wizardCompleted: Boolean(parsed.wizardCompleted),
    };
    return cachedSnapshot;
  } catch {
    cachedSnapshot = DEFAULT_ENV_CONFIG;
    return cachedSnapshot;
  }
}

/**
 * Reads the raw persisted config object from localStorage without silent normalization,
 * returning null when no client-side config exists yet so server-persisted values can hydrate.
 */
export function getRawWorkbenchEnvConfigInput(): PersistedEnvConfigInput | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return parsed as PersistedEnvConfigInput;
  } catch {
    return { ghidraHeadlessMaxMem: '__corrupt_storage__' };
  }
}

export function getServerWorkbenchEnvConfigSnapshot(): WorkbenchEnvConfig {
  return DEFAULT_ENV_CONFIG;
}

export function subscribeWorkbenchEnvConfig(callback: () => void): () => void {
  listeners.add(callback);
  if (typeof window !== 'undefined') {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) callback();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      listeners.delete(callback);
      window.removeEventListener('storage', onStorage);
    };
  }
  return () => {
    listeners.delete(callback);
  };
}

export function useWorkbenchEnvConfig(): WorkbenchEnvConfig {
  return useSyncExternalStore(
    subscribeWorkbenchEnvConfig,
    getWorkbenchEnvConfigSnapshot,
    getServerWorkbenchEnvConfigSnapshot
  );
}

export function saveWorkbenchEnvConfig(
  input: PersistedEnvConfigInput & { wizardCompleted?: boolean }
): WorkbenchEnvConfig {
  const current = getWorkbenchEnvConfigSnapshot();
  const { normalized } = autoCorrectEnvConfig({
    targetOs: input.targetOs ?? current.targetOs,
    ghidraPath: input.ghidraPath ?? current.ghidraPath,
    javaHome: input.javaHome ?? current.javaHome,
    hopperPath: input.hopperPath ?? current.hopperPath,
    ghidraHeadlessMaxMem: input.ghidraHeadlessMaxMem ?? current.ghidraHeadlessMaxMem,
    reaStartupTimeoutMs: input.reaStartupTimeoutMs ?? current.reaStartupTimeoutMs,
    reaDecompileTimeoutSec: input.reaDecompileTimeoutSec ?? current.reaDecompileTimeoutSec,
    reaAnalysisProvider: input.reaAnalysisProvider ?? current.reaAnalysisProvider,
    reaLogLevel: input.reaLogLevel ?? current.reaLogLevel,
  });

  const next: WorkbenchEnvConfig = {
    ...normalized,
    savedAt: new Date().toISOString(),
    wizardCompleted: input.wizardCompleted ?? current.wizardCompleted,
  };

  if (typeof window !== 'undefined') {
    try {
      const serialized = JSON.stringify(next);
      window.localStorage.setItem(STORAGE_KEY, serialized);
      cachedRaw = serialized;
      cachedSnapshot = next;
      notifyListeners();
    } catch {
      // Ignore storage quota failure
    }
  }
  return next;
}

export function resetWorkbenchEnvConfig(): WorkbenchEnvConfig {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      cachedRaw = null;
      cachedSnapshot = DEFAULT_ENV_CONFIG;
      notifyListeners();
    } catch {
      // Ignore
    }
  }
  return DEFAULT_ENV_CONFIG;
}

/**
 * Generates ready-to-use `.env`, PowerShell (`rea-env.ps1`), POSIX shell (`rea-env.sh`),
 * and MCP `env` JSON exports from the active workbench configuration + detected host fallbacks.
 * Never exports secret keys like GEMINI_API_KEY from the browser.
 */
export function formatWorkbenchEnvExports(
  config: Partial<NormalizedEnvConfig>,
  detectedFallbacks?: {
    ghidraPath?: string;
    javaHome?: string;
    hopperPath?: string;
  }
): WorkbenchEnvExportBundle {
  const { normalized } = autoCorrectEnvConfig(config);
  const isWin = normalized.targetOs === 'windows_11_x64';

  const ghidraDir =
    normalized.ghidraPath ||
    detectedFallbacks?.ghidraPath ||
    (isWin ? 'C:\\tools\\ghidra_12.2_PUBLIC' : '/opt/ghidra_12.2_PUBLIC');
  const javaHome =
    normalized.javaHome ||
    detectedFallbacks?.javaHome ||
    (isWin ? 'C:\\Program Files\\Java\\jdk-25' : '/usr/lib/jvm/jdk-25');
  const hopperPath =
    normalized.hopperPath ||
    detectedFallbacks?.hopperPath ||
    (isWin ? '' : '/opt/hopper-v4/bin/Hopper');

  const resolvedVars: Record<string, string> = {
    GHIDRA_INSTALL_DIR: ghidraDir,
    JAVA_HOME: javaHome,
    ...(hopperPath ? { HOPPER_PATH: hopperPath } : {}),
    GHIDRA_HEADLESS_MAXMEM: normalized.ghidraHeadlessMaxMem,
    REA_GHIDRA_STARTUP_TIMEOUT_MS: normalized.reaStartupTimeoutMs,
    REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS: normalized.reaDecompileTimeoutSec,
    REA_ANALYSIS_PROVIDER: normalized.reaAnalysisProvider,
    REA_LOG_LEVEL: normalized.reaLogLevel,
  };

  const escapeDoubleQuoted = (v: string) => v.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const escapePsSingleQuoted = (v: string) => v.replace(/'/g, "''");
  const escapePosixSingleQuoted = (v: string) => v.replace(/'/g, `'\\''`);

  const dotenvLines = [
    '# REA Offline & Cross-Platform Workbench — Generated Environment (.env)',
    '# Note: Server secrets (GEMINI_API_KEY) are managed server-side and omitted here.',
    ...Object.entries(resolvedVars).map(
      ([k, v]) => `${k}="${escapeDoubleQuoted(v)}"`
    ),
  ];

  const powershellLines = [
    '# REA Offline & Cross-Platform Workbench — PowerShell Session Profile (rea-env.ps1)',
    'Remove-Item Env:_JAVA_OPTIONS -ErrorAction SilentlyContinue',
    'Remove-Item Env:JAVA_TOOL_OPTIONS -ErrorAction SilentlyContinue',
    ...Object.entries(resolvedVars).map(
      ([k, v]) => `$env:${k} = '${escapePsSingleQuoted(v)}'`
    ),
    '$env:PATH = "$env:JAVA_HOME\\bin;$env:PATH"',
  ];

  const posixLines = [
    '#!/usr/bin/env bash',
    '# REA Offline & Cross-Platform Workbench — POSIX Environment Profile (rea-env.sh)',
    'unset _JAVA_OPTIONS JAVA_TOOL_OPTIONS',
    ...Object.entries(resolvedVars).map(
      ([k, v]) => `export ${k}='${escapePosixSingleQuoted(v)}'`
    ),
    'export PATH="$JAVA_HOME/bin:$PATH"',
  ];

  const mcpJson = JSON.stringify(
    {
      env: resolvedVars,
    },
    null,
    2
  );

  return {
    resolvedVars,
    dotenv: dotenvLines.join('\n'),
    powershell: powershellLines.join('\n'),
    posix: posixLines.join('\n'),
    mcpJson,
  };
}
