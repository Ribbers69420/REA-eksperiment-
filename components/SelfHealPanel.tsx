'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileCode2,
  Loader2,
  PackageCheck,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { ReadinessReport } from '@/lib/readiness-engine';
import type { SelfHealAction, SelfHealReport } from '@/lib/self-heal-engine';
import {
  getRawWorkbenchEnvConfigInput,
  saveWorkbenchEnvConfig,
  useWorkbenchEnvConfig,
} from '@/lib/workbench-env-store';
import { updateWin11BuilderState } from '@/lib/win11-local-store';
import { appendWorkbenchActivity } from '@/lib/workbench-activity-store';
import { CodeArtifactBox } from './CodeArtifactBox';

export interface AutonomousMaintenanceStatus {
  enabled: boolean;
  running: boolean;
  cycleCount: number;
  lastCheckedAt: string | null;
  totalRepairs: number;
  lastRepairNote: string | null;
}

export function SelfHealPanel({
  initialReport = null,
  maintenanceStatus,
  onToggleAutoMaintain,
  onRunMaintenanceNow,
  onReportUpdated,
  onReadinessUpdated,
  onConfigAutoCorrected,
  onToast,
}: {
  initialReport?: SelfHealReport | null;
  maintenanceStatus?: AutonomousMaintenanceStatus;
  onToggleAutoMaintain?: () => void;
  onRunMaintenanceNow?: () => void;
  onReportUpdated?: (report: SelfHealReport) => void;
  onReadinessUpdated?: (report: ReadinessReport) => void;
  onConfigAutoCorrected?: (skipReprobe?: boolean) => void;
  onToast: (msg: string) => void;
}) {
  const envConfig = useWorkbenchEnvConfig();
  const [localReport, setLocalReport] = useState<SelfHealReport | null>(null);
  const [runningAction, setRunningAction] = useState<SelfHealAction | null>(null);
  const [showUpdaterScript, setShowUpdaterScript] = useState(false);
  const [showDepList, setShowDepList] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onReportUpdatedRef = React.useRef(onReportUpdated);
  const onReadinessUpdatedRef = React.useRef(onReadinessUpdated);
  const managedExternally = Boolean(maintenanceStatus);

  const report =
    localReport && initialReport
      ? localReport.timestamp >= initialReport.timestamp
        ? localReport
        : initialReport
      : localReport ?? initialReport;

  const loading = !report;

  useEffect(() => {
    onReportUpdatedRef.current = onReportUpdated;
    onReadinessUpdatedRef.current = onReadinessUpdated;
  }, [onReportUpdated, onReadinessUpdated]);

  // Fallback standalone scan only when not driven by WorkbenchShell's autonomous guardian
  useEffect(() => {
    if (managedExternally || initialReport) return;
    let cancelled = false;
    fetch('/api/self-heal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'scan',
        envConfig: getRawWorkbenchEnvConfigInput() ?? {},
      }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Self-heal scan could not complete.');
        return (await res.json()) as SelfHealReport;
      })
      .then((data) => {
        if (cancelled) return;
        setLocalReport(data);
        onReportUpdatedRef.current?.(data);
        if (data.readinessReport) {
          onReadinessUpdatedRef.current?.(data.readinessReport);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Self-heal probe failed.');
      });
    return () => {
      cancelled = true;
    };
  }, [managedExternally, initialReport]);

  const executeAction = async (action: SelfHealAction) => {
    setError(null);
    setRunningAction(action);
    const started = performance.now();
    try {
      const rawEnv = getRawWorkbenchEnvConfigInput() ?? envConfig;
      const res = await fetch('/api/self-heal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          envConfig: rawEnv,
        }),
      });
      const data = (await res.json()) as SelfHealReport & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Self-heal action failed.');
      }
      const durationMs = Math.round(performance.now() - started);
      setLocalReport(data);
      onReportUpdatedRef.current?.(data);
      if (data.readinessReport) {
        onReadinessUpdatedRef.current?.(data.readinessReport);
      }

      // Apply normalized / resolved toolchain configuration back to client persistence when fixing
      if (action === 'auto_fix_config' || action === 'auto_heal_all') {
        const saved = saveWorkbenchEnvConfig(data.normalizedEnvConfig);
        updateWin11BuilderState({
          ...(saved.ghidraPath ? { ghidraDir: saved.ghidraPath } : {}),
          ...(saved.javaHome ? { javaHome: saved.javaHome } : {}),
          maxMem: saved.ghidraHeadlessMaxMem,
          startupTimeout: saved.reaStartupTimeoutMs,
          decompileTimeout: saved.reaDecompileTimeoutSec,
        });
        onConfigAutoCorrected?.(Boolean(data.readinessReport));
      }

      const category =
        action === 'verify_and_install_deps' ? 'dependencies' : 'self_heal';
      const titleMap: Record<SelfHealAction, string> = {
        scan: 'Self-Heal Diagnostic Scan',
        auto_fix_config: 'Auto-Corrected Environment Configuration',
        verify_and_install_deps: 'Verified & Reconciled Workspace Dependencies',
        auto_heal_all: 'Full Self-Heal & Dependency Auto-Update Run',
      };

      appendWorkbenchActivity({
        category,
        outcome:
          data.detectedCount === 0 && data.dependenciesMissing === 0
            ? 'passed'
            : data.dependenciesMissing > 0
            ? 'failed'
            : 'warning',
        title: titleMap[action],
        summary: `Health ${data.healthScore}% · ${data.fixedCount} verified/fixed · ${data.dependenciesHealthy}/${data.dependenciesTotal} packages installed (${data.packageManager}).`,
        durationMs,
        score: data.healthScore,
        checks: data.issues.map((issue) => ({
          name: issue.title,
          status:
            issue.status === 'fixed'
              ? 'ready'
              : issue.status === 'manual_required'
              ? 'warning'
              : 'missing',
          detail: issue.detectedSymptom,
        })),
        output: data.executionLog,
      });

      onToast(
        `${titleMap[action]} complete — Health: ${data.healthScore}% (${data.dependenciesHealthy}/${data.dependenciesTotal} deps verified).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Self-heal request failed.');
    } finally {
      setRunningAction(null);
    }
  };

  const formattedLastCheck = maintenanceStatus?.lastCheckedAt
    ? new Date(maintenanceStatus.lastCheckedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : 'Initializing...';

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800/80">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Autonomous Self-Heal Engine &amp; Dependency Auto-Updater
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Continuously monitors environment variables, managed Ghidra/JDK/Hopper paths, workspace packages, and npm <span className="font-mono">_npx</span> caches—remediating issues automatically in real time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => executeAction('scan')}
            disabled={Boolean(runningAction) || loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${runningAction === 'scan' ? 'animate-spin' : ''}`}
            />
            Scan Health
          </button>
          <button
            type="button"
            onClick={() => executeAction('verify_and_install_deps')}
            disabled={Boolean(runningAction) || loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
          >
            {runningAction === 'verify_and_install_deps' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <PackageCheck className="w-3.5 h-3.5" />
            )}
            Verify &amp; Install Deps
          </button>
          <button
            type="button"
            onClick={() => executeAction('auto_heal_all')}
            disabled={Boolean(runningAction) || loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
          >
            {runningAction === 'auto_heal_all' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Wrench className="w-3.5 h-3.5" />
            )}
            Auto-Detect &amp; Fix All
          </button>
        </div>
      </div>

      {/* Real-Time Autonomous Maintenance Guardian Banner */}
      {maintenanceStatus && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-3.5 py-2.5 rounded-md border border-emerald-200/80 dark:border-emerald-800/70 bg-emerald-50/50 dark:bg-emerald-950/40 text-xs">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-700 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  maintenanceStatus.enabled
                    ? 'bg-emerald-600 animate-pulse'
                    : 'bg-amber-500'
                }`}
              />
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
              Real-Time Auto-Maintain:{' '}
              <span className={maintenanceStatus.enabled ? 'text-emerald-800 dark:text-emerald-300' : 'text-amber-800 dark:text-amber-300'}>
                {maintenanceStatus.enabled ? 'Active (20s loop)' : 'Paused'}
              </span>
            </span>
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
              Cycle #{maintenanceStatus.cycleCount}
            </span>
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
              Last Check: {formattedLastCheck}
            </span>
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <span className="font-mono tabular-nums text-emerald-800 dark:text-emerald-300">
              {maintenanceStatus.totalRepairs} Auto-Repairs
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onRunMaintenanceNow && (
              <button
                type="button"
                onClick={onRunMaintenanceNow}
                disabled={maintenanceStatus.running}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 disabled:opacity-50 rounded transition-colors whitespace-nowrap"
              >
                <RefreshCw
                  className={`w-3 h-3 ${maintenanceStatus.running ? 'animate-spin' : ''}`}
                />
                Verify Now
              </button>
            )}
            {onToggleAutoMaintain && (
              <button
                type="button"
                onClick={onToggleAutoMaintain}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 rounded transition-colors whitespace-nowrap"
              >
                {maintenanceStatus.enabled ? (
                  <>
                    <Pause className="w-3 h-3" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="w-3 h-3" />
                    Resume
                  </>
                )}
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

      {loading || !report ? (
        <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-blue-700 dark:text-blue-400" />
          Running live self-detection &amp; dependency integrity audit...
        </div>
      ) : (
        <div className="space-y-4">
          {/* Metrics Row (unboxed quiet metadata with tabular numerals) */}
          <div className="flex flex-wrap items-center justify-between gap-4 py-2.5 px-3.5 rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-700 dark:text-slate-300">
              <span>
                Workbench Health:{' '}
                <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {report.healthScore}%
                </strong>
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span>
                Verified / Fixed:{' '}
                <strong className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  {report.fixedCount}
                </strong>
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span>
                Dependencies:{' '}
                <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {report.dependenciesHealthy}/{report.dependenciesTotal}
                </strong>{' '}
                <span className="text-slate-500 dark:text-slate-400">({report.packageManager})</span>
              </span>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowDepList((prev) => !prev)}
                className="text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 underline underline-offset-2"
              >
                {showDepList ? 'Hide Package Matrix' : 'Inspect Packages'}
              </button>
              <button
                type="button"
                onClick={() => setShowUpdaterScript((prev) => !prev)}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300"
              >
                <FileCode2 className="w-3.5 h-3.5" />
                {showUpdaterScript ? 'Hide Auto-Updater' : 'Host Auto-Updater Script'}
              </button>
            </div>
          </div>

          {/* Detected & Fixed Issues Table */}
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-400">
                  <th className="py-2.5 px-4">Diagnostic Check</th>
                  <th className="py-2.5 px-4">State</th>
                  <th className="py-2.5 px-4">Observation &amp; Remediation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {report.issues.map((issue) => (
                  <tr key={issue.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/60">
                    <td className="py-2.5 px-4 align-top">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{issue.title}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">
                        {issue.category.replace('_', ' ')}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 align-top whitespace-nowrap">
                      {issue.status === 'fixed' ? (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          Verified / Fixed
                        </span>
                      ) : issue.status === 'manual_required' ? (
                        <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          Host Setup
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-medium text-red-700 dark:text-red-400">
                          <XCircle className="w-3.5 h-3.5 shrink-0" />
                          Needs Fix
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 align-top space-y-0.5">
                      <div className="text-slate-700 dark:text-slate-300">{issue.detectedSymptom}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{issue.remediationNote}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {showDepList && (
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md max-h-[260px]">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  <tr>
                    <th className="py-2 px-3">Package</th>
                    <th className="py-2 px-3">Declared</th>
                    <th className="py-2 px-3">Installed</th>
                    <th className="py-2 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs font-mono">
                  {report.dependencies.map((dep) => (
                    <tr key={`${dep.section}_${dep.name}`}>
                      <td className="py-1.5 px-3 text-slate-900 dark:text-slate-100">{dep.name}</td>
                      <td className="py-1.5 px-3 text-slate-600 dark:text-slate-400">{dep.declaredRange}</td>
                      <td className="py-1.5 px-3 text-slate-700 dark:text-slate-300">
                        {dep.installedVersion || 'missing'}
                      </td>
                      <td className="py-1.5 px-3 font-sans">
                        {dep.status === 'installed' ? (
                          <span className="text-emerald-700 dark:text-emerald-400 font-medium">Installed</span>
                        ) : (
                          <span className="text-red-700 dark:text-red-400 font-medium">Missing</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {showUpdaterScript && (
            <CodeArtifactBox
              filename="rea-self-heal.mjs"
              languageLabel="Cross-Platform REA Self-Heal & Auto-Updater"
              code={report.autoUpdaterScript}
              maxHeightClass="max-h-[360px]"
            />
          )}
        </div>
      )}
    </section>
  );
}
