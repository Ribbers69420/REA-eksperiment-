'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';

export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export const WORKBENCH_THEME_STORAGE_KEY = 'rea_workbench_theme_v1';

export function parseStoredThemeMode(raw: string | null | undefined): ThemeMode {
  if (raw === 'light' || raw === 'dark' || raw === 'system') {
    return raw;
  }
  return 'system';
}

export function resolveThemeMode(mode: ThemeMode, systemPrefersDark: boolean): ResolvedTheme {
  if (mode === 'dark') return 'dark';
  if (mode === 'light') return 'light';
  return systemPrefersDark ? 'dark' : 'light';
}

export function toggleResolvedTheme(current: ResolvedTheme): ResolvedTheme {
  return current === 'dark' ? 'light' : 'dark';
}

const listeners = new Set<() => void>();

function emitThemeChange(): void {
  listeners.forEach((listener) => listener());
}

function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function getStoredThemeMode(): ThemeMode {
  if (typeof window === 'undefined') return 'system';
  try {
    return parseStoredThemeMode(window.localStorage.getItem(WORKBENCH_THEME_STORAGE_KEY));
  } catch {
    return 'system';
  }
}

export function applyThemeToDocument(resolved: ResolvedTheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('dark', resolved === 'dark');
  root.style.colorScheme = resolved;
  root.dataset.theme = resolved;
}

export function setWorkbenchThemeMode(mode: ThemeMode): ResolvedTheme {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(WORKBENCH_THEME_STORAGE_KEY, mode);
    } catch {
      // Ignore storage quota / private mode errors
    }
  }
  const resolved = resolveThemeMode(mode, getSystemPrefersDark());
  applyThemeToDocument(resolved);
  emitThemeChange();
  return resolved;
}

function subscribeTheme(callback: () => void): () => void {
  listeners.add(callback);
  if (typeof window === 'undefined') {
    return () => {
      listeners.delete(callback);
    };
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key === WORKBENCH_THEME_STORAGE_KEY) {
      const next = resolveThemeMode(getStoredThemeMode(), getSystemPrefersDark());
      applyThemeToDocument(next);
      callback();
    }
  };

  const mediaQuery =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;

  const onMediaChange = () => {
    if (getStoredThemeMode() === 'system') {
      const next = resolveThemeMode('system', getSystemPrefersDark());
      applyThemeToDocument(next);
      callback();
    }
  };

  window.addEventListener('storage', onStorage);
  mediaQuery?.addEventListener?.('change', onMediaChange);

  return () => {
    listeners.delete(callback);
    window.removeEventListener('storage', onStorage);
    mediaQuery?.removeEventListener?.('change', onMediaChange);
  };
}

function getClientThemeSnapshot(): ResolvedTheme {
  return resolveThemeMode(getStoredThemeMode(), getSystemPrefersDark());
}

function getServerThemeSnapshot(): ResolvedTheme {
  return 'light';
}

export function useWorkbenchTheme() {
  const resolvedTheme = useSyncExternalStore(
    subscribeTheme,
    getClientThemeSnapshot,
    getServerThemeSnapshot
  );

  useEffect(() => {
    applyThemeToDocument(resolvedTheme);
  }, [resolvedTheme]);

  const setTheme = useCallback((mode: ThemeMode) => {
    setWorkbenchThemeMode(mode);
  }, []);

  const toggleTheme = useCallback(() => {
    const next = toggleResolvedTheme(getClientThemeSnapshot());
    setWorkbenchThemeMode(next);
    return next;
  }, []);

  return {
    resolvedTheme,
    isDark: resolvedTheme === 'dark',
    setTheme,
    toggleTheme,
  };
}
