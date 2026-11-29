'use client';

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  HardDrive,
  RefreshCw,
  Save,
  Server,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { OFFLINE_AI_PLATFORMS, OfflineAiPlatformId } from '@/lib/rea-catalog';
import { generateWin11OfflineBundle } from '@/lib/win11-offline';
import {
  saveWorkbenchEnvConfig,
  useWorkbenchEnvConfig,
} from '@/lib/workbench-env-store';
import { saveSystemConfigToFirestore } from '@/lib/firebase';
import { useFirebase } from './FirebaseProvider';
import { CodeArtifactBox } from './CodeArtifactBox';
import { Win11PowerShellAndMcpPanel } from './Win11PowerShellAndMcpPanel';

type ArtifactTab = 'bootstrap' | 'server' | 'mcp_config' | 'verify';
export type Win11SubView = 'winrea_bundle' | 'powershell' | 'mcp';

export function Win11OfflineBuilder({
  subView,
  onSubViewChange,
  onSavedToast,
}: {
  subView?: Win11SubView;
  onSubViewChange?: (next: Win11SubView) => void;
  onSavedToast: (msg: string) => void;
}) {
  const { user, signInWithGoogle } = useFirebase();
  const workbenchEnv = useWorkbenchEnvConfig();
  const [internalSubView, setInternalSubView] = useState<Win11SubView>('winrea_bundle');
  const activeSubView = subView ?? internalSubView;
  const setActiveSubView = (next: Win11SubView) => {
    setInternalSubView(next);
    onSubViewChange?.(next);
  };
  const [systemName, setSystemName] = useState('WinREA');
  const [installRoot, setInstallRoot] = useState('C:\\WinREA');
  const [nodeExePath, setNodeExePath] = useState('C:\\Program Files\\nodejs\\node.exe');
  const [envDraft, setEnvDraft] = useState<{
    ghidraInstallDir?: string;
    javaHome?: string;
    ghidraMaxMem?: string;
    ghidraStartupTimeoutMs?: string;
    ghidraDecompileTimeoutSec?: string;
  }>({});
  const ghidraInstallDir =
    envDraft.ghidraInstallDir ?? (workbenchEnv.ghidraPath || 'C:\\tools\\ghidra_12.2_PUBLIC');
  const javaHome =
    envDraft.javaHome ?? (workbenchEnv.javaHome || 'C:\\Program Files\\Java\\jdk-25');
  const [aiPlatform, setAiPlatform] = useState<OfflineAiPlatformId>('llama_cpp');
  const ghidraMaxMem = envDraft.ghidraMaxMem ?? (workbenchEnv.ghidraHeadlessMaxMem || '2G');
  const ghidraStartupTimeoutMs =
    envDraft.ghidraStartupTimeoutMs ?? (workbenchEnv.reaStartupTimeoutMs || '330000');
  const ghidraDecompileTimeoutSec =
    envDraft.ghidraDecompileTimeoutSec ?? (workbenchEnv.reaDecompileTimeoutSec || '60');
  const [enableStaticJs, setEnableStaticJs] = useState(true);
  const [enableRaw6502, setEnableRaw6502] = useState(true);
  const [enableDosMz, setEnableDosMz] = useState(true);
  const [strictAirgap, setStrictAirgap] = useState(true);
  const [activeTab, setActiveTab] = useState<ArtifactTab>('bootstrap');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleSyncWorkbenchEnv = () => {
    saveWorkbenchEnvConfig({
      targetOs: 'windows_11_x64',
      ghidraPath: ghidraInstallDir,
      javaHome,
      ghidraHeadlessMaxMem: ghidraMaxMem,
      reaStartupTimeoutMs: ghidraStartupTimeoutMs,
      reaDecompileTimeoutSec: ghidraDecompileTimeoutSec,
    });
    setEnvDraft({});
    onSavedToast('Synced WinREA Offline System environment variables with Active Workbench Env.');
  };

  const bundle = useMemo(
    () =>
      generateWin11OfflineBundle({
        systemName,
        installRoot,
        nodeExePath,
        ghidraInstallDir,
        javaHome,
        aiPlatform,
        ghidraMaxMem,
        ghidraStartupTimeoutMs,
        ghidraDecompileTimeoutSec,
        enableStaticJs,
        enableRaw6502,
        enableDosMz,
        strictAirgapFirewallNote: strictAirgap,
        isolatedProfileName: '.claude-winrea',
      }),
    [
      systemName,
      installRoot,
      nodeExePath,
      ghidraInstallDir,
      javaHome,
      aiPlatform,
      ghidraMaxMem,
      ghidraStartupTimeoutMs,
      ghidraDecompileTimeoutSec,
      enableStaticJs,
      enableRaw6502,
      enableDosMz,
      strictAirgap,
    ]
  );

  const selectedPlatformMeta =
    OFFLINE_AI_PLATFORMS.find((p) => p.id === aiPlatform) || OFFLINE_AI_PLATFORMS[0];
  const sysSlug = (systemName.trim() || 'winrea').toLowerCase().replace(/[^a-z0-9_-]+/g, '-');

  const handleSaveProfile = async () => {
    setSaveError(null);
    if (!user) {
      await signInWithGoogle();
      return;
    }
    setSaving(true);
    try {
      await saveSystemConfigToFirestore(user.uid, {
        title: `${systemName.trim() || 'WinREA'} Offline Windows 11 (${selectedPlatformMeta.name})`,
        kind: 'win11_offline',
        targetOs: 'windows_11_x64',
        summary: `Air-gapped Windows 11 x64 system rooted at ${installRoot} for ${selectedPlatformMeta.name}.`,
        clients: [aiPlatform],
        envLines: [
          `WINREA_ROOT=${installRoot}`,
          `GHIDRA_INSTALL_DIR=${ghidraInstallDir}`,
          `JAVA_HOME=${javaHome}`,
          `GHIDRA_HEADLESS_MAXMEM=${ghidraMaxMem}`,
          `REA_GHIDRA_STARTUP_TIMEOUT_MS=${ghidraStartupTimeoutMs}`,
          `REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS=${ghidraDecompileTimeoutSec}`,
        ],
        scriptContent: bundle.bootstrapPs1,
      });
      onSavedToast('Saved Windows 11 offline system profile to your workspace.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1.5 max-w-3xl">
          <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
            Standalone Windows 11 x64 Architecture · PowerShell Scope Sessions · Direct Stdio MCP
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
            WinREA Offline System Builder
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Build your own self-contained, air-gapped Windows 11 reverse-engineering system modeled on REA’s Windows P0 security boundaries—or generate validated PowerShell session/scope scripts and synced Direct Stdio MCP / <span className="font-mono">llama.cpp</span> JSON configs with zero cloud or <span className="font-mono">npx</span> lookups.
          </p>
        </div>
        {activeSubView === 'winrea_bundle' && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSyncWorkbenchEnv}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 rounded-md transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Sync Active Workbench Env
            </button>
            <button
              type="button"
              onClick={handleSaveProfile}
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : user ? 'Save System Profile' : 'Sign in to Save Profile'}
            </button>
          </div>
        )}
      </div>

      {/* 3-Tab Sub-View Switcher */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg w-fit max-w-full">
        <button
          type="button"
          onClick={() => setActiveSubView('winrea_bundle')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            activeSubView === 'winrea_bundle'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <HardDrive className="w-3.5 h-3.5" />
          Standalone WinREA System
        </button>
        <button
          type="button"
          onClick={() => setActiveSubView('powershell')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            activeSubView === 'powershell'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <Terminal className="w-3.5 h-3.5" />
          PowerShell &amp; Scope Generator
        </button>
        <button
          type="button"
          onClick={() => setActiveSubView('mcp')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            activeSubView === 'mcp'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <Server className="w-3.5 h-3.5" />
          Direct Stdio MCP &amp; llama.cpp
        </button>
      </div>

      {activeSubView !== 'winrea_bundle' ? (
        <Win11PowerShellAndMcpPanel
          activeMode={activeSubView}
          onSavedToast={onSavedToast}
        />
      ) : (
        <>
      {saveError && (
        <div className="p-3.5 text-sm text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 rounded-md">
          {saveError}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Controls */}
        <section className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800/80">
            <HardDrive className="w-4 h-4 text-slate-600 dark:text-slate-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">System Paths & Local AI Host</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="winrea-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Standalone System Name
              </label>
              <input
                id="winrea-name"
                type="text"
                value={systemName}
                onChange={(e) => setSystemName(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="winrea-root" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Fixed NTFS/ReFS Root
              </label>
              <input
                id="winrea-root"
                type="text"
                value={installRoot}
                onChange={(e) => setInstallRoot(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label htmlFor="winrea-ai-platform" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Offline AI Platform Target
            </label>
            <select
              id="winrea-ai-platform"
              value={aiPlatform}
              onChange={(e) => setAiPlatform(e.target.value as OfflineAiPlatformId)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {OFFLINE_AI_PLATFORMS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {p.transport}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              {selectedPlatformMeta.description} Config path:{' '}
              <span className="font-mono text-slate-700 dark:text-slate-300">{selectedPlatformMeta.configPathHint}</span>
            </p>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800/80">
            <div>
              <label htmlFor="winrea-node" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Absolute Node.js Runtime (22.23.4+, 24.22.1+, or 26.12.1+)
              </label>
              <input
                id="winrea-node"
                type="text"
                value={nodeExePath}
                onChange={(e) => setNodeExePath(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="winrea-ghidra" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Local Ghidra 12.2+ Directory
              </label>
              <input
                id="winrea-ghidra"
                type="text"
                value={ghidraInstallDir}
                onChange={(e) =>
                  setEnvDraft((prev) => ({ ...prev, ghidraInstallDir: e.target.value }))
                }
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="winrea-java" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                64-bit Full JDK 25+ Directory (JAVA_HOME)
              </label>
              <input
                id="winrea-java"
                type="text"
                value={javaHome}
                onChange={(e) =>
                  setEnvDraft((prev) => ({ ...prev, javaHome: e.target.value }))
                }
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800/80">
            <div>
              <label htmlFor="winrea-mem" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                JVM Heap
              </label>
              <input
                id="winrea-mem"
                type="text"
                value={ghidraMaxMem}
                onChange={(e) =>
                  setEnvDraft((prev) => ({ ...prev, ghidraMaxMem: e.target.value }))
                }
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="winrea-startup" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Startup (ms)
              </label>
              <input
                id="winrea-startup"
                type="text"
                value={ghidraStartupTimeoutMs}
                onChange={(e) =>
                  setEnvDraft((prev) => ({ ...prev, ghidraStartupTimeoutMs: e.target.value }))
                }
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="winrea-decompile" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Decompile (s)
              </label>
              <input
                id="winrea-decompile"
                type="text"
                value={ghidraDecompileTimeoutSec}
                onChange={(e) =>
                  setEnvDraft((prev) => ({ ...prev, ghidraDecompileTimeoutSec: e.target.value }))
                }
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800/80">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">Admitted Offline Binary Lanes</p>
            <label className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={enableStaticJs}
                onChange={(e) => setEnableStaticJs(e.target.checked)}
                className="mt-0.5 shrink-0 rounded border-slate-300 dark:border-slate-700 text-blue-700 dark:text-blue-400 focus:ring-blue-600"
              />
              <span>Static JavaScript &amp; Electron (.asar / .mjs) analyzer</span>
            </label>
            <label className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={enableDosMz}
                onChange={(e) => setEnableDosMz(e.target.checked)}
                className="mt-0.5 shrink-0 rounded border-slate-300 dark:border-slate-700 text-blue-700 dark:text-blue-400 focus:ring-blue-600"
              />
              <span>DOS MZ executable admission</span>
            </label>
            <label className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={enableRaw6502}
                onChange={(e) => setEnableRaw6502(e.target.checked)}
                className="mt-0.5 shrink-0 rounded border-slate-300 dark:border-slate-700 text-blue-700 dark:text-blue-400 focus:ring-blue-600"
              />
              <span>Raw NMOS 6502 images (entry at file offset 0)</span>
            </label>
            <label className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={strictAirgap}
                onChange={(e) => setStrictAirgap(e.target.checked)}
                className="mt-0.5 shrink-0 rounded border-slate-300 dark:border-slate-700 text-blue-700 dark:text-blue-400 focus:ring-blue-600"
              />
              <span>Strict air-gap boundary (127.0.0.1 loopback + zero outbound sockets)</span>
            </label>
          </div>
        </section>

        {/* Right Artifacts */}
        <section className="xl:col-span-7 space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Offline Windows 11 System Guarantees
              </h2>
            </div>
            <ul className="space-y-2">
              {bundle.architectureSummary.map((line, idx) => (
                <li key={idx} className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg w-fit max-w-full">
                {(
                  [
                    ['bootstrap', '1. Bootstrap (.ps1)'],
                    ['server', '2. MCP Server (.mjs)'],
                    ['mcp_config', '3. AI Platform Config'],
                    ['verify', '4. Offline Doctor (.ps1)'],
                  ] as [ArtifactTab, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveTab(key)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      activeTab === key
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <Terminal className="w-3.5 h-3.5" />
                <span>Ready for air-gapped transfer</span>
              </div>
            </div>

            {activeTab === 'bootstrap' && (
              <CodeArtifactBox
                filename={`install-${sysSlug}-offline.ps1`}
                languageLabel="PowerShell 5.1+"
                code={bundle.bootstrapPs1}
              />
            )}
            {activeTab === 'server' && (
              <CodeArtifactBox
                filename={`${sysSlug}-server.mjs`}
                languageLabel="Node.js ESM Stdio MCP"
                code={bundle.mcpServerMjs}
              />
            )}
            {activeTab === 'mcp_config' && (
              <CodeArtifactBox
                filename={aiPlatform === 'codex_local' ? 'config.toml' : 'offline-ai-mcp.json'}
                languageLabel={aiPlatform === 'codex_local' ? 'TOML' : 'JSON'}
                code={bundle.aiPlatformConfigJson}
              />
            )}
            {activeTab === 'verify' && (
              <CodeArtifactBox
                filename={`verify-${sysSlug}-offline.ps1`}
                languageLabel="PowerShell Readiness Check"
                code={bundle.verifyDoctorPs1}
              />
            )}
          </div>
        </section>
      </div>
        </>
      )}
    </div>
  );
}
