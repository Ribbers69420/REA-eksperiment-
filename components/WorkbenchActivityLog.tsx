'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Play,
  Search,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { ReadinessStatus } from '@/lib/readiness-engine';
import {
  clearWorkbenchActivityLog,
  useWorkbenchActivityLog,
  type ActivityCategory,
  type ActivityOutcome,
  type WorkbenchActivityEntry,
} from '@/lib/workbench-activity-store';

function OutcomeIndicator({ outcome }: { outcome: ActivityOutcome }) {
  if (outcome === 'passed') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        Passed
      </span>
    );
  }
  if (outcome === 'warning') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        Partial
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700 dark:text-red-400 whitespace-nowrap">
      <XCircle className="w-3.5 h-3.5 shrink-0" />
      Failed
    </span>
  );
}

function DepStatusIndicator({ status }: { status: ReadinessStatus }) {
  if (status === 'ready') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
        <CheckCircle2 className="w-3 h-3 shrink-0" />
        Pass
      </span>
    );
  }
  if (status === 'warning') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
        <AlertTriangle className="w-3 h-3 shrink-0" />
        Warn
      </span>
    );
  }
  if (status === 'unsupported') {
    return (
      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
        N/A on OS
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-red-700 dark:text-red-400 whitespace-nowrap">
      <XCircle className="w-3 h-3 shrink-0" />
      Fail
    </span>
  );
}

const CATEGORY_LABELS: Record<ActivityCategory, string> = {
  validation: 'Validation Script',
  self_heal: 'Self-Heal',
  dependencies: 'Dependencies',
  setup_wizard: 'Setup Wizard',
  runtime: 'Runtime Monitor',
};

function formatTimeStamp(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString('en-GB', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }) + `.${String(d.getMilliseconds()).padStart(3, '0')}`;
  } catch {
    return iso;
  }
}

export function WorkbenchActivityLog({
  onRunValidationNow,
  onToast,
}: {
  onRunValidationNow?: () => void;
  onToast: (msg: string) => void;
}) {
  const entries = useWorkbenchActivityLog();
  const [outcomeFilter, setOutcomeFilter] = useState<'all' | ActivityOutcome>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ActivityCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      if (outcomeFilter !== 'all' && entry.outcome !== outcomeFilter) return false;
      if (categoryFilter !== 'all' && entry.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        entry.title.toLowerCase().includes(q) ||
        entry.summary.toLowerCase().includes(q) ||
        entry.output.toLowerCase().includes(q) ||
        entry.checks.some(
          (c) =>
            c.name.toLowerCase().includes(q) || c.detail.toLowerCase().includes(q)
        )
      );
    });
  }, [entries, outcomeFilter, categoryFilter, searchQuery]);

  const counts = useMemo(() => {
    return {
      total: entries.length,
      passed: entries.filter((e) => e.outcome === 'passed').length,
      warning: entries.filter((e) => e.outcome === 'warning').length,
      failed: entries.filter((e) => e.outcome === 'failed').length,
    };
  }, [entries]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopyEntry = async (entry: WorkbenchActivityEntry) => {
    try {
      await navigator.clipboard.writeText(
        `[${entry.timestamp}] ${entry.title} (${entry.outcome.toUpperCase()})\n${entry.output}`
      );
      onToast('Copied execution log entry to clipboard.');
    } catch {
      onToast('Clipboard unavailable in this browser context.');
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(entries, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rea-workbench-activity-log-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onToast(`Exported ${entries.length} activity log entries.`);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1.5 max-w-3xl">
          <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
            Execution Audit Trail · Dependency Check Indicators · Validation Transcripts
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
            Workbench Activity Log
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Live chronological log capturing cross-platform validation script executions, dependency
            install/verification checks, Setup Wizard persistence saves, and Self-Heal recoveries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onRunValidationNow && (
            <button
              type="button"
              onClick={onRunValidationNow}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              Run Validation Check
            </button>
          )}
          <button
            type="button"
            onClick={handleExportJson}
            disabled={entries.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => {
              clearWorkbenchActivityLog();
              onToast('Cleared Workbench Activity Log.');
            }}
            disabled={entries.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-red-50 dark:hover:bg-red-950/60 hover:text-red-700 dark:hover:text-red-300 hover:border-red-200 dark:hover:border-red-800/70 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear Log
          </button>
        </div>
      </div>

      {/* Summary Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Captured Executions</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {counts.total}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Passed Checks</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {counts.passed}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Partial / Warnings</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-1">
            {counts.warning}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Failed Checks</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-red-700 dark:text-red-400 mt-1">
            {counts.failed}
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
            {(['all', 'passed', 'warning', 'failed'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setOutcomeFilter(status)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors capitalize whitespace-nowrap ${
                  outcomeFilter === status
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {status === 'warning' ? 'Partial' : status}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter log by category"
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as 'all' | ActivityCategory)
            }
            className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-md text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="all">All Categories</option>
            <option value="validation">Validation Script</option>
            <option value="self_heal">Self-Heal</option>
            <option value="dependencies">Dependencies</option>
            <option value="setup_wizard">Setup Wizard</option>
            <option value="runtime">Runtime Monitor</option>
          </select>
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            aria-label="Search activity log"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search outputs, tools, paths..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white dark:focus:bg-slate-900"
          />
        </div>
      </div>

      {/* Log Stream */}
      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-10 text-center space-y-3">
          <Terminal className="w-6 h-6 text-slate-400 mx-auto" />
          <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
            {entries.length === 0
              ? 'No validation or self-heal executions recorded yet'
              : 'No log entries match your active filters'}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Run a cross-platform validation script, save environment paths in the Setup Wizard, or
            trigger a Self-Heal scan to capture timestamped output here.
          </p>
          {onRunValidationNow && entries.length === 0 && (
            <button
              type="button"
              onClick={onRunValidationNow}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors"
            >
              <Play className="w-3.5 h-3.5" />
              Run First Validation Script
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
          {filtered.map((entry, idx) => {
            const expanded = expandedIds[entry.id] ?? idx === 0;
            return (
              <div key={entry.id} className="p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => toggleExpand(entry.id)}
                    aria-expanded={expanded}
                    className="flex items-start gap-2.5 text-left min-w-0 flex-1"
                  >
                    {expanded ? (
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                          {formatTimeStamp(entry.timestamp)}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {entry.title}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {CATEGORY_LABELS[entry.category]}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                        {entry.summary}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-3 pl-6 sm:pl-0 shrink-0">
                    {typeof entry.score === 'number' && (
                      <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                        {entry.score}%
                      </span>
                    )}
                    <span className="font-mono text-[11px] tabular-nums text-slate-400">
                      {entry.durationMs}ms
                    </span>
                    <OutcomeIndicator outcome={entry.outcome} />
                  </div>
                </div>

                {expanded && (
                  <div className="pl-6 space-y-3 pt-1">
                    {entry.checks.length > 0 && (
                      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                              <th className="py-2 px-3">Dependency / Check</th>
                              <th className="py-2 px-3">Result</th>
                              <th className="py-2 px-3">Observed Output</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                            {entry.checks.map((chk, cIdx) => (
                              <tr key={`${entry.id}_${cIdx}`}>
                                <td className="py-2 px-3 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                  {chk.name}
                                </td>
                                <td className="py-2 px-3 whitespace-nowrap">
                                  <DepStatusIndicator status={chk.status} />
                                </td>
                                <td className="py-2 px-3 text-slate-600 dark:text-slate-400">{chk.detail}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Execution Transcript
                          {entry.hostLabel ? ` · ${entry.hostLabel}` : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyEntry(entry)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300"
                        >
                          <Copy className="w-3 h-3" />
                          Copy Output
                        </button>
                      </div>
                      <pre className="p-3 text-[11px] font-mono leading-relaxed text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto max-h-[240px]">
                        <code>{entry.output}</code>
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
