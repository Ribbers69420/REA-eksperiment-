'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileCode2,
  Loader2,
  PackageCheck,
  RefreshCw,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { SelfHealAction, SelfHealReport } from '@/lib/self-heal-engine';
import {
  getWorkbenchEnvConfigSnapshot,
  saveWorkbenchEnvConfig,
  useWorkbenchEnvConfig,
} from '@/lib/workbench-env-store';
import { appendWorkbenchActivity } from '@/lib/workbench-activity-store';
import { CodeArtifactBox } from './CodeArtifactBox';

export function SelfHealPanel({
  initialReport = null,
  onReportUpdated,
  onConfigAutoCorrected,
  onToast,
}: {
  initialReport?: SelfHealReport | null;
  onReportUpdated?: (report: SelfHealReport) => void;
  onConfigAutoCorrected?: () => void;
  onToast: (msg: string) => void;
}) {
  const envConfig = useWorkbenchEnvConfig();
  const [report, setReport] = useState<SelfHealReport | null>(initialReport);
  const [loading, setLoading] = useState(!initialReport);
  const [runningAction, setRunningAction] = useState<SelfHealAction | null>(null);
  const [showUpdaterScript, setShowUpdaterScript] = useState(false);
  const [showDepList, setShowDepList] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onReportUpdatedRef = React.useRef(onReportUpdated);
  const hasInitialReportRef = React.useRef(Boolean(initialReport));

  useEffect(() => {
    onReportUpdatedRef.current = onReportUpdated;
  }, [onReportUpdated]);

  // Initial automated self-detection scan on mount using live persisted config (skipped when cached)
  useEffect(() => {
    if (hasInitialReportRef.current) return;
    let cancelled = false;
    fetch('/api/self-heal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'scan',
        envConfig: getWorkbenchEnvConfigSnapshot(),
      }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Self-heal scan could not complete.');
        return (await res.json()) as SelfHealReport;
      })
      .then((data) => {
        if (cancelled) return;
        setReport(data);
        onReportUpdatedRef.current?.(data);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Self-heal probe failed.');
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const executeAction = async (action: SelfHealAction) => {
    setError(null);
    setRunningAction(action);
    const started = performance.now();
    try {
      const res = await fetch('/api/self-heal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          envConfig,
        }),
      });
      const data = (await res.json()) as SelfHealReport & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Self-heal action failed.');
      }
      const durationMs = Math.round(performance.now() - started);
      setReport(data);
      onReportUpdatedRef.current?.(data);

      // Apply normalized auto-corrections back to local storage persistence when fixing
      if (
        (action === 'auto_fix_config' || action === 'auto_heal_all') &&
        data.configCorrections.length > 0
      ) {
        saveWorkbenchEnvConfig(data.normalizedEnvConfig);
        onConfigAutoCorrected?.();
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

  return (
    <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-blue-700 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900">
              Self-Heal Engine &amp; Dependency Auto-Updater
            </h2>
          </div>
          <p className="text-xs text-slate-600">
            Automatically detects runtime warnings, configuration anomalies, and missing packages,
            applies safe repairs, and generates the host REA auto-updater script.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => executeAction('scan')}
            disabled={Boolean(runningAction) || loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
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
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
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

      {error && (
        <div
          role="alert"
          className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-md"
        >
          {error}
        </div>
      )}

      {loading || !report ? (
        <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
          Running live self-detection &amp; dependency integrity audit...
        </div>
      ) : (
        <div className="space-y-4">
          {/* Metrics Row (unboxed quiet metadata with tabular numerals) */}
          <div className="flex flex-wrap items-center justify-between gap-4 py-2.5 px-3.5 rounded-md bg-slate-50 border border-slate-200 text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-700">
              <span>
                Workbench Health:{' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {report.healthScore}%
                </strong>
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span>
                Verified / Fixed:{' '}
                <strong className="font-mono tabular-nums text-emerald-700">
                  {report.fixedCount}
                </strong>
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span>
                Dependencies:{' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {report.dependenciesHealthy}/{report.dependenciesTotal}
                </strong>{' '}
                <span className="text-slate-500">({report.packageManager})</span>
              </span>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowDepList((prev) => !prev)}
                className="text-xs font-medium text-slate-700 hover:text-slate-900 underline underline-offset-2"
              >
                {showDepList ? 'Hide Package Matrix' : 'Inspect Packages'}
              </button>
              <button
                type="button"
                onClick={() => setShowUpdaterScript((prev) => !prev)}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
              >
                <FileCode2 className="w-3.5 h-3.5" />
                {showUpdaterScript ? 'Hide Auto-Updater' : 'Host Auto-Updater Script'}
              </button>
            </div>
          </div>

          {/* Detected & Fixed Issues Table */}
          <div className="overflow-x-auto border border-slate-200 rounded-md">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Diagnostic Check</th>
                  <th className="py-2.5 px-4">State</th>
                  <th className="py-2.5 px-4">Observation &amp; Remediation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {report.issues.map((issue) => (
                  <tr key={issue.id} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-4 align-top">
                      <div className="font-medium text-slate-900">{issue.title}</div>
                      <div className="text-[11px] text-slate-500 capitalize">
                        {issue.category.replace('_', ' ')}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 align-top whitespace-nowrap">
                      {issue.status === 'fixed' ? (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          Verified / Fixed
                        </span>
                      ) : issue.status === 'manual_required' ? (
                        <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          Host Setup
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-medium text-red-700">
                          <XCircle className="w-3.5 h-3.5 shrink-0" />
                          Needs Fix
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 align-top space-y-0.5">
                      <div className="text-slate-700">{issue.detectedSymptom}</div>
                      <div className="text-[11px] text-slate-500">{issue.remediationNote}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {showDepList && (
            <div className="overflow-x-auto border border-slate-200 rounded-md max-h-[260px]">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <tr>
                    <th className="py-2 px-3">Package</th>
                    <th className="py-2 px-3">Declared</th>
                    <th className="py-2 px-3">Installed</th>
                    <th className="py-2 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs font-mono">
                  {report.dependencies.map((dep) => (
                    <tr key={`${dep.section}_${dep.name}`}>
                      <td className="py-1.5 px-3 text-slate-900">{dep.name}</td>
                      <td className="py-1.5 px-3 text-slate-600">{dep.declaredRange}</td>
                      <td className="py-1.5 px-3 text-slate-700">
                        {dep.installedVersion || 'missing'}
                      </td>
                      <td className="py-1.5 px-3 font-sans">
                        {dep.status === 'installed' ? (
                          <span className="text-emerald-700 font-medium">Installed</span>
                        ) : (
                          <span className="text-red-700 font-medium">Missing</span>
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
