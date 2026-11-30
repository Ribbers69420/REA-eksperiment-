'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  HardDrive,
  Package,
  RefreshCw,
  Save,
  Server,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { OFFLINE_AI_PLATFORMS, OfflineAiPlatformId } from '@/lib/rea-catalog';
import { generateWin11OfflineBundle } from '@/lib/win11-offline';
import { generateWin11ExePackagingBundle } from '@/lib/win11-exe-packaging';
import {
  saveWorkbenchEnvConfig,
  useWorkbenchEnvConfig,
} from '@/lib/workbench-env-store';
import { saveSystemConfigToFirestore } from '@/lib/firebase';
import { useFirebase } from './FirebaseProvider';
import { CodeArtifactBox } from './CodeArtifactBox';
import { Win11PowerShellAndMcpPanel } from './Win11PowerShellAndMcpPanel';

type ArtifactTab = 'bootstrap' | 'server' | 'mcp_config' | 'verify';
type ExeArtifactTab =
  | 'winget_ps1'
  | 'build_ps1'
  | 'winget_yaml'
  | 'builder_yml'
  | 'electron_main'
  | 'electron_preload';
export type Win11SubView = 'winrea_bundle' | 'exe_winget' | 'powershell' | 'mcp';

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
  const [exeArtifactTab, setExeArtifactTab] = useState<ExeArtifactTab>('winget_ps1');
  const [exeAppName, setExeAppName] = useState('REA Offline Workbench');
  const [exePublisherName, setExePublisherName] = useState('REA Engineering');
  const [exePackageId, setExePackageId] = useState('REA.Workbench');
  const [exeVersion, setExeVersion] = useState('6.10.1');
  const [exeLoopbackPort, setExeLoopbackPort] = useState('3000');
  const [includeWingetGit, setIncludeWingetGit] = useState(false);
  const [includePortableTarget, setIncludePortableTarget] = useState(true);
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

  const exeBundle = useMemo(
    () =>
      generateWin11ExePackagingBundle({
        appName: exeAppName,
        publisherName: exePublisherName,
        packageIdentifier: exePackageId,
        version: exeVersion,
        loopbackPort: Number(exeLoopbackPort) || 3000,
        installRoot,
        ghidraInstallDir,
        javaHome,
        includeWingetGit,
        includePortableTarget,
      }),
    [
      exeAppName,
      exePublisherName,
      exePackageId,
      exeVersion,
      exeLoopbackPort,
      installRoot,
      ghidraInstallDir,
      javaHome,
      includeWingetGit,
      includePortableTarget,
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

      {/* 4-Tab Sub-View Switcher */}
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
          onClick={() => setActiveSubView('exe_winget')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            activeSubView === 'exe_winget'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <Package className="w-3.5 h-3.5" />
          Win11 .exe &amp; WinGet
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

      {activeSubView === 'exe_winget' ? (
        <div className="space-y-6">
          <div className="bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 rounded-lg p-4 flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs text-amber-950 dark:text-amber-200 leading-relaxed">
              <p className="font-semibold">
                Windows 11 x64 Native Compilation &amp; Microsoft WinGet Applicability Boundary
              </p>
              <ul className="list-disc pl-4 space-y-0.5 text-amber-900/90 dark:text-amber-200/90">
                {exeBundle.containerBoundaryNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Left Packaging Config & WinGet Applicability */}
            <section className="xl:col-span-5 space-y-5">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
                <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800/80">
                  <Package className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Windows 11 .exe &amp; WinGet Manifest Settings
                  </h2>
                </div>

                <div className="space-y-3">
                  <div>
                    <label htmlFor="exe-app-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Application Product Name
                    </label>
                    <input
                      id="exe-app-name"
                      type="text"
                      value={exeAppName}
                      onChange={(e) => setExeAppName(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="exe-pkg-id" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        WinGet PackageIdentifier
                      </label>
                      <input
                        id="exe-pkg-id"
                        type="text"
                        value={exePackageId}
                        onChange={(e) => setExePackageId(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div>
                      <label htmlFor="exe-publisher" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Publisher Name
                      </label>
                      <input
                        id="exe-publisher"
                        type="text"
                        value={exePublisherName}
                        onChange={(e) => setExePublisherName(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="exe-version" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Release Version (SemVer)
                      </label>
                      <input
                        id="exe-version"
                        type="text"
                        value={exeVersion}
                        onChange={(e) => setExeVersion(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div>
                      <label htmlFor="exe-port" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Loopback Port (127.0.0.1)
                      </label>
                      <input
                        id="exe-port"
                        type="text"
                        value={exeLoopbackPort}
                        onChange={(e) => setExeLoopbackPort(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                  <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includePortableTarget}
                      onChange={(e) => setIncludePortableTarget(e.target.checked)}
                      className="mt-0.5 shrink-0 rounded border-slate-300 dark:border-slate-700 text-blue-700 focus:ring-blue-600"
                    />
                    <span>Build both NSIS Setup Installer (.exe) and Portable single-file (.exe)</span>
                  </label>
                  <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeWingetGit}
                      onChange={(e) => setIncludeWingetGit(e.target.checked)}
                      className="mt-0.5 shrink-0 rounded border-slate-300 dark:border-slate-700 text-blue-700 focus:ring-blue-600"
                    />
                    <span>Include <span className="font-mono">Git.Git</span> in WinGet prerequisite provisioner</span>
                  </label>
                </div>
              </div>

              {/* WinGet Component Applicability Breakdown */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
                <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800/80">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Microsoft WinGet Applicability Matrix
                  </h2>
                </div>
                <div className="space-y-3">
                  {exeBundle.wingetApplicability.map((item) => (
                    <div
                      key={item.component}
                      className="p-3 rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {item.component}
                        </span>
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded border whitespace-nowrap ${
                            item.mode === 'winget_exact'
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70'
                              : item.mode === 'manual_archive_or_build'
                              ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800/70'
                              : 'bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-300 border-red-200 dark:border-red-800/70'
                          }`}
                        >
                          {item.mode === 'winget_exact'
                            ? 'winget exact'
                            : item.mode === 'manual_archive_or_build'
                            ? 'build / zip'
                            : 'not on win11'}
                        </span>
                      </div>
                      {item.wingetId && (
                        <div className="text-[11px] font-mono text-blue-700 dark:text-blue-400 break-all">
                          {item.wingetId}
                        </div>
                      )}
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {item.notes}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Right Generated Packaging Artifacts */}
            <section className="xl:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg w-fit max-w-full">
                {(
                  [
                    ['winget_ps1', '1. WinGet PS1'],
                    ['build_ps1', '2. Build .exe'],
                    ['winget_yaml', '3. WinGet YAML'],
                    ['builder_yml', '4. Builder YML'],
                    ['electron_main', '5. main.ts'],
                    ['electron_preload', '6. preload.ts'],
                  ] as [ExeArtifactTab, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setExeArtifactTab(key)}
                    className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      exeArtifactTab === key
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {exeArtifactTab === 'winget_ps1' && (
                <CodeArtifactBox
                  filename="install-prereqs-winget.ps1"
                  languageLabel="PowerShell 5.1+ · Microsoft WinGet"
                  code={exeBundle.installPrereqsWingetPs1}
                />
              )}
              {exeArtifactTab === 'build_ps1' && (
                <CodeArtifactBox
                  filename="build-win11-exe.ps1"
                  languageLabel="PowerShell 5.1+ · Win11 x64 Build"
                  code={exeBundle.buildWin11ExePs1}
                />
              )}
              {exeArtifactTab === 'winget_yaml' && (
                <CodeArtifactBox
                  filename={`${exePackageId.replace(/[^A-Za-z0-9._-]/g, '') || 'REA.Workbench'}.yaml`}
                  languageLabel="WinGet Manifest v1.6.0"
                  code={exeBundle.wingetManifestYaml}
                />
              )}
              {exeArtifactTab === 'builder_yml' && (
                <CodeArtifactBox
                  filename="electron-builder.yml"
                  languageLabel="electron-builder YAML (NSIS / Portable)"
                  code={exeBundle.electronBuilderYml}
                />
              )}
              {exeArtifactTab === 'electron_main' && (
                <CodeArtifactBox
                  filename="electron/main.ts"
                  languageLabel="TypeScript · Hardened Main Process"
                  code={exeBundle.electronMainTs}
                />
              )}
              {exeArtifactTab === 'electron_preload' && (
                <CodeArtifactBox
                  filename="electron/preload.ts"
                  languageLabel="TypeScript · ContextBridge"
                  code={exeBundle.electronPreloadTs}
                />
              )}
            </section>
          </div>
        </div>
      ) : activeSubView !== 'winrea_bundle' ? (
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
