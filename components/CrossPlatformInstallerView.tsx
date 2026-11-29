'use client';

import React, { useMemo, useState } from 'react';
import { CheckCircle2, FileCode2, RefreshCw, Save, Search } from 'lucide-react';
import { REA_LATEST_PIN, SUPPORTED_CLIENTS } from '@/lib/rea-catalog';
import { generateCrossPlatformInstallers } from '@/lib/installer-generator';
import {
  saveWorkbenchEnvConfig,
  useWorkbenchEnvConfig,
} from '@/lib/workbench-env-store';
import { saveSystemConfigToFirestore } from '@/lib/firebase';
import { useFirebase } from './FirebaseProvider';
import { CodeArtifactBox } from './CodeArtifactBox';

type ScriptTab = 'node' | 'posix' | 'powershell';

export function CrossPlatformInstallerView({
  onSavedToast,
}: {
  onSavedToast: (msg: string) => void;
}) {
  const { user, signInWithGoogle } = useFirebase();
  const workbenchEnv = useWorkbenchEnvConfig();
  const [selectedClients, setSelectedClients] = useState<string[]>(['claude_code', 'codex', 'cursor']);
  const [clientFilter, setClientFilter] = useState('');
  const [allDetected, setAllDetected] = useState(false);
  const [includeSkill, setIncludeSkill] = useState(true);
  const [installHopper, setInstallHopper] = useState(false);
  const [nonInteractiveYes, setNonInteractiveYes] = useState(false);
  const [preferGlobalNpm, setPreferGlobalNpm] = useState(true);
  const [verifyDoctorAfter, setVerifyDoctorAfter] = useState(true);
  const [versionPin, setVersionPin] = useState(REA_LATEST_PIN);
  const [envDraft, setEnvDraft] = useState<{
    ghidraInstallDir?: string;
    javaHome?: string;
  }>({});
  const ghidraInstallDir = envDraft.ghidraInstallDir ?? workbenchEnv.ghidraPath;
  const javaHome = envDraft.javaHome ?? workbenchEnv.javaHome;
  const [activeTab, setActiveTab] = useState<ScriptTab>('node');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleSyncWorkbenchEnv = () => {
    const nextGhidra = ghidraInstallDir.trim() || workbenchEnv.ghidraPath;
    const nextJava = javaHome.trim() || workbenchEnv.javaHome;
    saveWorkbenchEnvConfig({
      ghidraPath: nextGhidra,
      javaHome: nextJava,
    });
    setEnvDraft({});
    onSavedToast('Synced GHIDRA_INSTALL_DIR and JAVA_HOME with Active Workbench Env.');
  };

  const suite = useMemo(
    () =>
      generateCrossPlatformInstallers({
        clients: selectedClients,
        allDetected,
        includeSkill,
        installHopper,
        dryRunFirst: true,
        nonInteractiveYes,
        versionPin,
        preferGlobalNpm,
        ghidraInstallDir,
        javaHome,
        verifyDoctorAfter,
      }),
    [
      selectedClients,
      allDetected,
      includeSkill,
      installHopper,
      nonInteractiveYes,
      versionPin,
      preferGlobalNpm,
      ghidraInstallDir,
      javaHome,
      verifyDoctorAfter,
    ]
  );

  const filteredClients = useMemo(() => {
    const q = clientFilter.trim().toLowerCase();
    if (!q) return SUPPORTED_CLIENTS;
    return SUPPORTED_CLIENTS.filter(
      (c) => c.name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q)
    );
  }, [clientFilter]);

  const toggleClient = (id: string) => {
    setSelectedClients((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSave = async () => {
    setSaveError(null);
    if (!user) {
      await signInWithGoogle();
      return;
    }
    setSaving(true);
    try {
      await saveSystemConfigToFirestore(user.uid, {
        title: `Cross-Platform REA Installer (${versionPin || 'latest'})`,
        kind: 'installer',
        targetOs: 'cross_platform',
        summary: `Unified OS-detecting installer targeting ${selectedClients.length} client(s) with dry-run gate and doctor check.`,
        clients: selectedClients,
        envLines: [
          ghidraInstallDir ? `GHIDRA_INSTALL_DIR=${ghidraInstallDir}` : 'GHIDRA_INSTALL_DIR=(auto)',
          javaHome ? `JAVA_HOME=${javaHome}` : 'JAVA_HOME=(auto)',
        ],
        scriptContent:
          activeTab === 'node'
            ? suite.nodeScriptMjs
            : activeTab === 'posix'
            ? suite.posixScriptSh
            : suite.windowsScriptPs1,
      });
      onSavedToast('Saved cross-platform installer preset to your workspace.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save installer preset.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1.5 max-w-3xl">
          <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
            macOS arm64/x64 · Linux x86_64/arm64 · Windows 11 x64
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
            Cross-Platform REA Installation Script Generator
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Generate production-ready installation scripts that detect the host OS and architecture, validate Node.js semver gates, check Linux <span className="font-mono">procps</span> and Ghidra 12.2+ prerequisites, preview <span className="font-mono">--dry-run --json</span> before applying changes, and verify readiness with <span className="font-mono">rea doctor --json</span>.
          </p>
        </div>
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
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : user ? 'Save Installer Preset' : 'Sign in to Save'}
          </button>
        </div>
      </div>

      {saveError && (
        <div className="p-3.5 text-sm text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 rounded-md">
          {saveError}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800/80">
            <FileCode2 className="w-4 h-4 text-slate-600 dark:text-slate-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Installer Parameters</h2>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="inst-ver" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                rea-agents Version Pin
              </label>
              <input
                id="inst-ver"
                type="text"
                value={versionPin}
                onChange={(e) => setVersionPin(e.target.value)}
                placeholder="6.10.1 or latest"
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="inst-ghidra" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Optional GHIDRA_INSTALL_DIR
              </label>
              <input
                id="inst-ghidra"
                type="text"
                value={ghidraInstallDir}
                onChange={(e) =>
                  setEnvDraft((prev) => ({ ...prev, ghidraInstallDir: e.target.value }))
                }
                placeholder="/opt/ghidra_12.2_PUBLIC"
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label htmlFor="inst-java" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Optional JAVA_HOME (JDK 25+)
            </label>
            <input
              id="inst-java"
              type="text"
              value={javaHome}
              onChange={(e) =>
                setEnvDraft((prev) => ({ ...prev, javaHome: e.target.value }))
              }
              placeholder="/opt/homebrew/opt/openjdk/libexec/openjdk.jdk/Contents/Home"
              className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800/80">
            <label className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={preferGlobalNpm}
                onChange={(e) => setPreferGlobalNpm(e.target.checked)}
                className="mt-0.5 shrink-0 rounded border-slate-300 dark:border-slate-700 text-blue-700 dark:text-blue-400 focus:ring-blue-600"
              />
              <span>
                Install globally via <span className="font-mono text-xs">npm install -g</span> (avoids npx EOVERRIDE)
              </span>
            </label>
            <label className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeSkill}
                onChange={(e) => setIncludeSkill(e.target.checked)}
                className="mt-0.5 shrink-0 rounded border-slate-300 dark:border-slate-700 text-blue-700 dark:text-blue-400 focus:ring-blue-600"
              />
              <span>
                Install bundled <span className="font-mono text-xs">reverse-engineer-anything</span> skill
              </span>
            </label>
            <label className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={allDetected}
                onChange={(e) => setAllDetected(e.target.checked)}
                className="mt-0.5 shrink-0 rounded border-slate-300 dark:border-slate-700 text-blue-700 dark:text-blue-400 focus:ring-blue-600"
              />
              <span>
                Include <span className="font-mono text-xs">--all-detected</span> clients
              </span>
            </label>
            <label className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={installHopper}
                onChange={(e) => setInstallHopper(e.target.checked)}
                className="mt-0.5 shrink-0 rounded border-slate-300 dark:border-slate-700 text-blue-700 dark:text-blue-400 focus:ring-blue-600"
              />
              <span>
                Offer <span className="font-mono text-xs">--install-hopper</span> on supported macOS / Linux x86_64
              </span>
            </label>
            <label className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={nonInteractiveYes}
                onChange={(e) => setNonInteractiveYes(e.target.checked)}
                className="mt-0.5 shrink-0 rounded border-slate-300 dark:border-slate-700 text-blue-700 dark:text-blue-400 focus:ring-blue-600"
              />
              <span>
                Enable unattended <span className="font-mono text-xs">--yes</span> after dry-run preview
              </span>
            </label>
            <label className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={verifyDoctorAfter}
                onChange={(e) => setVerifyDoctorAfter(e.target.checked)}
                className="mt-0.5 shrink-0 rounded border-slate-300 dark:border-slate-700 text-blue-700 dark:text-blue-400 focus:ring-blue-600"
              />
              <span>
                Run scoped <span className="font-mono text-xs">rea doctor --json</span> after setup
              </span>
            </label>
          </div>

          <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800/80">
            <div className="flex items-center justify-between">
              <label htmlFor="inst-client-search" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Explicit Clients ({selectedClients.length} selected)
              </label>
              {selectedClients.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedClients([])}
                  className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                >
                  Clear all
                </button>
              )}
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="inst-client-search"
                type="text"
                value={clientFilter}
                onChange={(e) => setClientFilter(e.target.value)}
                placeholder="Filter 42 supported agents (e.g. lm_studio, zed, claude)..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="max-h-48 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-md divide-y divide-slate-100 dark:divide-slate-800/70">
              {filteredClients.map((client) => {
                const checked = selectedClients.includes(client.id);
                return (
                  <label
                    key={client.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/70 cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleClient(client.id)}
                        className="rounded border-slate-300 dark:border-slate-700 text-blue-700 dark:text-blue-400 focus:ring-blue-600"
                      />
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate">{client.name}</span>
                      <span className="font-mono text-slate-500 dark:text-slate-400 truncate">{client.id}</span>
                    </span>
                    {client.minRelease && (
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                        {client.minRelease}
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
          </div>
        </section>

        <section className="xl:col-span-7 space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-2.5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Automated Verification Sequence</h2>
            <ul className="space-y-1.5">
              {suite.verificationChecklist.map((item, i) => (
                <li key={i} className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg w-fit max-w-full">
              {(
                [
                  ['node', 'Node.js (install-rea.mjs)'],
                  ['posix', 'Bash (install-rea.sh)'],
                  ['powershell', 'PowerShell (install-rea.ps1)'],
                ] as [ScriptTab, string][]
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

            {activeTab === 'node' && (
              <CodeArtifactBox
                filename="install-rea.mjs"
                languageLabel="Cross-Platform Node.js ESM"
                code={suite.nodeScriptMjs}
                maxHeightClass="max-h-[520px]"
              />
            )}
            {activeTab === 'posix' && (
              <CodeArtifactBox
                filename="install-rea.sh"
                languageLabel="POSIX Bash (macOS & Linux)"
                code={suite.posixScriptSh}
                maxHeightClass="max-h-[520px]"
              />
            )}
            {activeTab === 'powershell' && (
              <CodeArtifactBox
                filename="install-rea.ps1"
                languageLabel="Windows 11 PowerShell 5.1+"
                code={suite.windowsScriptPs1}
                maxHeightClass="max-h-[520px]"
              />
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
