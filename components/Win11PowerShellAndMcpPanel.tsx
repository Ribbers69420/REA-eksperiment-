'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  FolderGit2,
  FolderLock,
  Layers,
  RotateCcw,
  Save,
  Server,
  ShieldCheck,
  Terminal,
  XCircle,
} from 'lucide-react';
import {
  CLIENT_MIN_RELEASE_GROUPS,
  ScopeWorkflowMode,
  generateDirectMcpConfigs,
  generateWin11PowerShell,
  validateWin11Builder,
} from '@/lib/win11-workbench';
import {
  resetWin11BuilderState,
  updateWin11BuilderState,
  useWin11BuilderState,
} from '@/lib/win11-local-store';
import {
  saveWorkbenchEnvConfig,
  useWorkbenchEnvConfig,
} from '@/lib/workbench-env-store';
import { saveSystemConfigToFirestore } from '@/lib/firebase';
import { useFirebase } from './FirebaseProvider';
import { CodeArtifactBox } from './CodeArtifactBox';

const WORKFLOW_MODES: {
  id: ScopeWorkflowMode;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'standard',
    title: 'Standard Session',
    subtitle: 'Set env, run scoped doctor + dry-run setup',
    icon: Terminal,
  },
  {
    id: 'claude_profile',
    title: 'Isolated Claude Profile',
    subtitle: 'CLAUDE_CONFIG_DIR with try/finally restore',
    icon: FolderLock,
  },
  {
    id: 'project_local',
    title: 'Project-Local Scope',
    subtitle: 'claude mcp add --scope local inside 1 repo',
    icon: Layers,
  },
  {
    id: 'source_checkout',
    title: 'Offline Source Checkout',
    subtitle: 'npm ci + build:cached + --skill-client',
    icon: FolderGit2,
  },
];

const CLIENT_OPTIONS = [
  'claude_code',
  'claude_desktop',
  'codex',
  'cursor',
  'lm_studio',
  'vscode',
  'windsurf',
  'cline',
  'cline_vscode',
  'gemini_cli',
  'zed',
  'goose',
  'kiro',
  'mcporter',
  'opencode',
  'droid',
  'dsh',
  'freebuff',
  'kilo',
  'fx',
  'junie',
  'amp',
  'antigravity',
  'copilot_cli',
  'qwen_code',
];

const HEAP_OPTIONS = ['512M', '1G', '2G', '4G', '8G', 'CUSTOM'];

export function Win11PowerShellAndMcpPanel({
  activeMode,
  onSavedToast,
}: {
  activeMode: 'powershell' | 'mcp';
  onSavedToast: (msg: string) => void;
}) {
  const state = useWin11BuilderState();
  const workbenchEnv = useWorkbenchEnvConfig();
  const { user, signInWithGoogle } = useFirebase();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    };
  }, []);

  const validation = useMemo(() => validateWin11Builder(state), [state]);
  const psOutput = useMemo(() => generateWin11PowerShell(state), [state]);
  const mcpConfigs = useMemo(() => generateDirectMcpConfigs(state), [state]);

  const handleSyncWorkbenchEnv = () => {
    const nextGhidra = workbenchEnv.ghidraPath || state.ghidraDir;
    const nextJava = workbenchEnv.javaHome || state.javaHome;
    const nextMem = workbenchEnv.ghidraHeadlessMaxMem || '2G';
    const nextStartup = workbenchEnv.reaStartupTimeoutMs || state.startupTimeout;
    const nextDecompile = workbenchEnv.reaDecompileTimeoutSec || state.decompileTimeout;

    updateWin11BuilderState({
      ghidraDir: nextGhidra,
      javaHome: nextJava,
      maxMem: HEAP_OPTIONS.includes(nextMem) ? nextMem : 'CUSTOM',
      customMem: HEAP_OPTIONS.includes(nextMem) ? state.customMem : nextMem,
      startupTimeout: nextStartup,
      decompileTimeout: nextDecompile,
    });
    saveWorkbenchEnvConfig({
      targetOs: 'windows_11_x64',
      ghidraPath: nextGhidra,
      javaHome: nextJava,
      ghidraHeadlessMaxMem: nextMem,
      reaStartupTimeoutMs: nextStartup,
      reaDecompileTimeoutSec: nextDecompile,
    });
    onSavedToast('Synced PowerShell & Direct Stdio MCP fields with Active Workbench Env.');
  };

  const handleReset = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
      resetTimerRef.current = setTimeout(() => {
        setConfirmReset(false);
        resetTimerRef.current = null;
      }, 4000);
      return;
    }
    if (resetTimerRef.current) {
      clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    resetWin11BuilderState();
    setConfirmReset(false);
    onSavedToast('Reset PowerShell & MCP builder fields to defaults.');
  };

  const handleSaveToCloud = async () => {
    setSaveError(null);
    if (!user) {
      await signInWithGoogle();
      return;
    }
    setSaving(true);
    try {
      const envLines = [
        state.ghidraDir ? `GHIDRA_INSTALL_DIR=${state.ghidraDir}` : '',
        state.javaHome ? `JAVA_HOME=${state.javaHome}` : '',
        `GHIDRA_HEADLESS_MAXMEM=${state.maxMem === 'CUSTOM' ? state.customMem : state.maxMem}`,
        state.startupTimeout ? `REA_GHIDRA_STARTUP_TIMEOUT_MS=${state.startupTimeout}` : '',
        state.decompileTimeout
          ? `REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS=${state.decompileTimeout}`
          : '',
        state.mcpMaxBytes ? `REA_MCP_MAX_RESPONSE_BYTES=${state.mcpMaxBytes}` : '',
      ].filter(Boolean);

      await saveSystemConfigToFirestore(user.uid, {
        title:
          activeMode === 'powershell'
            ? `Win11 PowerShell (${state.scopeMode} · ${state.clientTarget})`
            : `Win11 Direct Stdio MCP Config (${state.clientTarget})`,
        kind: 'win11_offline',
        targetOs: 'windows_11_x64',
        summary:
          activeMode === 'powershell'
            ? `Generated ${psOutput.filename} for ${state.clientTarget} with direct node.exe + scripts\\rea.mjs paths.`
            : `Direct stdio MCP JSON + llama.cpp config synced with Ghidra/JDK and runtime overrides.`,
        clients: [state.clientTarget],
        envLines,
        scriptContent:
          activeMode === 'powershell' ? psOutput.script : mcpConfigs.mcpConfigJson,
      });
      onSavedToast('Saved Windows 11 configuration to your cloud workspace.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save configuration.');
    } finally {
      setSaving(false);
    }
  };

  const fieldRing = (fieldKey: string) =>
    validation.invalidFields[fieldKey]
      ? 'border-red-500 ring-1 ring-red-500 focus:ring-red-600'
      : 'border-slate-300 dark:border-slate-700 focus:ring-blue-600';

  return (
    <div className="space-y-5">
      {/* Shared Top Bar: Sync status + Actions */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>
            PowerShell Session Generator and Direct Stdio MCP / <span className="font-mono">llama.cpp</span> JSON stay live-synced and persisted locally.
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSyncWorkbenchEnv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 rounded-md transition-colors whitespace-nowrap"
          >
            <Cpu className="w-3.5 h-3.5" />
            Sync Active Workbench Env
          </button>
          <button
            type="button"
            onClick={handleReset}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
              confirmReset
                ? 'bg-red-600 text-white border-red-700 hover:bg-red-700'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {confirmReset ? 'Confirm Reset Defaults' : 'Reset Defaults'}
          </button>
          <button
            type="button"
            onClick={handleSaveToCloud}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : user ? 'Save to Workspace' : 'Sign in to Save'}
          </button>
        </div>
      </div>

      {saveError && (
        <div className="p-3.5 text-xs text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 rounded-md">
          {saveError}
        </div>
      )}

      {/* Real-time Validation Banners */}
      {validation.errors.length > 0 && (
        <div
          role="alert"
          className="p-4 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 rounded-lg space-y-1.5"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-red-900 dark:text-red-200">
            <XCircle className="w-4 h-4 text-red-700 dark:text-red-400 shrink-0" />
            <span>Validation Errors ({validation.errors.length}) — Startup Will Reject These Values</span>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs text-red-800 dark:text-red-300">
            {validation.errors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {validation.warnings.length > 0 && (
        <div className="p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-lg space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
            <span>Operator Warnings ({validation.warnings.length})</span>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs text-amber-900/90 dark:text-amber-200">
            {validation.warnings.map((warn, i) => (
              <li key={i}>{warn}</li>
            ))}
          </ul>
        </div>
      )}

      {activeMode === 'powershell' ? (
        <div className="space-y-5">
          {/* 4 Workflow Mode Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {WORKFLOW_MODES.map((m) => {
              const Icon = m.icon;
              const selected = state.scopeMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => updateWin11BuilderState({ scopeMode: m.id })}
                  className={`text-left p-3.5 rounded-lg border transition-colors ${
                    selected
                      ? 'bg-blue-50/70 dark:bg-blue-950/50 border-blue-600 ring-1 ring-blue-600'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        selected ? 'text-blue-700 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    />
                    <span>{m.title}</span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">{m.subtitle}</p>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Left Controls */}
            <section className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800/80">
                <Cpu className="w-4 h-4 text-slate-600 dark:text-slate-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Direct Paths, Ghidra P0 &amp; Scope Settings
                </h2>
              </div>

              <div className="space-y-3">
                <div>
                  <label htmlFor="ps-node-path" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Absolute node.exe Path
                  </label>
                  <input
                    id="ps-node-path"
                    type="text"
                    value={state.nodePath}
                    onChange={(e) => updateWin11BuilderState({ nodePath: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="ps-rea-script" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Direct scripts\rea.mjs Path (Zero npx)
                  </label>
                  <input
                    id="ps-rea-script"
                    type="text"
                    value={state.reaScript}
                    onChange={(e) => updateWin11BuilderState({ reaScript: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="ps-ghidra-dir" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    GHIDRA_INSTALL_DIR (12.2+)
                  </label>
                  <input
                    id="ps-ghidra-dir"
                    type="text"
                    value={state.ghidraDir}
                    onChange={(e) => updateWin11BuilderState({ ghidraDir: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="ps-java-home" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    JAVA_HOME (64-bit Full JDK 25+)
                  </label>
                  <input
                    id="ps-java-home"
                    type="text"
                    value={state.javaHome}
                    onChange={(e) => updateWin11BuilderState({ javaHome: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              {/* Scope-specific path input */}
              {state.scopeMode === 'claude_profile' && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80">
                  <label
                    htmlFor="ps-claude-profile"
                    className="block text-xs font-medium text-blue-800 dark:text-blue-300 mb-1"
                  >
                    Isolated CLAUDE_CONFIG_DIR (relative to $HOME or absolute)
                  </label>
                  <input
                    id="ps-claude-profile"
                    type="text"
                    value={state.claudeProfileDir}
                    onChange={(e) => updateWin11BuilderState({ claudeProfileDir: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs font-mono bg-blue-50/40 dark:bg-blue-950/40 border border-blue-300 dark:border-blue-800 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              )}

              {state.scopeMode === 'project_local' && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80">
                  <label
                    htmlFor="ps-project-dir"
                    className="block text-xs font-medium text-blue-800 dark:text-blue-300 mb-1"
                  >
                    Target Project Directory (--scope local)
                  </label>
                  <input
                    id="ps-project-dir"
                    type="text"
                    value={state.projectDir}
                    onChange={(e) => updateWin11BuilderState({ projectDir: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs font-mono bg-blue-50/40 dark:bg-blue-950/40 border border-blue-300 dark:border-blue-800 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              )}

              {state.scopeMode === 'source_checkout' && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80">
                  <label
                    htmlFor="ps-checkout-dir"
                    className="block text-xs font-medium text-blue-800 dark:text-blue-300 mb-1"
                  >
                    Local REA Source Checkout Directory
                  </label>
                  <input
                    id="ps-checkout-dir"
                    type="text"
                    value={state.checkoutDir}
                    onChange={(e) => updateWin11BuilderState({ checkoutDir: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs font-mono bg-blue-50/40 dark:bg-blue-950/40 border border-blue-300 dark:border-blue-800 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              )}

              {/* Heap + Client */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800/80">
                <div>
                  <label htmlFor="ps-maxmem" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    GHIDRA_HEADLESS_MAXMEM
                  </label>
                  <select
                    id="ps-maxmem"
                    value={state.maxMem}
                    onChange={(e) => updateWin11BuilderState({ maxMem: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {HEAP_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt === 'CUSTOM' ? 'Custom heap...' : opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="ps-client-target" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Target --client
                  </label>
                  <select
                    id="ps-client-target"
                    value={state.clientTarget}
                    onChange={(e) => updateWin11BuilderState({ clientTarget: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {CLIENT_OPTIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {state.maxMem === 'CUSTOM' && (
                <div>
                  <label htmlFor="ps-custom-mem" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Custom JVM Heap (e.g. 1536M or 6G)
                  </label>
                  <input
                    id="ps-custom-mem"
                    type="text"
                    value={state.customMem}
                    onChange={(e) => updateWin11BuilderState({ customMem: e.target.value })}
                    placeholder="6G"
                    className={`w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border rounded-md focus:outline-none focus:ring-2 ${fieldRing('customMem')}`}
                  />
                </div>
              )}

              {/* Timeouts */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ps-startup-timeout" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Startup Timeout (ms)
                  </label>
                  <input
                    id="ps-startup-timeout"
                    type="text"
                    value={state.startupTimeout}
                    onChange={(e) => updateWin11BuilderState({ startupTimeout: e.target.value })}
                    placeholder="330000"
                    className={`w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-900 border rounded-md focus:outline-none focus:ring-2 ${fieldRing('startupTimeout')}`}
                  />
                </div>
                <div>
                  <label htmlFor="ps-decompile-timeout" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Decompile Timeout (sec, max 2147483)
                  </label>
                  <input
                    id="ps-decompile-timeout"
                    type="text"
                    value={state.decompileTimeout}
                    onChange={(e) => updateWin11BuilderState({ decompileTimeout: e.target.value })}
                    placeholder="Optional (e.g. 90)"
                    className={`w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-900 border rounded-md focus:outline-none focus:ring-2 ${fieldRing('decompileTimeout')}`}
                  />
                </div>
              </div>

              {/* Analyzers + Language / Compiler Spec */}
              <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800/80">
                <div>
                  <label htmlFor="ps-disabled-analyzers" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    REA_GHIDRA_DISABLED_ANALYZERS (comma-separated, max 32)
                  </label>
                  <input
                    id="ps-disabled-analyzers"
                    type="text"
                    value={state.disabledAnalyzers}
                    onChange={(e) => updateWin11BuilderState({ disabledAnalyzers: e.target.value })}
                    placeholder="e.g. PDB Universal, Decompiler Switch Analysis"
                    className={`w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border rounded-md focus:outline-none focus:ring-2 ${fieldRing('disabledAnalyzers')}`}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="ps-lang-id" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      REA_GHIDRA_LANGUAGE_ID
                    </label>
                    <input
                      id="ps-lang-id"
                      type="text"
                      value={state.langId}
                      onChange={(e) => updateWin11BuilderState({ langId: e.target.value })}
                      placeholder="e.g. x86:LE:64:default"
                      className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="ps-cspec-id" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      REA_GHIDRA_COMPILER_SPEC_ID
                    </label>
                    <input
                      id="ps-cspec-id"
                      type="text"
                      value={state.cspecId}
                      onChange={(e) => updateWin11BuilderState({ cspecId: e.target.value })}
                      placeholder="Requires Language ID"
                      className={`w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border rounded-md focus:outline-none focus:ring-2 ${fieldRing('cspecId')}`}
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Right Output + JVM Isolation Box */}
            <section className="xl:col-span-7 space-y-4">
              <CodeArtifactBox
                filename={psOutput.filename}
                languageLabel="PowerShell 5.1+"
                code={psOutput.script}
                maxHeightClass="max-h-[540px]"
              />

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <span>Automatic Headless JVM Isolation (Built into REA)</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  When REA launches headless Ghidra, it automatically strips inherited <span className="font-mono">_JAVA_OPTIONS</span>, <span className="font-mono">JAVA_TOOL_OPTIONS</span>, <span className="font-mono">JDK_JAVA_OPTIONS</span>, and <span className="font-mono">GHIDRA_JAVA_OPTIONS</span> to block ambient JVM injection, and applies <span className="font-mono">-XX:-UsePerfData</span>, <span className="font-mono">-XX:ParallelGCThreads=2</span>, and <span className="font-mono">-XX:CICompilerCount=2</span> for deterministic low-overhead analysis.
                </p>
              </div>
            </section>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Left Runtime Override Controls */}
            <section className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800/80">
                <Server className="w-4 h-4 text-slate-600 dark:text-slate-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Direct Stdio MCP &amp; Runtime Overrides
                </h2>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-md">
                <input
                  type="checkbox"
                  checked={state.includeGhidraEnv}
                  onChange={(e) =>
                    updateWin11BuilderState({ includeGhidraEnv: e.target.checked })
                  }
                  className="mt-0.5 shrink-0 rounded border-slate-300 dark:border-slate-700 text-blue-700 dark:text-blue-400 focus:ring-blue-600"
                />
                <span>
                  <span className="font-medium text-slate-900 dark:text-slate-100 block">
                    Include Ghidra &amp; JDK env block in MCP config
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    Embeds GHIDRA_INSTALL_DIR, JAVA_HOME, heap, timeouts, and analyzer overrides directly into the stdio server process.
                  </span>
                </span>
              </label>

              <div className="space-y-3 pt-1">
                <div>
                  <label htmlFor="mcp-provider" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    REA_ANALYSIS_PROVIDER
                  </label>
                  <select
                    id="mcp-provider"
                    value={state.mcpProvider}
                    onChange={(e) =>
                      updateWin11BuilderState({
                        mcpProvider: e.target.value as '' | 'ghidra',
                      })
                    }
                    className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="">Default (Auto-detect)</option>
                    <option value="ghidra">ghidra (Pin Ghidra P0 explicitly)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="mcp-schema-profile" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    REA_MCP_OUTPUT_SCHEMA_PROFILE
                  </label>
                  <input
                    id="mcp-schema-profile"
                    type="text"
                    value={state.mcpSchemaProfile}
                    onChange={(e) =>
                      updateWin11BuilderState({ mcpSchemaProfile: e.target.value })
                    }
                    placeholder="Optional (e.g. compact)"
                    className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="mcp-max-bytes" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    REA_MCP_MAX_RESPONSE_BYTES (&gt;= 1024)
                  </label>
                  <input
                    id="mcp-max-bytes"
                    type="text"
                    value={state.mcpMaxBytes}
                    onChange={(e) => updateWin11BuilderState({ mcpMaxBytes: e.target.value })}
                    placeholder="e.g. 65536 (useful for smaller local LLM contexts)"
                    className={`w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-900 border rounded-md focus:outline-none focus:ring-2 ${fieldRing('mcpMaxBytes')}`}
                  />
                </div>

                <div>
                  <label htmlFor="mcp-tool-families" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    REA_MCP_TOOL_FAMILIES
                  </label>
                  <input
                    id="mcp-tool-families"
                    type="text"
                    value={state.mcpToolFamilies}
                    onChange={(e) =>
                      updateWin11BuilderState({ mcpToolFamilies: e.target.value })
                    }
                    placeholder="Optional comma-separated filter"
                    className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-md text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Paths are synced directly from your PowerShell Builder (<span className="font-mono text-slate-800 dark:text-slate-200">{state.nodePath}</span> &amp; <span className="font-mono text-slate-800 dark:text-slate-200">{state.reaScript}</span>).
              </div>
            </section>

            {/* Right MCP Config Outputs */}
            <section className="xl:col-span-7 space-y-4">
              <CodeArtifactBox
                filename="rea-mcp-config.json"
                languageLabel="Direct Stdio MCP JSON"
                code={mcpConfigs.mcpConfigJson}
                maxHeightClass="max-h-[340px]"
              />
              <CodeArtifactBox
                filename="llama-server-mcp-stdio.json"
                languageLabel="llama.cpp Stdio JSON"
                code={mcpConfigs.llamaSnippetJson}
                maxHeightClass="max-h-[300px]"
              />
            </section>
          </div>

          {/* Client Minimum Release Requirements Table */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Agent Client Minimum Release Requirements
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Ensure your offline <span className="font-mono">rea-agents</span> package version satisfies the minimum release threshold for your target AI client.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-400">
                    <th className="py-3 px-4 w-36">Min Release</th>
                    <th className="py-3 px-4">Supported Client IDs (--client)</th>
                    <th className="py-3 px-4 w-80">Setup &amp; Isolation Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {CLIENT_MIN_RELEASE_GROUPS.map((group) => (
                    <tr key={group.versionBadge} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/60">
                      <td className="py-3 px-4 align-top">
                        <span
                          className={`inline-block font-mono font-semibold px-2 py-0.5 rounded border whitespace-nowrap ${
                            group.tone === 'emerald'
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70'
                              : group.tone === 'cyan'
                              ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800/80'
                              : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70'
                          }`}
                        >
                          {group.versionBadge}
                        </span>
                      </td>
                      <td className="py-3 px-4 align-top">
                        <div className="flex flex-wrap gap-1.5">
                          {group.clientIds.map((id) => (
                            <span
                              key={id}
                              className="px-1.5 py-0.5 font-mono text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded"
                            >
                              {id}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-400 leading-relaxed align-top">
                        {group.notes}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
