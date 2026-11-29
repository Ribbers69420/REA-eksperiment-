'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  FolderOpen,
  Loader2,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import type { ReadinessReport } from '@/lib/readiness-engine';
import {
  autoCorrectEnvConfig,
  type NormalizedEnvConfig,
} from '@/lib/self-heal-engine';
import {
  formatWorkbenchEnvExports,
  resetWorkbenchEnvConfig,
  saveWorkbenchEnvConfig,
  useWorkbenchEnvConfig,
} from '@/lib/workbench-env-store';
import { appendWorkbenchActivity } from '@/lib/workbench-activity-store';
import { CodeArtifactBox } from './CodeArtifactBox';

interface SetupWizardProps {
  onComplete?: (report?: ReadinessReport) => void;
  onToast: (msg: string) => void;
}

const OS_PROFILES: {
  id: NormalizedEnvConfig['targetOs'];
  label: string;
  ghidraExample: string;
  javaExample: string;
  hopperExample: string;
  hopperSupported: boolean;
}[] = [
  {
    id: 'windows_11_x64',
    label: 'Windows 11 x64',
    ghidraExample: 'C:\\tools\\ghidra_12.2_PUBLIC',
    javaExample: 'C:\\Program Files\\Java\\jdk-25',
    hopperExample: '',
    hopperSupported: false,
  },
  {
    id: 'linux_x86_64',
    label: 'Linux x86_64',
    ghidraExample: '/opt/ghidra_12.2_PUBLIC',
    javaExample: '/usr/lib/jvm/jdk-25',
    hopperExample: '/opt/hopper-v4/bin/Hopper',
    hopperSupported: true,
  },
  {
    id: 'macos_arm64',
    label: 'macOS Apple Silicon',
    ghidraExample: '/Applications/ghidra_12.2_PUBLIC',
    javaExample: '/Library/Java/JavaVirtualMachines/temurin-25.jdk/Contents/Home',
    hopperExample: '/Applications/Hopper Disassembler v5.app',
    hopperSupported: true,
  },
  {
    id: 'macos_x64',
    label: 'macOS Intel x64',
    ghidraExample: '/Applications/ghidra_12.2_PUBLIC',
    javaExample: '/Library/Java/JavaVirtualMachines/temurin-25.jdk/Contents/Home',
    hopperExample: '/Applications/Hopper Disassembler v4.app',
    hopperSupported: true,
  },
  {
    id: 'linux_arm64',
    label: 'Linux ARM64',
    ghidraExample: '/opt/ghidra_12.2_PUBLIC',
    javaExample: '/usr/lib/jvm/jdk-25',
    hopperExample: '',
    hopperSupported: false,
  },
];

const STEPS = [
  { id: 1, title: 'OS & Ghidra Path', short: 'Ghidra' },
  { id: 2, title: 'JDK (JAVA_HOME)', short: 'JAVA_HOME' },
  { id: 3, title: 'Hopper Path', short: 'Hopper' },
  { id: 4, title: 'Review & Persist', short: 'Persist' },
] as const;

export function SetupWizard({ onComplete, onToast }: SetupWizardProps) {
  const persisted = useWorkbenchEnvConfig();

  const [step, setStep] = useState<number>(1);
  const [targetOs, setTargetOs] = useState<NormalizedEnvConfig['targetOs']>(
    persisted.targetOs
  );
  const [ghidraPath, setGhidraPath] = useState<string>(persisted.ghidraPath);
  const [javaHome, setJavaHome] = useState<string>(persisted.javaHome);
  const [hopperPath, setHopperPath] = useState<string>(persisted.hopperPath);
  const [ghidraHeadlessMaxMem, setGhidraHeadlessMaxMem] = useState<string>(
    persisted.ghidraHeadlessMaxMem
  );
  const [reaStartupTimeoutMs, setReaStartupTimeoutMs] = useState<string>(
    persisted.reaStartupTimeoutMs
  );
  const [reaDecompileTimeoutSec, setReaDecompileTimeoutSec] = useState<string>(
    persisted.reaDecompileTimeoutSec
  );
  const [reaAnalysisProvider, setReaAnalysisProvider] = useState<
    NormalizedEnvConfig['reaAnalysisProvider']
  >(persisted.reaAnalysisProvider);
  const [reaLogLevel, setReaLogLevel] = useState<NormalizedEnvConfig['reaLogLevel']>(
    persisted.reaLogLevel
  );
  const [sidebarPreviewMode, setSidebarPreviewMode] = useState<
    'json' | 'dotenv' | 'powershell' | 'posix'
  >('json');

  const [probing, setProbing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [stepProbeNote, setStepProbeNote] = useState<string | null>(null);
  const [lastVerifiedReport, setLastVerifiedReport] = useState<ReadinessReport | null>(
    null
  );

  const activeOs = OS_PROFILES.find((o) => o.id === targetOs) || OS_PROFILES[0];

  const previewCorrection = autoCorrectEnvConfig({
    targetOs,
    ghidraPath,
    javaHome,
    hopperPath,
    ghidraHeadlessMaxMem,
    reaStartupTimeoutMs,
    reaDecompileTimeoutSec,
    reaAnalysisProvider,
    reaLogLevel,
  });

  const envExportBundle = formatWorkbenchEnvExports(previewCorrection.normalized);

  const handleProbeStep = async (focus: 'ghidra' | 'jdk' | 'hopper') => {
    setProbing(true);
    setStepProbeNote(null);
    const started = performance.now();
    try {
      const res = await fetch('/api/readiness', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ghidraPath,
          javaHome,
          hopperPath,
          ghidraHeadlessMaxMem,
          reaStartupTimeoutMs,
          reaDecompileTimeoutSec,
          reaAnalysisProvider,
          reaLogLevel,
          persist: false,
        }),
      });
      const data = (await res.json()) as ReadinessReport;
      if (!res.ok) throw new Error('Unable to probe path on server.');
      const match = data.toolChecks.find((t) => t.id === focus);
      const durationMs = Math.round(performance.now() - started);
      setStepProbeNote(
        match
          ? `${match.name}: ${match.attestationState.toUpperCase()} — ${match.detail}`
          : `Probe finished (${data.overallScore}% overall readiness).`
      );
      appendWorkbenchActivity({
        category: 'setup_wizard',
        outcome:
          match?.status === 'ready'
            ? 'passed'
            : match?.status === 'missing'
            ? 'failed'
            : 'warning',
        title: `Setup Wizard Live Probe (${focus.toUpperCase()})`,
        summary: match?.detail || data.summaryText,
        durationMs,
        hostLabel: `${data.platform}/${data.arch}`,
        score: data.overallScore,
        checks: data.toolChecks.map((t) => ({
          name: t.name,
          status: t.status,
          detail: t.detail,
        })),
        output: data.validationTranscript,
      });
    } catch (err) {
      setStepProbeNote(err instanceof Error ? err.message : 'Path probe failed.');
    } finally {
      setProbing(false);
    }
  };

  const handleSaveAndVerify = async () => {
    setSaving(true);
    const started = performance.now();
    const saved = saveWorkbenchEnvConfig({
      targetOs,
      ghidraPath,
      javaHome,
      hopperPath,
      ghidraHeadlessMaxMem,
      reaStartupTimeoutMs,
      reaDecompileTimeoutSec,
      reaAnalysisProvider,
      reaLogLevel,
      wizardCompleted: true,
    });

    // Reflect any auto-corrected values back into wizard state
    setTargetOs(saved.targetOs);
    setGhidraPath(saved.ghidraPath);
    setJavaHome(saved.javaHome);
    setHopperPath(saved.hopperPath);
    setGhidraHeadlessMaxMem(saved.ghidraHeadlessMaxMem);
    setReaStartupTimeoutMs(saved.reaStartupTimeoutMs);
    setReaDecompileTimeoutSec(saved.reaDecompileTimeoutSec);
    setReaAnalysisProvider(saved.reaAnalysisProvider);
    setReaLogLevel(saved.reaLogLevel);

    try {
      const res = await fetch('/api/readiness', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ghidraPath: saved.ghidraPath,
          javaHome: saved.javaHome,
          hopperPath: saved.hopperPath,
          ghidraHeadlessMaxMem: saved.ghidraHeadlessMaxMem,
          reaStartupTimeoutMs: saved.reaStartupTimeoutMs,
          reaDecompileTimeoutSec: saved.reaDecompileTimeoutSec,
          reaAnalysisProvider: saved.reaAnalysisProvider,
          reaLogLevel: saved.reaLogLevel,
          persist: true,
        }),
      });
      const report = (await res.json()) as ReadinessReport;
      const durationMs = Math.round(performance.now() - started);

      if (res.ok) {
        setLastVerifiedReport(report);
        appendWorkbenchActivity({
          category: 'setup_wizard',
          outcome:
            report.overallStatus === 'ready'
              ? 'passed'
              : report.overallStatus === 'warning'
              ? 'warning'
              : 'failed',
          title: 'Saved & Verified Setup Wizard Environment Config',
          summary: `Persisted ${saved.targetOs} paths to local storage (${
            previewCorrection.corrections.length
          } auto-corrections). Readiness: ${report.overallScore}%.`,
          durationMs,
          hostLabel: `${report.platform}/${report.arch}`,
          score: report.overallScore,
          checks: report.toolChecks.map((t) => ({
            name: t.name,
            status: t.status,
            detail: t.detail,
          })),
          output: `${report.validationTranscript}\n\n[Persisted Local Config]\n${JSON.stringify(
            saved,
            null,
            2
          )}`,
        });
        onToast(
          `Environment configuration saved to local storage (${report.overallScore}% AI Readiness).`
        );
        onComplete?.(report);
      } else {
        onToast('Environment configuration saved locally.');
      }
    } catch {
      onToast('Environment configuration saved locally (live probe unavailable).');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    resetWorkbenchEnvConfig();
    setTargetOs('windows_11_x64');
    setGhidraPath('');
    setJavaHome('');
    setHopperPath('');
    setGhidraHeadlessMaxMem('2G');
    setReaStartupTimeoutMs('330000');
    setReaDecompileTimeoutSec('60');
    setReaAnalysisProvider('auto');
    setReaLogLevel('info');
    setStepProbeNote(null);
    setLastVerifiedReport(null);
    setStep(1);
    onToast('Reset persisted Setup Wizard environment configuration.');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1.5 max-w-3xl">
          <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
            Guided Configuration · Local Persistence · Auto-Normalized Paths
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
            Environment Setup Wizard
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Configure your local Ghidra, JAVA_HOME, and Hopper paths step-by-step. Settings are
            sanitized and saved to browser local storage (never storing secret API keys) and synced
            directly with the AI Readiness Dashboard and Self-Heal Engine.
          </p>
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Saved Paths
        </button>
      </div>

      {/* Stepper Bar */}
      <nav aria-label="Setup wizard steps" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3">
        <ol className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {STEPS.map((item) => {
            const isActive = step === item.id;
            const isCompleted = step > item.id || persisted.wizardCompleted;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => {
                    setStep(item.id);
                    setStepProbeNote(null);
                  }}
                  aria-current={isActive ? 'step' : undefined}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-left transition-colors ${
                    isActive
                      ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-900 dark:text-blue-200 border border-blue-200 dark:border-blue-800/80'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/70 border border-transparent'
                  }`}
                >
                  <span
                    className={`w-6 h-6 rounded-full text-xs font-mono font-semibold flex items-center justify-center shrink-0 ${
                      isActive
                        ? 'bg-blue-700 text-white'
                        : isCompleted
                        ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {isCompleted && !isActive ? <Check className="w-3.5 h-3.5" /> : item.id}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{item.title}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Step {item.id} of 4</div>
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Main Step Card + Live Persistence Sidebar */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-6">
          {step === 1 && (
            <div className="space-y-5">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Step 1: Select Host OS &amp; Ghidra 12.2+ Directory
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Choose your target workstation platform and point <span className="font-mono">GHIDRA_INSTALL_DIR</span> to an extracted Ghidra 12.2+ PUBLIC directory containing <span className="font-mono">support/analyzeHeadless</span>.
                </p>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Target Host OS Profile
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {OS_PROFILES.map((os) => (
                    <button
                      key={os.id}
                      type="button"
                      onClick={() => setTargetOs(os.id)}
                      className={`px-3 py-2 text-xs font-medium rounded-md border text-left transition-colors ${
                        targetOs === os.id
                          ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-600 text-blue-900 dark:text-blue-200'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      {os.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="wizard-ghidra-path"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  GHIDRA_INSTALL_DIR Path
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="wizard-ghidra-path"
                    type="text"
                    value={ghidraPath}
                    onChange={(e) => setGhidraPath(e.target.value)}
                    placeholder={activeOs.ghidraExample}
                    className="flex-1 px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white dark:focus:bg-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => setGhidraPath(activeOs.ghidraExample)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 rounded-md whitespace-nowrap shrink-0"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Use {activeOs.label} Default
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Leave blank if you only intend to run engine-free Static JS/Electron analysis.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleProbeStep('ghidra')}
                    disabled={probing}
                    className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap"
                  >
                    {probing ? 'Probing...' : 'Test Path on Server'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Step 2: Configure 64-bit Full JDK (JAVA_HOME)
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Ghidra 12.2+ requires a 64-bit full JDK 25+ matching your CPU architecture with both <span className="font-mono">bin/java</span> and <span className="font-mono">bin/javac</span>. JRE-only installations are rejected.
                </p>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="wizard-java-home"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  JAVA_HOME Directory
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="wizard-java-home"
                    type="text"
                    value={javaHome}
                    onChange={(e) => setJavaHome(e.target.value)}
                    placeholder={activeOs.javaExample}
                    className="flex-1 px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white dark:focus:bg-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => setJavaHome(activeOs.javaExample)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 rounded-md whitespace-nowrap shrink-0"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Use {activeOs.label} Default
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Ambient <span className="font-mono">_JAVA_OPTIONS</span> flags are automatically stripped by REA.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleProbeStep('jdk')}
                    disabled={probing}
                    className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap"
                  >
                    {probing ? 'Probing...' : 'Test JDK on Server'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Step 3: Hopper Disassembler Path (Optional POSIX Engine)
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Hopper is supported on macOS 12+ and supported Linux x86_64 distributions. On Windows 11 and Linux ARM64, leave this blank—REA automatically routes native binaries to Ghidra 12.2+.
                </p>
              </div>

              {!activeOs.hopperSupported && (
                <div className="p-3.5 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
                  <div>
                    <div className="font-semibold">Hopper is unavailable on {activeOs.label}</div>
                    <p className="text-[11px] mt-0.5 text-amber-800 dark:text-amber-300">
                      You can safely leave this empty and proceed to Step 4. If a path is entered for Windows 11, the Self-Heal normalizer automatically clears it to prevent launch errors.
                    </p>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <label
                  htmlFor="wizard-hopper-path"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  HOPPER_PATH Executable
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="wizard-hopper-path"
                    type="text"
                    value={hopperPath}
                    onChange={(e) => setHopperPath(e.target.value)}
                    placeholder={
                      activeOs.hopperExample || 'Not applicable on this OS (leave empty)'
                    }
                    className="flex-1 px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white dark:focus:bg-slate-900"
                  />
                  {activeOs.hopperExample && (
                    <button
                      type="button"
                      onClick={() => setHopperPath(activeOs.hopperExample)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 rounded-md whitespace-nowrap shrink-0"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      Use {activeOs.label} Default
                    </button>
                  )}
                </div>
                <div className="flex items-center justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => handleProbeStep('hopper')}
                    disabled={probing}
                    className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap"
                  >
                    {probing ? 'Probing...' : 'Test Hopper on Server'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-5">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Step 4: Runtime Tuning, Auto-Check &amp; Persistence
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Review JVM memory, timeout guards, provider routing, and log verbosity before persisting your environment configuration to local storage and executing live verification.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label
                    htmlFor="wizard-max-mem"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    GHIDRA_HEADLESS_MAXMEM
                  </label>
                  <input
                    id="wizard-max-mem"
                    type="text"
                    value={ghidraHeadlessMaxMem}
                    onChange={(e) => setGhidraHeadlessMaxMem(e.target.value)}
                    placeholder="2G"
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white dark:focus:bg-slate-900"
                  />
                </div>
                <div>
                  <label
                    htmlFor="wizard-provider"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    REA_ANALYSIS_PROVIDER
                  </label>
                  <select
                    id="wizard-provider"
                    value={reaAnalysisProvider}
                    onChange={(e) =>
                      setReaAnalysisProvider(
                        e.target.value as NormalizedEnvConfig['reaAnalysisProvider']
                      )
                    }
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white dark:focus:bg-slate-900"
                  >
                    <option value="auto">auto (recommended)</option>
                    <option value="ghidra">ghidra</option>
                    <option value="hopper">hopper</option>
                    <option value="static">static (engine-free JS/Electron)</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="wizard-log-level"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    REA_LOG_LEVEL
                  </label>
                  <select
                    id="wizard-log-level"
                    value={reaLogLevel}
                    onChange={(e) =>
                      setReaLogLevel(
                        e.target.value as NormalizedEnvConfig['reaLogLevel']
                      )
                    }
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white dark:focus:bg-slate-900"
                  >
                    <option value="info">info (default)</option>
                    <option value="debug">debug</option>
                    <option value="warn">warn</option>
                    <option value="error">error</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="wizard-startup-timeout"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    REA_GHIDRA_STARTUP_TIMEOUT_MS
                  </label>
                  <input
                    id="wizard-startup-timeout"
                    type="text"
                    value={reaStartupTimeoutMs}
                    onChange={(e) => setReaStartupTimeoutMs(e.target.value)}
                    placeholder="330000"
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white dark:focus:bg-slate-900"
                  />
                </div>
                <div>
                  <label
                    htmlFor="wizard-decompile-timeout"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS
                  </label>
                  <input
                    id="wizard-decompile-timeout"
                    type="text"
                    value={reaDecompileTimeoutSec}
                    onChange={(e) => setReaDecompileTimeoutSec(e.target.value)}
                    placeholder="60"
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white dark:focus:bg-slate-900"
                  />
                </div>
              </div>

              {previewCorrection.corrections.length > 0 && (
                <div className="p-3.5 rounded-md bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/80 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-900 dark:text-blue-200">
                    <Sparkles className="w-3.5 h-3.5" />
                    Self-Heal Auto-Corrections Pending on Save ({previewCorrection.corrections.length})
                  </div>
                  <ul className="space-y-1 text-[11px] text-blue-800 dark:text-blue-300">
                    {previewCorrection.corrections.map((c) => (
                      <li key={c.field}>
                        <span className="font-mono font-medium">{c.field}</span>: {c.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {lastVerifiedReport && (
                <div className="p-3.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 flex items-center justify-between gap-3 text-xs text-emerald-900 dark:text-emerald-200">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                    <span>
                      Persisted and verified — AI Readiness:{' '}
                      <strong className="font-mono tabular-nums">
                        {lastVerifiedReport.overallScore}%
                      </strong>
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-emerald-800 dark:text-emerald-300">
                    {lastVerifiedReport.platform}/{lastVerifiedReport.arch}
                  </span>
                </div>
              )}
            </div>
          )}

          {stepProbeNote && (
            <div
              role="status"
              className="p-3 rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 font-mono"
            >
              {stepProbeNote}
            </div>
          )}

          {/* Wizard Navigation Footer */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setStep((prev) => Math.max(1, prev - 1));
                setStepProbeNote(null);
              }}
              disabled={step === 1}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>

            <div className="flex items-center gap-2">
              {step < 4 ? (
                <button
                  type="button"
                  onClick={() => {
                    setStep((prev) => Math.min(4, prev + 1));
                    setStepProbeNote(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap"
                >
                  Next Step
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSaveAndVerify}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
                >
                  {saving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Saving &amp; Verifying...
                    </>
                  ) : (
                    <>
                      <Save className="w-3.5 h-3.5" />
                      Save &amp; Verify Configuration
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Sanitized Persistence & Export Preview Panel */}
        <aside className="xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800/80">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Environment Export &amp; Storage
              </h2>
            </div>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">localStorage</span>
          </div>

          <div className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-400">
            <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
            <span>
              Only allowlisted tool paths and tuning flags are persisted locally. Server secrets
              like <span className="font-mono">GEMINI_API_KEY</span> are never stored in the browser.
            </span>
          </div>

          <div className="grid grid-cols-4 gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-md border border-slate-200 dark:border-slate-800">
            {(
              [
                { id: 'json', label: 'JSON' },
                { id: 'dotenv', label: '.env' },
                { id: 'powershell', label: '.ps1' },
                { id: 'posix', label: '.sh' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSidebarPreviewMode(tab.id)}
                className={`py-1 text-[11px] font-medium rounded transition-colors ${
                  sidebarPreviewMode === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200/80 dark:border-slate-800'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <CodeArtifactBox
            filename={
              sidebarPreviewMode === 'json'
                ? 'workbench-env-config.json'
                : sidebarPreviewMode === 'dotenv'
                ? '.env.local'
                : sidebarPreviewMode === 'powershell'
                ? 'rea-env.ps1'
                : 'rea-env.sh'
            }
            languageLabel={
              sidebarPreviewMode === 'json'
                ? 'Persisted Config Object'
                : sidebarPreviewMode === 'dotenv'
                ? 'Dotenv File'
                : sidebarPreviewMode === 'powershell'
                ? 'PowerShell Env'
                : 'POSIX Shell Env'
            }
            code={
              sidebarPreviewMode === 'json'
                ? JSON.stringify(
                    {
                      ...previewCorrection.normalized,
                      persistedAt: persisted.savedAt || 'Unsaved draft',
                      wizardCompleted: persisted.wizardCompleted,
                    },
                    null,
                    2
                  )
                : envExportBundle[sidebarPreviewMode]
            }
            maxHeightClass="max-h-[260px]"
          />

          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between pt-1">
            <span>Persistence Status</span>
            <span className="font-mono text-slate-700 dark:text-slate-300">
              {persisted.savedAt
                ? `Saved ${new Date(persisted.savedAt).toLocaleTimeString()}`
                : 'Not yet saved'}
            </span>
          </div>
        </aside>
      </div>
    </div>
  );
}
