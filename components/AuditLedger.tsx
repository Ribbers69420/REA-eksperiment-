'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookMarked,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  FileCode2,
  FileJson,
  FileText,
  FlaskConical,
  Loader2,
  RefreshCw,
  ShieldCheck,
  SkipForward,
  Terminal,
  XCircle,
} from 'lucide-react';
import {
  exportAuditBundleHtml,
  exportAuditBundleJson,
  exportAuditBundleMarkdown,
  type CanonicalAuditBundle,
  type EngineeringLifecycleState,
} from '@/lib/audit-ledger';
import { SCIENTIFIC_CLAIM_LADDER, type ScientificClaimTier } from '@/lib/weight-space-lab';

type LedgerSubTab = 'track_a' | 'track_b' | 'experiments' | 'sources';

interface AuditLedgerApiResponse {
  bundle: CanonicalAuditBundle;
  canonicalSha256: string;
  corpusCounts: {
    upstreamTagGuides: number;
    extendedCatalogGuides: number;
    sharedGuides: number;
    upstreamTagOnlyGuides: number;
    extendedOnlyGuides: number;
    guideUnionTotal: number;
    managedSkills: number;
    rootDocs: number;
    totalReconciledPaths: number;
  };
  corpusManifestSha256: string;
  desktopSecurityChecklist: {
    id: string;
    control: string;
    enforced: boolean;
    detail: string;
  }[];
}

interface AuditLedgerProps {
  onToast: (message: string) => void;
}

const LIFECYCLE_BADGE: Record<EngineeringLifecycleState, string> = {
  HOST_VERIFIED:
    'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  INTEGRATION_TESTED:
    'bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800',
  UNIT_TESTED:
    'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
  IMPLEMENTED:
    'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700',
  PLANNED:
    'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800',
  BLOCKED:
    'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  FAILED:
    'bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-300 border-red-200 dark:border-red-800',
  SUPERSEDED:
    'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700',
};

export function AuditLedger({ onToast }: AuditLedgerProps) {
  const [subTab, setSubTab] = useState<LedgerSubTab>('track_a');
  const [data, setData] = useState<AuditLedgerApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [claimFilter, setClaimFilter] = useState<ScientificClaimTier | 'all'>('all');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const fetchLedger = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/audit-ledger', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`Audit ledger request failed (HTTP ${res.status}).`);
      }
      const parsed = (await res.json()) as AuditLedgerApiResponse;
      setData(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load audit ledger.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/audit-ledger', { cache: 'no-store' });
        if (!res.ok) {
          throw new Error(`Audit ledger request failed (HTTP ${res.status}).`);
        }
        const parsed = (await res.json()) as AuditLedgerApiResponse;
        if (active) {
          setData(parsed);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load audit ledger.');
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const exports = useMemo(() => {
    if (!data) return null;
    const { jsonText, canonicalSha256 } = exportAuditBundleJson(data.bundle);
    const mdText = exportAuditBundleMarkdown(data.bundle, canonicalSha256);
    const htmlText = exportAuditBundleHtml(data.bundle, canonicalSha256);
    return { jsonText, canonicalSha256, mdText, htmlText };
  }, [data]);

  const filteredExperiments = useMemo(() => {
    if (!data) return [];
    if (claimFilter === 'all') return data.bundle.experimentRegistry;
    return data.bundle.experimentRegistry.filter((e) => e.claimTier === claimFilter);
  }, [data, claimFilter]);

  const triggerDownload = (fileName: string, content: string, mimeType: string) => {
    try {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onToast(`Exported ${fileName}.`);
    } catch {
      onToast('Download unavailable in this browser context.');
    }
  };

  const handleCopy = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onToast(`Copied ${label} to clipboard.`);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onToast('Clipboard unavailable — use download export instead.');
    }
  };

  if (loading && !data) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-sm text-slate-600 dark:text-slate-400">
        <Loader2 className="w-4 h-4 animate-spin" />
        Loading Dual-Track Audit &amp; Milestone Ledger...
      </div>
    );
  }

  if (error || !data || !exports) {
    return (
      <div
        role="alert"
        className="p-5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-lg text-sm text-red-800 dark:text-red-300 space-y-3"
      >
        <div className="font-semibold">Could not load Dual-Track Audit Ledger</div>
        <p className="text-xs">{error ?? 'Unexpected empty response.'}</p>
        <button
          type="button"
          onClick={() => void fetchLedger()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-red-300 dark:border-red-700 rounded-md"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Retry
        </button>
      </div>
    );
  }

  const liveReport = data.bundle.trackA_liveHostReport;

  return (
    <div className="space-y-6">
      {/* Header & Export Bar */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1.5 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium text-blue-700 dark:text-blue-400">
              Dual-Track Verification &amp; Provenance Bus
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Commit {data.bundle.baselineCommitSha.slice(0, 12)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Manifest SHA-256 {exports.canonicalSha256.slice(0, 14)}…
            </span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
            Dual-Track Audit &amp; Milestone Ledger
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Separates live measured host verification proofs (Track A) from engineering milestone lifecycle &amp; 6-Axis Definition of Done (Track B). Markdown and standalone HTML dossiers reference the external canonical JSON manifest SHA-256 without circular self-hashes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              triggerDownload('rea-audit-manifest.json', exports.jsonText, 'application/json')
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap"
          >
            <FileJson className="w-3.5 h-3.5" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() =>
              triggerDownload('rea-audit-dossier.md', exports.mdText, 'text/markdown')
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            Export Markdown
          </button>
          <button
            type="button"
            onClick={() =>
              triggerDownload('rea-audit-dossier.html', exports.htmlText, 'text/html')
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export HTML
          </button>
          <button
            type="button"
            onClick={() => void fetchLedger()}
            aria-label="Refresh audit ledger"
            className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Quantitative Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Track A Live Host Proofs</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {liveReport
              ? `${liveReport.summary.passed}P / ${liveReport.summary.failed}F / ${liveReport.summary.skipped}S`
              : 'Not Run'}
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-400">
            {liveReport
              ? `${liveReport.persistedArtifacts?.length ?? 0} persisted external artifact(s)`
              : 'Run npm run test:verify'}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Track B Ledger Entries</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {data.bundle.trackB_engineeringLedger.length}
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-400">
            M1 through M2.6 + Deferred Post-M2
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Reconciled REA Corpus</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {data.corpusCounts.guideUnionTotal} Guides
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-400">
            {data.corpusCounts.sharedGuides} shared · {data.corpusCounts.upstreamTagOnlyGuides} tag-only · {data.corpusCounts.extendedOnlyGuides} extended
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Research &amp; Experiment Registry</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {data.bundle.experimentRegistry.length} / {data.bundle.researchSourceRegistry.length}
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-400">
            Experiments tracked · Pinned papers/specs
          </div>
        </div>
      </div>

      {/* Segmented Control */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg w-fit max-w-full">
        {(
          [
            { id: 'track_a', label: 'Track A: Live Host Proofs', icon: ShieldCheck },
            { id: 'track_b', label: 'Track B: Milestone Ledger (6-Axis)', icon: ClipboardCheck },
            { id: 'experiments', label: `Experiment Registry (${data.bundle.experimentRegistry.length})`, icon: FlaskConical },
            { id: 'sources', label: `Research Sources (${data.bundle.researchSourceRegistry.length}) & Security`, icon: BookMarked },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TRACK A: LIVE MEASURED HOST PROOFS */}
      {subTab === 'track_a' && (
        <div className="space-y-5">
          {data.bundle.trackA_isHistoricalSnapshot && (
            <div
              role="status"
              className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold">Historical Verification Snapshot:</span> The on-disk{' '}
                <span className="font-mono">verification-report.json</span> is older than 15 minutes. Re-run{' '}
                <span className="font-mono">npm run test:verify &amp;&amp; npm run verify:manifest</span> to capture a fresh attestation run.
              </div>
            </div>
          )}

          {/* Independent Verifier CLI Command Strip */}
          <div className="p-4 rounded-lg bg-slate-900 dark:bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
                <Terminal className="w-3.5 h-3.5 text-blue-400" />
                Standalone Independent Verifier CLI (Zero UI / Zero Gemini / Zero Firebase)
              </div>
              <pre className="text-xs font-mono text-emerald-300 overflow-x-auto">
                <code>npm run test:verify &amp;&amp; npm run verify:manifest</code>
              </pre>
            </div>
            <button
              type="button"
              onClick={() =>
                void handleCopy(
                  'verify_cli',
                  'npm run test:verify && npm run verify:manifest',
                  'independent verifier command'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-100 bg-slate-800 hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              {copiedKey === 'verify_cli' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              Copy CLI
            </button>
          </div>

          {!liveReport ? (
            <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-sm text-slate-600 dark:text-slate-400">
              No <span className="font-mono">verification-report.json</span> found on disk. Execute{' '}
              <span className="font-mono">npm run test:verify</span> to generate live host proofs.
            </div>
          ) : (
            <>
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Measured Host Verification Run ({liveReport.schema})
                    </h2>
                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      Host: {liveReport.measuredHost.platform}/{liveReport.measuredHost.arch} · Node {liveReport.measuredHost.nodeVersion} · Completed {liveReport.completedAt}
                      {liveReport.runId ? ` · ${liveReport.runId}` : ''}
                    </p>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    Readiness: {liveReport.hostReadinessScore}% ({liveReport.hostReadinessStatus})
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                        <th className="py-2.5 px-4 font-medium">Status</th>
                        <th className="py-2.5 px-4 font-medium">Check</th>
                        <th className="py-2.5 px-4 font-medium">Measured Outcome &amp; Evidence</th>
                        <th className="py-2.5 px-4 font-medium">Artifact / Digest</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {liveReport.items.map((item) => (
                        <tr
                          key={item.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 align-top"
                        >
                          <td className="py-3 px-4 whitespace-nowrap">
                            {item.status === 'passed' ? (
                              <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                PASSED
                              </span>
                            ) : item.status === 'failed' ? (
                              <span className="inline-flex items-center gap-1 font-medium text-red-700 dark:text-red-400">
                                <XCircle className="w-3.5 h-3.5" />
                                FAILED
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                                <SkipForward className="w-3.5 h-3.5" />
                                SKIPPED
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-900 dark:text-slate-100">
                              {item.label}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              {item.id}
                              {typeof item.durationMs === 'number' ? ` · ${item.durationMs} ms` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-700 dark:text-slate-300 leading-relaxed">
                            {item.reason}
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {item.outputArtifactPath ? (
                              <div>{item.outputArtifactPath.split('/').pop()}</div>
                            ) : null}
                            {item.outputSha256 ? (
                              <div title={item.outputSha256}>
                                sha256:{item.outputSha256.slice(0, 14)}…
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Persisted External Artifacts */}
              {liveReport.persistedArtifacts && liveReport.persistedArtifacts.length > 0 && (
                <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <FileCode2 className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Persisted External Verification Artifacts ({liveReport.persistedArtifacts.length})
                      </h3>
                    </div>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Independently verified on disk by scripts/verify-manifest.ts
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                          <th className="py-2 px-4 font-medium">Artifact Path</th>
                          <th className="py-2 px-4 font-medium">Bytes</th>
                          <th className="py-2 px-4 font-medium">SHA-256 Digest</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono text-[11px]">
                        {liveReport.persistedArtifacts.map((art) => (
                          <tr key={art.id}>
                            <td className="py-2.5 px-4 text-slate-900 dark:text-slate-100">
                              {art.relativePath}
                            </td>
                            <td className="py-2.5 px-4 tabular-nums text-slate-700 dark:text-slate-300">
                              {art.byteLength.toLocaleString()}
                            </td>
                            <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400 break-all">
                              {art.sha256}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      )}

      {/* TRACK B: 8-STATE ENGINEERING LIFECYCLE & 6-AXIS DOD */}
      {subTab === 'track_b' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              End-to-End Milestone Ledger (8-State Lifecycle · 6-Axis Definition of Done)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Every milestone deliverable records Implemented, Executed, Measured, CLI Verification, Reproducible Anchor, and Honest Limitations.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                  <th className="py-2.5 px-4 font-medium">Phase &amp; State</th>
                  <th className="py-2.5 px-4 font-medium">Deliverable &amp; Audit Origin</th>
                  <th className="py-2.5 px-4 font-medium">Measured &amp; Reproducible Anchor</th>
                  <th className="py-2.5 px-4 font-medium">Explicit Limitations</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {data.bundle.trackB_engineeringLedger.map((entry) => (
                  <tr
                    key={entry.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 align-top"
                  >
                    <td className="py-3 px-4 whitespace-nowrap space-y-1.5">
                      <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {entry.id}
                      </div>
                      <span
                        className={`inline-block px-2 py-0.5 text-[10px] font-mono font-medium rounded border ${LIFECYCLE_BADGE[entry.lifecycleState]}`}
                      >
                        {entry.lifecycleState}
                      </span>
                    </td>
                    <td className="py-3 px-4 space-y-1">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {entry.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Origin: {entry.auditFindingRef}
                      </div>
                      <div className="font-mono text-[11px] text-blue-700 dark:text-blue-400">
                        {entry.verificationArtifact}
                      </div>
                    </td>
                    <td className="py-3 px-4 space-y-1">
                      <div className="text-slate-800 dark:text-slate-200">
                        {entry.sixAxis.measured}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        Anchor: {entry.sixAxis.reproducibleAnchor}
                      </div>
                      <div className="flex flex-wrap gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                        <span>Impl: {entry.sixAxis.implemented ? 'Yes' : 'No'}</span>
                        <span>·</span>
                        <span>Exec: {entry.sixAxis.executed ? 'Yes' : 'No'}</span>
                        <span>·</span>
                        <span>CLI Verified: {entry.sixAxis.verifiedByCli ? 'Yes' : 'No'}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400 leading-relaxed">
                      {entry.sixAxis.limitations}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* EXPERIMENT REGISTRY BY 7-TIER CLAIM LADDER */}
      {subTab === 'experiments' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="p-5 border-b border-slate-200 dark:border-slate-800 space-y-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Lightweight Scientific Experiment Registry ({filteredExperiments.length}/{data.bundle.experimentRegistry.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Every experiment declares its exact rung on the 7-Tier Scientific Claim Ladder so simulation or analytical estimates are never conflated with task improvement or self-improvement.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg w-fit max-w-full">
              <button
                type="button"
                onClick={() => setClaimFilter('all')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  claimFilter === 'all'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                All Tiers
              </button>
              {SCIENTIFIC_CLAIM_LADDER.map((rung) => (
                <button
                  key={rung.id}
                  type="button"
                  onClick={() => setClaimFilter(rung.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                    claimFilter === rung.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {rung.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {filteredExperiments.map((exp) => (
              <article key={exp.experimentId} className="p-5 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {exp.experimentId}
                    </span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {exp.title}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                    <span className="px-2 py-0.5 rounded border bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800">
                      {exp.claimTier}
                    </span>
                    <span className="px-2 py-0.5 rounded border bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800">
                      {exp.epistemicTag}
                    </span>
                    <span className="px-2 py-0.5 rounded border bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700">
                      {exp.outcome}
                    </span>
                  </div>
                </div>
                <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                  <span className="font-medium text-slate-900 dark:text-slate-100">Hypothesis:</span> {exp.hypothesis}
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <div>
                    <span className="font-medium text-slate-700 dark:text-slate-300">Target Revision:</span>{' '}
                    <span className="font-mono">{exp.targetRevision}</span>
                  </div>
                  <div>
                    <span className="font-medium text-slate-700 dark:text-slate-300">Baselines &amp; Controls:</span>{' '}
                    <span>{exp.baselinesAndControls.join(' · ')}</span>
                  </div>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Limitations:</span> {exp.limitations}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* RESEARCH SOURCE REGISTRY (14 SOURCES) & DESKTOP SECURITY */}
      {subTab === 'sources' && (
        <div className="space-y-6">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Pinned Research Source Registry ({data.bundle.researchSourceRegistry.length} Papers &amp; Specifications)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Distinguishes peer-reviewed venues, arXiv preprints, working papers, and platform specs, recording explicit caveats and local reproduction status.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                    <th className="py-2.5 px-4 font-medium">Citation &amp; Identifier</th>
                    <th className="py-2.5 px-4 font-medium">Review / Status</th>
                    <th className="py-2.5 px-4 font-medium">Workbench Integration &amp; Caveats</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {data.bundle.researchSourceRegistry.map((src) => (
                    <tr key={src.id} className="align-top hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 space-y-1 max-w-xs">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {src.citation}
                        </div>
                        <div className="font-mono text-[11px] text-blue-700 dark:text-blue-400">
                          {src.identifier}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap space-y-1">
                        <div className="font-mono text-[11px] text-slate-800 dark:text-slate-200">
                          {src.reviewStatus}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {src.localReproductionStatus}
                        </div>
                      </td>
                      <td className="py-3 px-4 space-y-1">
                        <div className="text-slate-800 dark:text-slate-200 leading-relaxed">
                          {src.keyTakeawayForWorkbench}
                        </div>
                        <div className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                          Caveat: {src.caveats}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* M2.4A Desktop Security Checklist */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
              <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                M2.4A / M2.4B Hardened Electron Desktop &amp; Signed Rollback Security Checklist
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {data.desktopSecurityChecklist.map((item) => (
                <div
                  key={item.id}
                  className="p-3.5 rounded-md bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {item.control}
                    </span>
                    <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                      {item.enforced ? 'Enforced' : 'Pending'}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{item.detail}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
