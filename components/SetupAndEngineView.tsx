'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  RefreshCw,
  Save,
  SlidersHorizontal,
  XCircle,
} from 'lucide-react';
import {
  AcquisitionMethod,
  HOST_OS_OPTIONS,
  HostOsId,
  LINUX_DISTRO_OPTIONS,
  LinuxDistroId,
  REA_LATEST_PIN,
  SUPPORTED_CLIENTS,
} from '@/lib/rea-catalog';
import {
  buildSetupPlan,
  evaluateGhidraCompatibility,
  evaluateHopperEligibility,
  validateEngineEnv,
  validateNodeVersion,
} from '@/lib/rea-engine';
import {
  saveWorkbenchEnvConfig,
  useWorkbenchEnvConfig,
} from '@/lib/workbench-env-store';
import { saveSystemConfigToFirestore } from '@/lib/firebase';
import { useFirebase } from './FirebaseProvider';
import { CodeArtifactBox } from './CodeArtifactBox';

export function SetupAndEngineView({
  onSavedToast,
}: {
  onSavedToast: (msg: string) => void;
}) {
  const { user, signInWithGoogle } = useFirebase();
  const workbenchEnv = useWorkbenchEnvConfig();
  const [subTab, setSubTab] = useState<'setup' | 'engines'>('setup');

  // Host & Runtime Checker
  const [hostOs, setHostOs] = useState<HostOsId>(workbenchEnv.targetOs || 'windows_11_x64');
  const [linuxDistro, setLinuxDistro] = useState<LinuxDistroId>('ubuntu_24_04');
  const [nodeVerInput, setNodeVerInput] = useState('22.23.4');

  // Setup Planner state
  const [acquisition, setAcquisition] = useState<AcquisitionMethod>('npx');
  const [clients, setClients] = useState<string[]>(['claude_code', 'codex']);
  const [allDetected, setAllDetected] = useState(false);
  const [includeSkill, setIncludeSkill] = useState(true);
  const [dryRun, setDryRun] = useState(true);
  const [autoApproveYes, setAutoApproveYes] = useState(false);
  const [installHopper, setInstallHopper] = useState(false);
  const [jsonOutput, setJsonOutput] = useState(true);
  const [claudeIsolation, setClaudeIsolation] = useState<'global' | 'separate_profile' | 'local_project'>('separate_profile');
  const [claudeProfileDir, setClaudeProfileDir] = useState('.claude-rea');

  // Engine Configurator state (live-synced with shared workbenchEnv unless locally overridden)
  const [envDraft, setEnvDraft] = useState<{
    ghidraInstallDir?: string;
    javaHome?: string;
    ghidraStartupTimeoutMs?: string;
    ghidraDecompileTimeoutSec?: string;
    ghidraMaxMem?: string;
    hopperLauncherPath?: string;
  }>({});
  const [provider, setProvider] = useState<'ghidra' | 'hopper'>(
    workbenchEnv.reaAnalysisProvider === 'hopper' ? 'hopper' : 'ghidra'
  );
  const [ghidraVersion, setGhidraVersion] = useState('12.2.0');
  const [targetArch, setTargetArch] = useState<'x86_64' | 'arm64' | 'unknown'>('x86_64');
  const ghidraInstallDir =
    envDraft.ghidraInstallDir ?? (workbenchEnv.ghidraPath || 'C:\\tools\\ghidra_12.2_PUBLIC');
  const javaHome =
    envDraft.javaHome ?? (workbenchEnv.javaHome || 'C:\\Program Files\\Java\\jdk-25');
  const ghidraStartupTimeoutMs =
    envDraft.ghidraStartupTimeoutMs ?? (workbenchEnv.reaStartupTimeoutMs || '330000');
  const ghidraDecompileTimeoutSec =
    envDraft.ghidraDecompileTimeoutSec ?? (workbenchEnv.reaDecompileTimeoutSec || '60');
  const ghidraMaxMem = envDraft.ghidraMaxMem ?? (workbenchEnv.ghidraHeadlessMaxMem || '2G');
  const [ghidraReuseMode, setGhidraReuseMode] = useState<'fresh' | 'checkpoint' | 'existing_project'>('fresh');
  const [ghidraCheckpointDir, setGhidraCheckpointDir] = useState('/var/tmp/rea-checkpoints');
  const [ghidraCheckpointSaveWaitMs, setGhidraCheckpointSaveWaitMs] = useState('30000');
  const [ghidraProjectPath, setGhidraProjectPath] = useState('/opt/projects/app.gpr');
  const [ghidraProgramName, setGhidraProgramName] = useState('');
  const [ghidraLanguageId, setGhidraLanguageId] = useState('');
  const [ghidraCompilerSpecId, setGhidraCompilerSpecId] = useState('');
  const [ghidraSeedFile, setGhidraSeedFile] = useState('');
  const [ghidraDisabledAnalyzers, setGhidraDisabledAnalyzers] = useState('');
  const hopperLauncherPath = envDraft.hopperLauncherPath ?? (workbenchEnv.hopperPath || '');
  const [hopperStartupTimeoutMs, setHopperStartupTimeoutMs] = useState('120000');
  const [hopperDemoDialogTimeoutMs, setHopperDemoDialogTimeoutMs] = useState('10000');
  const [hopperLoaderArgsJson, setHopperLoaderArgsJson] = useState('');

  const [saving, setSaving] = useState(false);

  const handleSyncWorkbenchEnv = () => {
    saveWorkbenchEnvConfig({
      targetOs: hostOs,
      ghidraPath: ghidraInstallDir,
      javaHome,
      hopperPath: hopperLauncherPath,
      ghidraHeadlessMaxMem: ghidraMaxMem,
      reaStartupTimeoutMs: ghidraStartupTimeoutMs,
      reaDecompileTimeoutSec: ghidraDecompileTimeoutSec,
      reaAnalysisProvider: provider,
    });
    setEnvDraft({});
    onSavedToast('Synced Engine Configurator variables with Active Workbench Env.');
  };

  const nodeCheck = useMemo(() => validateNodeVersion(nodeVerInput), [nodeVerInput]);
  const hopperCheck = useMemo(() => evaluateHopperEligibility(hostOs, linuxDistro), [hostOs, linuxDistro]);
  const ghidraCheck = useMemo(
    () => evaluateGhidraCompatibility(ghidraVersion, hostOs, targetArch),
    [ghidraVersion, hostOs, targetArch]
  );

  const setupPlan = useMemo(
    () =>
      buildSetupPlan({
        hostOs,
        acquisition,
        clients,
        allDetected,
        includeSkill,
        dryRun,
        autoApproveYes,
        installHopper,
        jsonOutput,
        accessible: false,
        noColor: false,
        versionPin: REA_LATEST_PIN,
        claudeIsolation,
        claudeProfileDir,
      }),
    [
      hostOs,
      acquisition,
      clients,
      allDetected,
      includeSkill,
      dryRun,
      autoApproveYes,
      installHopper,
      jsonOutput,
      claudeIsolation,
      claudeProfileDir,
    ]
  );

  const envValidation = useMemo(
    () =>
      validateEngineEnv({
        hostOs,
        provider,
        ghidraInstallDir,
        javaHome,
        ghidraStartupTimeoutMs,
        ghidraDecompileTimeoutSec,
        ghidraMaxMem,
        ghidraReuseMode,
        ghidraCheckpointDir,
        ghidraCheckpointSaveWaitMs,
        ghidraProjectPath,
        ghidraProgramName,
        ghidraLanguageId,
        ghidraCompilerSpecId,
        ghidraSeedFile,
        ghidraDisabledAnalyzers,
        hopperLauncherPath,
        hopperStartupTimeoutMs,
        hopperDemoDialogTimeoutMs,
        hopperLoaderArgsJson,
      }),
    [
      hostOs,
      provider,
      ghidraInstallDir,
      javaHome,
      ghidraStartupTimeoutMs,
      ghidraDecompileTimeoutSec,
      ghidraMaxMem,
      ghidraReuseMode,
      ghidraCheckpointDir,
      ghidraCheckpointSaveWaitMs,
      ghidraProjectPath,
      ghidraProgramName,
      ghidraLanguageId,
      ghidraCompilerSpecId,
      ghidraSeedFile,
      ghidraDisabledAnalyzers,
      hopperLauncherPath,
      hopperStartupTimeoutMs,
      hopperDemoDialogTimeoutMs,
      hopperLoaderArgsJson,
    ]
  );

  const toggleClient = (id: string) => {
    setClients((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSave = async () => {
    if (!user) {
      await signInWithGoogle();
      return;
    }
    setSaving(true);
    try {
      await saveSystemConfigToFirestore(user.uid, {
        title:
          subTab === 'setup'
            ? `REA Setup Plan (${hostOs})`
            : `REA ${provider.toUpperCase()} Config (${hostOs})`,
        kind: subTab === 'setup' ? 'setup' : 'engine',
        targetOs: hostOs,
        summary:
          subTab === 'setup'
            ? `${acquisition} setup for ${clients.join(', ') || 'existing registrations'}.`
            : `${provider} configuration (${envValidation.valid ? 'validated' : 'needs fixes'}).`,
        clients: subTab === 'setup' ? clients : [provider],
        envLines: Object.entries(envValidation.envMap).map(([k, v]) => `${k}=${v}`),
        scriptContent: subTab === 'setup' ? setupPlan.primaryCommand : envValidation.shellExports,
      });
      onSavedToast('Saved configuration to your workspace.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1.5 max-w-3xl">
          <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
            42 Supported Agents · Ghidra 12.2+ &amp; Hopper Guardrails
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
            Setup Planner &amp; Analysis Engine Configurator
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Compose safe, backup-preserving <span className="font-mono">rea setup</span> plans, validate Node.js and host compatibility, and verify every Ghidra or Hopper environment variable against REA’s strict admission rules.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSyncWorkbenchEnv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Sync Active Workbench Env
          </button>
          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setSubTab('setup')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                subTab === 'setup' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Setup Planner
            </button>
            <button
              type="button"
              onClick={() => setSubTab('engines')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                subTab === 'engines' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Ghidra &amp; Hopper Engines
            </button>
          </div>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>

      {/* Shared Host & Node.js Precheck Bar */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
        <div>
          <label htmlFor="host-os-select" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Target Host OS &amp; Architecture
          </label>
          <select
            id="host-os-select"
            value={hostOs}
            onChange={(e) => setHostOs(e.target.value as HostOsId)}
            className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            {HOST_OS_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </div>

        {hostOs === 'linux_x86_64' || hostOs === 'linux_arm64' ? (
          <div>
            <label htmlFor="linux-distro-select" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Linux Distribution
            </label>
            <select
              id="linux-distro-select"
              value={linuxDistro}
              onChange={(e) => setLinuxDistro(e.target.value as LinuxDistroId)}
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {LINUX_DISTRO_OPTIONS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="flex flex-col justify-center">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Host Summary</span>
            <span className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {HOST_OS_OPTIONS.find((o) => o.id === hostOs)?.summary}
            </span>
          </div>
        )}

        <div>
          <label htmlFor="node-semver-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Node.js Version Gate Check
          </label>
          <div className="flex items-center gap-2">
            <input
              id="node-semver-input"
              type="text"
              value={nodeVerInput}
              onChange={(e) => setNodeVerInput(e.target.value)}
              className="w-28 px-2.5 py-2 text-xs font-mono tabular-nums bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <span
              className={`text-xs font-medium ${
                nodeCheck.valid ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
              }`}
            >
              {nodeCheck.valid ? 'Supported' : 'Unsupported'} — {nodeCheck.reason}
            </span>
          </div>
        </div>
      </div>

      {subTab === 'setup' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <section className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800/80">
              <SlidersHorizontal className="w-4 h-4 text-slate-600 dark:text-slate-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Setup Route &amp; Scope</h2>
            </div>

            <div>
              <label htmlFor="acq-method" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Acquisition Method
              </label>
              <select
                id="acq-method"
                value={acquisition}
                onChange={(e) => setAcquisition(e.target.value as AcquisitionMethod)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="npx">npx package runner (rea-agents@latest)</option>
                <option value="bunx">bunx package runner (Bun 1.2.17+)</option>
                <option value="global_npm">Global npm install (direct absolute path)</option>
                <option value="curl_wrapper">Global curl wrapper (install.sh)</option>
                <option value="source_checkout">Git source checkout (npm run build:cached)</option>
                <option value="plugin_claude_codex">Claude Code / Codex Plugin Marketplace</option>
                <option value="cursor_marketplace">Cursor Marketplace Plugin</option>
                <option value="mcp_registry">Official MCP Registry (io.github.morluto/rea)</option>
              </select>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">Popular Agents (click to toggle)</p>
              <div className="grid grid-cols-2 gap-2">
                {SUPPORTED_CLIENTS.slice(0, 10).map((c) => {
                  const active = clients.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleClient(c.id)}
                      className={`px-3 py-2 text-left text-xs rounded-md border transition-colors ${
                        active
                          ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-600 text-blue-900 dark:text-blue-200 font-medium'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <div className="truncate">{c.name}</div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">{c.id}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {clients.includes('claude_code') && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-2.5">
                <label htmlFor="claude-iso" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Claude Code Isolation Mode
                </label>
                <select
                  id="claude-iso"
                  value={claudeIsolation}
                  onChange={(e) =>
                    setClaudeIsolation(e.target.value as 'global' | 'separate_profile' | 'local_project')
                  }
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md"
                >
                  <option value="global">User Global (~/.claude.json + ~/.claude/skills)</option>
                  <option value="separate_profile">Separate Profile (CLAUDE_CONFIG_DIR)</option>
                  <option value="local_project">Single Project (--scope local, no skill)</option>
                </select>
                {claudeIsolation === 'separate_profile' && (
                  <input
                    type="text"
                    aria-label="Claude profile directory"
                    value={claudeProfileDir}
                    onChange={(e) => setClaudeProfileDir(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md"
                  />
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-700 dark:text-slate-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={dryRun} onChange={(e) => setDryRun(e.target.checked)} />
                <span className="font-mono">--dry-run</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={jsonOutput} onChange={(e) => setJsonOutput(e.target.checked)} />
                <span className="font-mono">--json</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={includeSkill} onChange={(e) => setIncludeSkill(e.target.checked)} />
                <span>Bundled skill</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={allDetected} onChange={(e) => setAllDetected(e.target.checked)} />
                <span className="font-mono">--all-detected</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={autoApproveYes} onChange={(e) => setAutoApproveYes(e.target.checked)} />
                <span className="font-mono">--yes</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={installHopper} onChange={(e) => setInstallHopper(e.target.checked)} />
                <span className="font-mono">--install-hopper</span>
              </label>
            </div>
          </section>

          <section className="xl:col-span-7 space-y-4">
            <CodeArtifactBox
              filename={hostOs === 'windows_11_x64' ? 'rea-setup-plan.ps1' : 'rea-setup-plan.sh'}
              languageLabel={hostOs === 'windows_11_x64' ? 'PowerShell' : 'POSIX Shell'}
              code={setupPlan.primaryCommand}
              maxHeightClass="max-h-72"
            />

            {setupPlan.secondaryCommands.length > 0 && (
              <CodeArtifactBox
                filename="verify-readiness.txt"
                languageLabel="Follow-up Commands"
                code={setupPlan.secondaryCommands.join('\n')}
                maxHeightClass="max-h-40"
              />
            )}

            {setupPlan.warnings.length > 0 && (
              <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-lg p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                  <span>Client &amp; Scope Advisories</span>
                </div>
                <ul className="space-y-1 text-xs text-amber-900/90 dark:text-amber-200 list-disc pl-5">
                  {setupPlan.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">Transaction Safety &amp; Recovery Guarantees</h3>
              <ul className="space-y-1.5">
                {setupPlan.safetyGuarantees.map((g, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-400">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>{g}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <section className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800/80">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-slate-600 dark:text-slate-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Provider Configuration</h2>
              </div>
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
                <button
                  type="button"
                  onClick={() => setProvider('ghidra')}
                  className={`px-2.5 py-1 text-xs font-medium rounded ${
                    provider === 'ghidra' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Ghidra 12.2+
                </button>
                <button
                  type="button"
                  onClick={() => setProvider('hopper')}
                  className={`px-2.5 py-1 text-xs font-medium rounded ${
                    provider === 'hopper' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Hopper
                </button>
              </div>
            </div>

            {provider === 'ghidra' ? (
              <div className="space-y-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="gh-ver" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Ghidra Version
                    </label>
                    <input
                      id="gh-ver"
                      type="text"
                      value={ghidraVersion}
                      onChange={(e) => setGhidraVersion(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 dark:border-slate-700 rounded-md"
                    />
                  </div>
                  <div>
                    <label htmlFor="gh-arch" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Target Binary Arch
                    </label>
                    <select
                      id="gh-arch"
                      value={targetArch}
                      onChange={(e) => setTargetArch(e.target.value as 'x86_64' | 'arm64' | 'unknown')}
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-md"
                    >
                      <option value="x86_64">x86-64</option>
                      <option value="arm64">arm64 / arm64_32</option>
                      <option value="unknown">Unknown / Mixed</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="gh-dir" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    GHIDRA_INSTALL_DIR
                  </label>
                  <input
                    id="gh-dir"
                    type="text"
                    value={ghidraInstallDir}
                    onChange={(e) =>
                      setEnvDraft((prev) => ({ ...prev, ghidraInstallDir: e.target.value }))
                    }
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 dark:border-slate-700 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="gh-java" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    JAVA_HOME (64-bit Full JDK 25+)
                  </label>
                  <input
                    id="gh-java"
                    type="text"
                    value={javaHome}
                    onChange={(e) =>
                      setEnvDraft((prev) => ({ ...prev, javaHome: e.target.value }))
                    }
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 dark:border-slate-700 rounded-md"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label htmlFor="gh-timeout" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Startup (ms)
                    </label>
                    <input
                      id="gh-timeout"
                      type="text"
                      value={ghidraStartupTimeoutMs}
                      onChange={(e) =>
                        setEnvDraft((prev) => ({
                          ...prev,
                          ghidraStartupTimeoutMs: e.target.value,
                        }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 dark:border-slate-700 rounded-md"
                    />
                  </div>
                  <div>
                    <label htmlFor="gh-decomp" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Decompile (s)
                    </label>
                    <input
                      id="gh-decomp"
                      type="text"
                      value={ghidraDecompileTimeoutSec}
                      onChange={(e) =>
                        setEnvDraft((prev) => ({
                          ...prev,
                          ghidraDecompileTimeoutSec: e.target.value,
                        }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 dark:border-slate-700 rounded-md"
                    />
                  </div>
                  <div>
                    <label htmlFor="gh-mem" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      MAXMEM
                    </label>
                    <input
                      id="gh-mem"
                      type="text"
                      value={ghidraMaxMem}
                      onChange={(e) =>
                        setEnvDraft((prev) => ({ ...prev, ghidraMaxMem: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 dark:border-slate-700 rounded-md"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="gh-reuse" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Program Reuse Mode
                  </label>
                  <select
                    id="gh-reuse"
                    value={ghidraReuseMode}
                    onChange={(e) =>
                      setGhidraReuseMode(e.target.value as 'fresh' | 'checkpoint' | 'existing_project')
                    }
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-md"
                  >
                    <option value="fresh">Fresh Ephemeral Import (default, Windows &amp; POSIX)</option>
                    <option value="checkpoint">Owned Program Checkpoints (POSIX only)</option>
                    <option value="existing_project">Existing .gpr Project Reuse (POSIX only)</option>
                  </select>
                </div>

                {ghidraReuseMode === 'checkpoint' && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="gh-cp-dir" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        REA_GHIDRA_CHECKPOINT_DIR
                      </label>
                      <input
                        id="gh-cp-dir"
                        type="text"
                        value={ghidraCheckpointDir}
                        onChange={(e) => setGhidraCheckpointDir(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 dark:border-slate-700 rounded-md"
                      />
                    </div>
                    <div>
                      <label htmlFor="gh-cp-wait" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Save Wait (50..600000 ms)
                      </label>
                      <input
                        id="gh-cp-wait"
                        type="text"
                        value={ghidraCheckpointSaveWaitMs}
                        onChange={(e) => setGhidraCheckpointSaveWaitMs(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 dark:border-slate-700 rounded-md"
                      />
                    </div>
                  </div>
                )}

                {ghidraReuseMode === 'existing_project' && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="gh-gpr" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        REA_GHIDRA_PROJECT_PATH
                      </label>
                      <input
                        id="gh-gpr"
                        type="text"
                        value={ghidraProjectPath}
                        onChange={(e) => setGhidraProjectPath(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 dark:border-slate-700 rounded-md"
                      />
                    </div>
                    <div>
                      <label htmlFor="gh-prog" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        REA_GHIDRA_PROGRAM_NAME
                      </label>
                      <input
                        id="gh-prog"
                        type="text"
                        value={ghidraProgramName}
                        onChange={(e) => setGhidraProgramName(e.target.value)}
                        placeholder="Optional exact name"
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 dark:border-slate-700 rounded-md"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="gh-lang" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Language ID (optional)
                    </label>
                    <input
                      id="gh-lang"
                      type="text"
                      value={ghidraLanguageId}
                      onChange={(e) => setGhidraLanguageId(e.target.value)}
                      placeholder="ARM:LE:32:Cortex"
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 dark:border-slate-700 rounded-md"
                    />
                  </div>
                  <div>
                    <label htmlFor="gh-cspec" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Compiler Spec ID
                    </label>
                    <input
                      id="gh-cspec"
                      type="text"
                      value={ghidraCompilerSpecId}
                      onChange={(e) => setGhidraCompilerSpecId(e.target.value)}
                      placeholder="borlandcpp"
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 dark:border-slate-700 rounded-md"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="gh-disabled" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    REA_GHIDRA_DISABLED_ANALYZERS (comma-separated)
                  </label>
                  <input
                    id="gh-disabled"
                    type="text"
                    value={ghidraDisabledAnalyzers}
                    onChange={(e) => setGhidraDisabledAnalyzers(e.target.value)}
                    placeholder="Objective-C Message Analyzer, WindowsResourceReference"
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 dark:border-slate-700 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="gh-seed" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    REA_GHIDRA_SEED_FILE (optional TSV)
                  </label>
                  <input
                    id="gh-seed"
                    type="text"
                    value={ghidraSeedFile}
                    onChange={(e) => setGhidraSeedFile(e.target.value)}
                    placeholder="/absolute/path/to/seeds.tsv"
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 dark:border-slate-700 rounded-md"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-3.5">
                <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-md space-y-1">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Host Status: {hopperCheck.statusLabel}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">{hopperCheck.summary}</p>
                  <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all">
                    PGP Primary Fingerprint: {hopperCheck.pgpFingerprint}
                  </p>
                </div>
                <div>
                  <label htmlFor="hop-path" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    HOPPER_LAUNCHER_PATH (optional override)
                  </label>
                  <input
                    id="hop-path"
                    type="text"
                    value={hopperLauncherPath}
                    onChange={(e) =>
                      setEnvDraft((prev) => ({ ...prev, hopperLauncherPath: e.target.value }))
                    }
                    placeholder="/opt/hopper/bin/Hopper"
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 dark:border-slate-700 rounded-md"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="hop-start" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Startup Timeout (ms)
                    </label>
                    <input
                      id="hop-start"
                      type="text"
                      value={hopperStartupTimeoutMs}
                      onChange={(e) => setHopperStartupTimeoutMs(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 dark:border-slate-700 rounded-md"
                    />
                  </div>
                  <div>
                    <label htmlFor="hop-dialog" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Demo Dialog Wait (ms)
                    </label>
                    <input
                      id="hop-dialog"
                      type="text"
                      value={hopperDemoDialogTimeoutMs}
                      onChange={(e) => setHopperDemoDialogTimeoutMs(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 dark:border-slate-700 rounded-md"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="hop-args" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    HOPPER_LOADER_ARGS_JSON (JSON array of strings)
                  </label>
                  <input
                    id="hop-args"
                    type="text"
                    value={hopperLoaderArgsJson}
                    onChange={(e) => setHopperLoaderArgsJson(e.target.value)}
                    placeholder='["-l","Mach-O"]'
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 dark:border-slate-700 rounded-md"
                  />
                </div>
              </div>
            )}
          </section>

          <section className="xl:col-span-7 space-y-4">
            {/* Validation Results */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Validation &amp; Compatibility Audit
                </h3>
                <span
                  className={`text-xs font-semibold ${
                    envValidation.valid && (provider === 'hopper' || ghidraCheck.admitted)
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-700 dark:text-red-400'
                  }`}
                >
                  {envValidation.valid && (provider === 'hopper' || ghidraCheck.admitted)
                    ? 'Valid Configuration'
                    : 'Action Required'}
                </span>
              </div>

              {provider === 'ghidra' && !ghidraCheck.admitted && (
                <div className="flex items-start gap-2 p-3 text-xs text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 rounded-md">
                  <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{ghidraCheck.platformNotes[0]}</span>
                </div>
              )}

              {envValidation.issues.map((issue, idx) => (
                <div
                  key={idx}
                  className={`flex items-start gap-2 p-2.5 text-xs rounded-md border ${
                    issue.severity === 'error'
                      ? 'text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800/70'
                      : 'text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/70'
                  }`}
                >
                  {issue.severity === 'error' ? (
                    <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <span className="font-mono font-semibold">{issue.field}: </span>
                    <span>{issue.message}</span>
                  </div>
                </div>
              ))}

              {provider === 'ghidra' && ghidraCheck.knownDefects.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {ghidraCheck.knownDefects.map((def) => (
                    <div
                      key={def.id}
                      className="p-2.5 text-xs text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-md"
                    >
                      <span className="font-mono font-semibold">{def.id}</span> ({def.scope}):{' '}
                      {def.description}
                    </div>
                  ))}
                </div>
              )}

              {provider === 'ghidra' && ghidraCheck.nativeBuildCommands.length > 0 && (
                <div className="pt-2">
                  <CodeArtifactBox
                    filename="build-ghidra-decompiler.sh"
                    languageLabel="Required Host Decompiler Build"
                    code={ghidraCheck.nativeBuildCommands.join('\n')}
                    maxHeightClass="max-h-40"
                  />
                </div>
              )}
            </div>

            <CodeArtifactBox
              filename={hostOs === 'windows_11_x64' ? 'rea-env.ps1' : 'rea-env.sh'}
              languageLabel="Validated Environment Exports"
              code={envValidation.shellExports || '# No overrides configured'}
              maxHeightClass="max-h-56"
            />
            <CodeArtifactBox
              filename="mcp-server-env.json"
              languageLabel="MCP Registration Env Block"
              code={envValidation.mcpEnvJson}
              maxHeightClass="max-h-56"
            />
          </section>
        </div>
      )}
    </div>
  );
}
