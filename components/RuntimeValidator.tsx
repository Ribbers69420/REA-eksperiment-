'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  HardDrive,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Wand2,
  XCircle,
} from 'lucide-react';
import type { AttestationState } from '@/lib/readiness-engine';
import type {
  RuntimeEnvCheckItem,
  RuntimeValidationReport,
} from '@/lib/runtime-validator';
import { useWorkbenchEnvConfig } from '@/lib/workbench-env-store';
import { appendWorkbenchActivity } from '@/lib/workbench-activity-store';

type TierFilter = 'all' | 'mandatory' | 'tuning';

function EnvAttestationBadge({ state }: { state: AttestationState }) {
  switch (state) {
    case 'functionally_verified':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70 whitespace-nowrap">
          <CheckCircle2 className="w-3 h-3 shrink-0" />
          Functionally Verified
        </span>
      );
    case 'found':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70 whitespace-nowrap">
          <AlertTriangle className="w-3 h-3 shrink-0" />
          Found on Disk
        </span>
      );
    case 'configured':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800/70 whitespace-nowrap">
          Configured
        </span>
      );
    case 'not_applicable':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 whitespace-nowrap">
          Not Applicable
        </span>
      );
    case 'failed':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300 border-red-200 dark:border-red-800/70 whitespace-nowrap">
          <XCircle className="w-3 h-3 shrink-0" />
          Failed
        </span>
      );
    case 'missing':
    default:
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 whitespace-nowrap">
          <XCircle className="w-3 h-3 shrink-0 text-slate-500" />
          Missing
        </span>
      );
  }
}

function TierTag({ tier, envKey }: { tier: RuntimeEnvCheckItem['tier']; envKey?: string }) {
  if (tier === 'mandatory') {
    const isNativeBridge = envKey === 'GHIDRA_INSTALL_DIR' || envKey === 'JAVA_HOME';
    return (
      <span
        className={`inline-flex items-center px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide rounded border ${
          isNativeBridge
            ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/80'
            : 'bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800/80'
        }`}
      >
        {isNativeBridge ? 'Native Bridge' : 'Core Runtime'}
      </span>
    );
  }
  if (tier === 'security') {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800">
        Secret Key
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide rounded bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800">
      Runtime
    </span>
  );
}

export function RuntimeValidator({
  mode = 'full',
  onOpenFullValidator,
  onOpenSetupWizard,
  onToast,
}: {
  mode?: 'full' | 'embedded';
  onOpenFullValidator?: () => void;
  onOpenSetupWizard?: () => void;
  onToast?: (msg: string) => void;
}) {
  const workbenchEnv = useWorkbenchEnvConfig();
  const [report, setReport] = useState<RuntimeValidationReport | null>(null);
  const [scanning, setScanning] = useState(false);
  const [hydrating, setHydrating] = useState(false);
  const [liveWatch, setLiveWatch] = useState(false);
  const [scanCount, setScanCount] = useState(0);
  const [tierFilter, setTierFilter] = useState<TierFilter>('all');
  const [error, setError] = useState<string | null>(null);
  const inFlightRef = useRef(false);

  const runProcessEnvScan = useCallback(async (manual = false) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setScanning(true);
    if (manual) setError(null);
    try {
      const res = await fetch('/api/runtime-env', { cache: 'no-store' });
      const data = (await res.json()) as RuntimeValidationReport & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Could not scan server process.env.');
      }
      setReport(data);
      setScanCount((prev) => prev + 1);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Live process.env scan failed.');
    } finally {
      setScanning(false);
      inFlightRef.current = false;
    }
  }, []);

  // Initial strictly read-only scan on mount and whenever persisted workbenchEnv changes
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void runProcessEnvScan(false);
    }, 0);
    return () => {
      window.clearTimeout(timer);
    };
  }, [runProcessEnvScan, workbenchEnv.savedAt]);

  // Optional read-only 5-second live polling loop when user enables Live Watch
  useEffect(() => {
    if (!liveWatch) return;
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void runProcessEnvScan(false);
      }
    }, 5000);
    return () => {
      window.clearInterval(intervalId);
    };
  }, [liveWatch, runProcessEnvScan]);

  const handleSyncProcessEnv = async () => {
    setHydrating(true);
    setError(null);
    const started = performance.now();
    try {
      const res = await fetch('/api/runtime-env', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'strip_java_conflicts' }),
      });
      const data = (await res.json()) as RuntimeValidationReport & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to validate server process.env.');
      }
      setReport(data);
      setScanCount((prev) => prev + 1);
      appendWorkbenchActivity({
        category: 'validation',
        outcome:
          data.overallStatus === 'ready'
            ? 'passed'
            : data.overallStatus === 'degraded'
            ? 'warning'
            : 'failed',
        title: 'RuntimeValidator process.env Sync & Disk Verification',
        summary: `Mandatory paths ${data.mandatoryPassed}/${data.mandatoryTotal} verified · Overall process.env readiness ${data.readinessPercent}%.`,
        durationMs: Math.round(performance.now() - started),
        hostLabel: `${data.platform}/${data.arch}`,
        score: data.readinessPercent,
        checks: data.entries.map((entry) => ({
          name: entry.key,
          status:
            entry.status === 'valid'
              ? 'ready'
              : entry.status === 'warning'
              ? 'warning'
              : entry.status === 'unsupported'
              ? 'unsupported'
              : 'missing',
          detail: entry.detail,
        })),
        output: data.entries
          .map((e) => `[${e.status.toUpperCase()}] ${e.key}=${e.displayValue} (${e.source})`)
          .join('\n'),
      });
      onToast?.(
        `Synchronized process.env — ${data.mandatoryPassed}/${data.mandatoryTotal} mandatory paths verified (${data.readinessPercent}%).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sync process.env.');
    } finally {
      setHydrating(false);
    }
  };

  const visibleEntries = useMemo(() => {
    if (!report) return [];
    if (mode === 'embedded') {
      return report.entries.filter(
        (e) => e.tier === 'mandatory' || e.key === 'HOPPER_PATH' || e.key === 'GEMINI_API_KEY'
      );
    }
    if (tierFilter === 'mandatory') {
      return report.entries.filter((e) => e.tier === 'mandatory');
    }
    if (tierFilter === 'tuning') {
      return report.entries.filter((e) => e.tier !== 'mandatory');
    }
    return report.entries;
  }, [report, mode, tierFilter]);

  const formattedLastScan = report
    ? new Date(report.timestamp).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : 'Scanning...';

  const hasExplicitFailedEntry = report?.entries.some((e) => e.attestationState === 'failed') ?? false;
  const nodeRuntimeVerified =
    report?.entries.find((e) => e.key === 'NODE_RUNTIME')?.attestationState === 'functionally_verified';

  const overallBadge = !report ? null : report.overallStatus === 'ready' ? (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded border bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70 whitespace-nowrap">
      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
      Environment Ready
    </span>
  ) : !hasExplicitFailedEntry && nodeRuntimeVerified ? (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded border bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70 whitespace-nowrap">
      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
      Core Verified · Native Bridges Unset
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded border bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300 border-red-200 dark:border-red-800/70 whitespace-nowrap">
      <XCircle className="w-3.5 h-3.5 shrink-0" />
      Invalid / Failed Paths
    </span>
  );

  return (
    <div className={mode === 'full' ? 'space-y-6' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4'}>
      {/* Header */}
      {mode === 'full' ? (
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div className="space-y-1.5 max-w-3xl">
            <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
              Live Server process.env Scanner · Mandatory Path &amp; Binary Verification
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
              Runtime Environment Validator
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Continuously scans server <span className="font-mono">process.env</span> for mandatory toolchain paths (
              <span className="font-mono">GHIDRA_INSTALL_DIR</span>, <span className="font-mono">JAVA_HOME</span>, Node.js LTS) and runtime tuning variables, verifying executables directly on disk in real time.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenSetupWizard && (
              <button
                type="button"
                onClick={onOpenSetupWizard}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 rounded-md transition-colors whitespace-nowrap"
              >
                <Wand2 className="w-3.5 h-3.5" />
                Setup Wizard
              </button>
            )}
            <button
              type="button"
              onClick={() => void runProcessEnvScan(true)}
              disabled={scanning || hydrating}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
              Scan process.env
            </button>
            <button
              type="button"
              onClick={() => void handleSyncProcessEnv()}
              disabled={hydrating}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
            >
              {hydrating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5" />
              )}
              Strip JVM Conflicts &amp; Re-Scan
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3.5 border-b border-slate-100 dark:border-slate-800/80">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <Terminal className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Read-Only <span className="font-mono">process.env</span> Runtime Validator
              </h2>
              {overallBadge}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Read-only server scan of <span className="font-mono">GHIDRA_INSTALL_DIR</span>,{' '}
              <span className="font-mono">JAVA_HOME</span>, and runtime binaries with echo-stub detection.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLiveWatch((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 rounded-md transition-colors whitespace-nowrap"
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  liveWatch ? 'bg-emerald-600 animate-pulse' : 'bg-slate-400'
                }`}
              />
              {liveWatch ? 'Live (5s)' : 'Manual'}
            </button>
            <button
              type="button"
              onClick={() => void runProcessEnvScan(true)}
              disabled={scanning || hydrating}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
              Scan Now
            </button>
            {onOpenFullValidator && (
              <button
                type="button"
                onClick={onOpenFullValidator}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded-md transition-colors whitespace-nowrap"
              >
                Full Scanner
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="p-3 text-xs text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 rounded-md"
        >
          {error}
        </div>
      )}

      {!report ? (
        <div className="py-8 flex items-center justify-center gap-2.5 text-sm text-slate-600 dark:text-slate-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
          <Loader2 className="w-4 h-4 animate-spin text-blue-700 dark:text-blue-400" />
          <span>Scanning server process.env and verifying mandatory paths...</span>
        </div>
      ) : (
        <>
          {/* Summary Metrics Strip */}
          {mode === 'full' ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    process.env Readiness
                  </span>
                  {overallBadge}
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {report.readinessPercent}%
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {report.totalPassed}/{report.totalApplicable} variables verified
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Measured Host <span className="font-mono text-slate-800 dark:text-slate-200">{report.measuredHost}</span> · Node{' '}
                  <span className="font-mono">v{report.nodeVersion}</span>
                </p>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400">
                  <HardDrive className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                  <span>Mandatory Paths Status</span>
                </div>
                <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {report.mandatoryPassed} / {report.mandatoryTotal} Verified
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                  {report.entries
                    .filter((e) => e.tier === 'mandatory')
                    .map((m) => (
                      <span
                        key={m.key}
                        className={`px-1.5 py-0.5 rounded border ${
                          m.attestationState === 'functionally_verified'
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70'
                            : m.attestationState === 'found'
                            ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70'
                            : 'bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300 border-red-200 dark:border-red-800/70'
                        }`}
                      >
                        {m.key}
                      </span>
                    ))}
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                    <Activity className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                    Read-Only Poll Monitor
                  </span>
                  <button
                    type="button"
                    onClick={() => setLiveWatch((prev) => !prev)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded transition-colors"
                  >
                    {liveWatch ? (
                      <>
                        <Pause className="w-3 h-3" />
                        Pause
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3" />
                        Watch
                      </>
                    )}
                  </button>
                </div>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      liveWatch ? 'bg-emerald-600 animate-pulse' : 'bg-slate-400'
                    }`}
                  />
                  <span>{liveWatch ? 'Active · 5s Read-Only Scan' : 'Manual Read-Only Scan'}</span>
                </div>
                <p className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                  Scan #{scanCount} · Last: {formattedLastScan} · Uptime {report.uptimeSeconds}s
                </p>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 text-xs">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-700 dark:text-slate-300">
                <span>
                  Measured Host:{' '}
                  <strong className="font-mono text-slate-900 dark:text-slate-100">
                    {report.measuredHost}
                  </strong>
                </span>
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <span>
                  Mandatory Paths:{' '}
                  <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {report.mandatoryPassed}/{report.mandatoryTotal}
                  </strong>
                </span>
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                  Scan #{scanCount} · {formattedLastScan}
                </span>
              </div>
              <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                JVM Conflicts:{' '}
                <strong
                  className={
                    report.ambientConflicts.length === 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                  }
                >
                  {report.ambientConflicts.length === 0
                    ? 'None'
                    : report.ambientConflicts.join(', ')}
                </strong>
              </span>
            </div>
          )}

          {/* Ambient JVM Conflict Warning Banner (only shown if conflicts exist) */}
          {report.ambientConflicts.length > 0 && (
            <div className="p-3.5 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
              <div className="flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Detected ambient JVM environment override(s):{' '}
                  <strong className="font-mono">{report.ambientConflicts.join(', ')}</strong>. These can override Ghidra headless heap settings.
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleSyncProcessEnv()}
                className="px-2.5 py-1 text-xs font-medium text-amber-950 dark:text-amber-200 bg-amber-100 dark:bg-amber-950/70 hover:bg-amber-200 dark:hover:bg-amber-900/60 rounded transition-colors whitespace-nowrap shrink-0"
              >
                Strip Conflicts
              </button>
            </div>
          )}

          {/* Live process.env Table */}
          <section className={mode === 'full' ? 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden' : 'border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden'}>
            {mode === 'full' && (
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Server <span className="font-mono">process.env</span> Inspection Matrix
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Read-only inspection of Node.js server <span className="font-mono">process.env</span>; secrets remain masked and unverified until tested.
                  </p>
                </div>

                <div className="inline-flex bg-slate-100 dark:bg-slate-800 p-0.5 rounded-md border border-slate-200 dark:border-slate-800 shrink-0">
                  {(
                    [
                      { id: 'all', label: `All (${report.entries.length})` },
                      {
                        id: 'mandatory',
                        label: `Mandatory (${report.mandatoryTotal})`,
                      },
                      {
                        id: 'tuning',
                        label: `Tuning & Security (${report.entries.length - report.mandatoryTotal})`,
                      },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setTierFilter(tab.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                        tierFilter === tab.id
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-400">
                    <th className="py-2.5 px-4">Environment Variable</th>
                    <th className="py-2.5 px-4">Attestation</th>
                    <th className="py-2.5 px-4">Probe / Source</th>
                    <th className="py-2.5 px-4">Resolved Value &amp; Observed Output</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {visibleEntries.map((entry) => (
                    <tr key={entry.key} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/60">
                      <td className="py-3 px-4 align-top space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {entry.key}
                          </span>
                          <TierTag tier={entry.tier} envKey={entry.key} />
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{entry.label}</div>
                      </td>
                      <td className="py-3 px-4 align-top">
                        <EnvAttestationBadge state={entry.attestationState} />
                      </td>
                      <td className="py-3 px-4 align-top space-y-1 whitespace-nowrap">
                        <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                          {entry.source}
                        </div>
                        <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                          {entry.probeType}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top space-y-1">
                        <div className="font-mono text-slate-800 dark:text-slate-200 break-all">
                          {entry.displayValue}
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                          {entry.observedOutput}
                        </div>
                        {entry.attestationState !== 'functionally_verified' &&
                          entry.attestationState !== 'not_applicable' && (
                            <div className="text-[11px] text-blue-700 dark:text-blue-400 font-medium">
                              Action: {entry.fixHint}
                            </div>
                          )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
