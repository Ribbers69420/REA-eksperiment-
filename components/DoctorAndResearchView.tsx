'use client';

import React, { useMemo, useState } from 'react';
import Markdown from 'react-markdown';
import {
  AlertTriangle,
  BookOpen,
  Brain,
  CheckCircle2,
  ExternalLink,
  Globe,
  Loader2,
  Save,
  Search,
  Stethoscope,
  Wrench,
  XCircle,
} from 'lucide-react';
import { DOCTOR_PRESETS, HOST_OS_OPTIONS, HostOsId } from '@/lib/rea-catalog';
import { parseDoctorDiagnostic } from '@/lib/rea-engine';
import { saveRunbookToFirestore } from '@/lib/firebase';
import { useFirebase } from './FirebaseProvider';
import { TroubleshootingKbPanel } from './TroubleshootingKbPanel';

const GROUNDED_PRESETS = [
  'What is the latest published version of rea-agents on npm and recent changelog highlights for morluto/rea?',
  'Check status of morluto/rea GitHub issues #5259 (Windows npx ERR_MODULE_NOT_FOUND), #7018, #7019, and #3690 (EOVERRIDE).',
  'Has Ghidra 12.2.1 been released and what is the current status of Ghidra issues #9996 and #10154?',
  'What are the latest compatibility notes for running llama.cpp llama-server or LM Studio with local stdio MCP on Windows 11?',
];

export function DoctorAndResearchView({
  initialTab = 'doctor',
  onSavedToast,
}: {
  initialTab?: 'doctor' | 'kb' | 'research';
  onSavedToast: (msg: string) => void;
}) {
  const { user, signInWithGoogle } = useFirebase();
  const [activeTab, setActiveTab] = useState<'doctor' | 'kb' | 'research'>(initialTab);
  const [kbLaunch, setKbLaunch] = useState<{
    topicId?: string;
    npxKey?: string;
    nonce: number;
  }>({ nonce: 0 });

  // Doctor state
  const [hostOs, setHostOs] = useState<HostOsId>('windows_11_x64');
  const [diagnosticInput, setDiagnosticInput] = useState(DOCTOR_PRESETS[0].payload);
  const [operatorContext, setOperatorContext] = useState('');
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagError, setDiagError] = useState<{
    message: string;
    code?: string;
    retryable?: boolean;
  } | null>(null);
  const [diagResult, setDiagResult] = useState<{
    analysis: string;
    model: string;
    thinkingLevel: string;
    fallback?: boolean;
    fallbackNotice?: string;
  } | null>(null);
  const [savingDiag, setSavingDiag] = useState(false);

  // Grounding Research state
  const [researchQuery, setResearchQuery] = useState(GROUNDED_PRESETS[0]);
  const [researchLoading, setResearchLoading] = useState(false);
  const [researchError, setResearchError] = useState<{
    message: string;
    code?: string;
    retryable?: boolean;
  } | null>(null);
  const [researchResult, setResearchResult] = useState<{
    answer: string;
    sources: { title: string; uri: string }[];
    model: string;
    fallback?: boolean;
    fallbackNotice?: string;
  } | null>(null);
  const [savingResearch, setSavingResearch] = useState(false);

  const parsedReport = useMemo(
    () => parseDoctorDiagnostic(diagnosticInput),
    [diagnosticInput]
  );

  const runDeepDiagnosis = async () => {
    setDiagError(null);
    if (!diagnosticInput.trim()) {
      setDiagError({ message: 'Paste a rea doctor --json report or CLI error log first.' });
      return;
    }
    setDiagLoading(true);
    try {
      const res = await fetch('/api/diagnose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          diagnosticInput,
          hostOs,
          context: operatorContext,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDiagError({
          message:
            typeof data?.error === 'string' ? data.error : 'Diagnostic request failed.',
          code: typeof data?.code === 'string' ? data.code : undefined,
          retryable: Boolean(data?.retryable || res.status === 429 || res.status === 503),
        });
        return;
      }
      setDiagResult(data);
    } catch (err) {
      setDiagError({
        message: err instanceof Error ? err.message : 'Unable to run deep diagnostic.',
        retryable: true,
      });
    } finally {
      setDiagLoading(false);
    }
  };

  const handleRunDeepDiagnosis = async (e: React.FormEvent) => {
    e.preventDefault();
    await runDeepDiagnosis();
  };

  const handleSaveDoctorRunbook = async () => {
    if (!diagResult) return;
    if (!user) {
      await signInWithGoogle();
      return;
    }
    setSavingDiag(true);
    try {
      await saveRunbookToFirestore(user.uid, {
        title: `Doctor Runbook — ${parsedReport.findings[0]?.title || hostOs}`,
        category: 'doctor',
        querySummary: diagnosticInput.slice(0, 800),
        analysisMarkdown: diagResult.analysis,
        sourceUrls: [],
      });
      onSavedToast('Saved diagnostic runbook to your workspace.');
    } catch (err) {
      setDiagError({
        message: err instanceof Error ? err.message : 'Failed to save runbook.',
      });
    } finally {
      setSavingDiag(false);
    }
  };

  const runResearchQuery = async () => {
    setResearchError(null);
    if (!researchQuery.trim()) {
      setResearchError({
        message: 'Enter a question to verify via live Google Search grounding.',
      });
      return;
    }
    setResearchLoading(true);
    try {
      const res = await fetch('/api/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: researchQuery }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setResearchError({
          message:
            typeof data?.error === 'string'
              ? data.error
              : 'Live search grounding request failed.',
          code: typeof data?.code === 'string' ? data.code : undefined,
          retryable: Boolean(data?.retryable || res.status === 429 || res.status === 503),
        });
        return;
      }
      setResearchResult(data);
    } catch (err) {
      setResearchError({
        message: err instanceof Error ? err.message : 'Search grounding failed.',
        retryable: true,
      });
    } finally {
      setResearchLoading(false);
    }
  };

  const handleRunResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    await runResearchQuery();
  };

  const handleSaveResearchRunbook = async () => {
    if (!researchResult) return;
    if (!user) {
      await signInWithGoogle();
      return;
    }
    setSavingResearch(true);
    try {
      await saveRunbookToFirestore(user.uid, {
        title: `Grounded Briefing — ${researchQuery.slice(0, 90)}`,
        category: 'grounding',
        querySummary: researchQuery,
        analysisMarkdown: researchResult.answer,
        sourceUrls: researchResult.sources.map((s) => s.uri),
      });
      onSavedToast('Saved grounded research briefing to your workspace.');
    } catch (err) {
      setResearchError({
        message: err instanceof Error ? err.message : 'Failed to save briefing.',
      });
    } finally {
      setSavingResearch(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1.5 max-w-3xl">
          <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
            Deterministic Parser · Troubleshooting KB · High-Thinking Diagnostics · Google Search Grounding
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
            Readiness Doctor, Troubleshooting KB &amp; Grounding
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Inspect <span className="font-mono">rea doctor --json</span> reports instantly, search Windows 11 recovery recipes (including <span className="font-mono">_npx</span> Issue #5259 and MSIX backups), run deep-thinking diagnostics, or look up live <span className="font-mono">morluto/rea</span> releases.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg w-fit max-w-full shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('doctor')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'doctor' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Stethoscope className="w-3.5 h-3.5" />
            Readiness Doctor
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('kb')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'kb' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Troubleshooting KB
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('research')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'research' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            Live Release Grounding
          </button>
        </div>
      </div>

      {activeTab === 'kb' ? (
        <TroubleshootingKbPanel
          key={kbLaunch.nonce}
          initialTopicId={kbLaunch.topicId}
          initialNpxKey={kbLaunch.npxKey}
          onToast={onSavedToast}
        />
      ) : activeTab === 'doctor' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <section className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800/80">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Diagnostic Input</h2>
              <span className="text-xs text-slate-500 dark:text-slate-400">Load sample or paste log</span>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">Documented Failure Presets</p>
              <div className="grid grid-cols-1 gap-1.5">
                {DOCTOR_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setDiagnosticInput(preset.payload);
                      setHostOs(preset.osHint);
                      setDiagResult(null);
                      setDiagError(null);
                    }}
                    className="text-left px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-700/80 border border-slate-200 dark:border-slate-800 rounded-md transition-colors"
                  >
                    <div className="font-medium text-slate-900 dark:text-slate-100">{preset.label}</div>
                    <div className="text-slate-500 dark:text-slate-400 mt-0.5 truncate">{preset.summary}</div>
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleRunDeepDiagnosis} className="space-y-3.5 pt-2 border-t border-slate-100 dark:border-slate-800/80">
              <div>
                <label htmlFor="diag-os" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Host OS Context
                </label>
                <select
                  id="diag-os"
                  value={hostOs}
                  onChange={(e) => setHostOs(e.target.value as HostOsId)}
                  className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md"
                >
                  {HOST_OS_OPTIONS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="diag-log" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  rea doctor --json Output or CLI Error
                </label>
                <textarea
                  id="diag-log"
                  rows={8}
                  value={diagnosticInput}
                  onChange={(e) => setDiagnosticInput(e.target.value)}
                  placeholder="Paste JSON output from rea doctor --json or terminal error output..."
                  className="w-full p-3 text-xs font-mono bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label htmlFor="diag-ctx" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Optional Operator Question / Context
                </label>
                <input
                  id="diag-ctx"
                  type="text"
                  value={operatorContext}
                  onChange={(e) => setOperatorContext(e.target.value)}
                  placeholder="e.g. Running air-gapped on Windows 11 with LM Studio and Ghidra 12.2"
                  className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {diagError && (
                <div
                  role="alert"
                  className={`p-3 text-xs border rounded-md space-y-2 ${
                    diagError.code === 'RESOURCE_EXHAUSTED'
                      ? 'text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/70'
                      : 'text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800/70'
                  }`}
                >
                  <p className="leading-relaxed">{diagError.message}</p>
                  {diagError.retryable && (
                    <button
                      type="button"
                      onClick={runDeepDiagnosis}
                      disabled={diagLoading}
                      className="inline-flex items-center px-2.5 py-1 text-[11px] font-medium text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/70 rounded transition-colors"
                    >
                      Retry Analysis
                    </button>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={diagLoading}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md transition-colors"
              >
                {diagLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Running High-Thinking Analysis...
                  </>
                ) : (
                  <>
                    <Brain className="w-4 h-4" />
                    Run Deep Reasoning Analysis
                  </>
                )}
              </button>
            </form>
          </section>

          <section className="xl:col-span-7 min-w-0 space-y-5">
            {/* Instant Deterministic Findings */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3.5 overflow-hidden">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800/80">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Instant Rule-Engine Inspection
                </h2>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  format: {parsedReport.format} · scope: {parsedReport.scopeMode}
                </span>
              </div>

              {parsedReport.findings.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Paste a report on the left to inspect failure codes and remediation commands.
                </p>
              ) : (
                <div className="space-y-3">
                  {parsedReport.findings.map((finding, idx) => {
                    const npxKeyMatch =
                      finding.code === 'npx_incomplete_cache_5259'
                        ? /cache key "([^"]+)"/.exec(finding.detail)
                        : null;
                    const extractedNpxKey =
                      npxKeyMatch?.[1] && npxKeyMatch[1] !== '<REA_CACHE_KEY>'
                        ? npxKeyMatch[1]
                        : '';

                    return (
                      <div
                        key={idx}
                        className={`p-3.5 rounded-md border space-y-2 ${
                          finding.severity === 'error'
                            ? 'bg-red-50/70 dark:bg-red-950/40 border-red-200 dark:border-red-800/70'
                            : finding.severity === 'warning'
                            ? 'bg-amber-50/70 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/70'
                            : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {finding.severity === 'error' ? (
                              <XCircle className="w-4 h-4 text-red-700 dark:text-red-400 shrink-0" />
                            ) : finding.severity === 'warning' ? (
                              <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                            ) : (
                              <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                            )}
                            <span>{finding.title}</span>
                            <span className="font-mono text-[11px] font-normal text-slate-500 dark:text-slate-400">
                              ({finding.code})
                            </span>
                          </div>
                          {finding.code === 'npx_incomplete_cache_5259' && (
                            <button
                              type="button"
                              onClick={() => {
                                setKbLaunch({
                                  topicId: 'npx_5259',
                                  npxKey: extractedNpxKey,
                                  nonce: Date.now(),
                                });
                                setActiveTab('kb');
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 rounded transition-colors whitespace-nowrap shrink-0"
                            >
                              <Wrench className="w-3 h-3" />
                              {extractedNpxKey
                                ? `Generate #5259 Fix Script (${extractedNpxKey})`
                                : 'Open #5259 Fix Script'}
                            </button>
                          )}
                        </div>
                        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{finding.detail}</p>
                        <ul className="space-y-1 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                          {finding.remediation.map((step, sIdx) => (
                            <li key={sIdx} className="text-xs font-mono text-slate-800 dark:text-slate-200">
                              {sIdx + 1}. {step}
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Deep Thinking Result */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4 overflow-hidden">
              <div className="flex items-center justify-between gap-4 pb-2.5 border-b border-slate-100 dark:border-slate-800/80">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Deep Reasoning Root-Cause Report
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Powered by server-side Gemini high-thinking mode
                  </p>
                </div>
                {diagResult && (
                  <button
                    type="button"
                    onClick={handleSaveDoctorRunbook}
                    disabled={savingDiag}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap shrink-0"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingDiag ? 'Saving...' : 'Save Runbook'}
                  </button>
                )}
              </div>

              {diagResult ? (
                <div className="space-y-3 min-w-0">
                  {diagResult.fallback && diagResult.fallbackNotice && (
                    <div className="flex items-center gap-2 px-3 py-2 text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-md">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                      <span>{diagResult.fallbackNotice}</span>
                    </div>
                  )}
                  <div className="min-w-0 max-w-full break-words space-y-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed [&_h2]:text-sm [&_h2]:font-semibold [&_h2]:text-slate-900 dark:[&_h2]:text-slate-100 [&_h2]:mt-4 [&_h2]:mb-1.5 [&_h3]:text-xs [&_h3]:font-semibold [&_h3]:text-slate-900 dark:[&_h3]:text-slate-100 [&_h3]:mt-3 [&_h3]:mb-1 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:space-y-1 [&_pre]:overflow-x-auto [&_pre]:max-w-full [&_pre]:p-3.5 [&_pre]:rounded-md [&_pre]:bg-slate-900 dark:[&_pre]:bg-slate-950 [&_pre]:border [&_pre]:border-slate-800 [&_pre]:text-slate-100 [&_pre]:font-mono [&_pre]:text-xs [&_code]:font-mono [&_code]:text-xs [&_code]:break-words [&_pre_code]:break-normal">
                    <Markdown>{diagResult.analysis}</Markdown>
                  </div>
                </div>
              ) : (
                <div className="py-8 text-center space-y-1.5">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No deep analysis run yet</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    Click &ldquo;Run Deep Reasoning Analysis&rdquo; to evaluate multi-layer config conflicts, Windows 11 offline paths, or complex Ghidra/Hopper logs.
                  </p>
                </div>
              )}
            </div>
          </section>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <section className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800/80">
              <Search className="w-4 h-4 text-slate-600 dark:text-slate-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Google Search Grounded Query</h2>
            </div>

            <form onSubmit={handleRunResearch} className="space-y-3.5">
              <div>
                <label htmlFor="research-query" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Research Question
                </label>
                <textarea
                  id="research-query"
                  rows={4}
                  value={researchQuery}
                  onChange={(e) => setResearchQuery(e.target.value)}
                  placeholder="Ask about latest morluto/rea npm releases, GitHub issues, Ghidra 12.2.1, or Hopper updates..."
                  className="w-full p-3 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {researchError && (
                <div
                  role="alert"
                  className={`p-3 text-xs border rounded-md space-y-2 ${
                    researchError.code === 'RESOURCE_EXHAUSTED'
                      ? 'text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/70'
                      : 'text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800/70'
                  }`}
                >
                  <p className="leading-relaxed">{researchError.message}</p>
                  {researchError.retryable && (
                    <button
                      type="button"
                      onClick={runResearchQuery}
                      disabled={researchLoading}
                      className="inline-flex items-center px-2.5 py-1 text-[11px] font-medium text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/70 rounded transition-colors"
                    >
                      Retry Search
                    </button>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={researchLoading}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md transition-colors"
              >
                {researchLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Searching Live Web Sources...
                  </>
                ) : (
                  <>
                    <Globe className="w-4 h-4" />
                    Run Grounded Search
                  </>
                )}
              </button>
            </form>

            <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800/80">
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">Suggested Release &amp; Issue Lookups</p>
              <div className="space-y-1.5">
                {GROUNDED_PRESETS.map((q, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setResearchQuery(q)}
                    className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-700/80 border border-slate-200 dark:border-slate-800 rounded-md transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section className="xl:col-span-7 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4 overflow-hidden">
            <div className="flex items-center justify-between gap-4 pb-2.5 border-b border-slate-100 dark:border-slate-800/80">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Live Grounded Intelligence &amp; Citations
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Verified web search results via server-side Google Search grounding
                </p>
              </div>
              {researchResult && (
                <button
                  type="button"
                  onClick={handleSaveResearchRunbook}
                  disabled={savingResearch}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingResearch ? 'Saving...' : 'Save Briefing'}
                </button>
              )}
            </div>

            {researchResult ? (
              <div className="space-y-5 min-w-0">
                {researchResult.fallback && researchResult.fallbackNotice && (
                  <div className="flex items-center gap-2 px-3 py-2 text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-md">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                    <span>{researchResult.fallbackNotice}</span>
                  </div>
                )}
                <div className="min-w-0 max-w-full break-words space-y-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed [&_h2]:text-sm [&_h2]:font-semibold [&_h2]:text-slate-900 dark:[&_h2]:text-slate-100 [&_h2]:mt-4 [&_h2]:mb-1.5 [&_h3]:text-xs [&_h3]:font-semibold [&_h3]:text-slate-900 dark:[&_h3]:text-slate-100 [&_h3]:mt-3 [&_h3]:mb-1 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:space-y-1 [&_pre]:overflow-x-auto [&_pre]:max-w-full [&_pre]:p-3.5 [&_pre]:rounded-md [&_pre]:bg-slate-900 dark:[&_pre]:bg-slate-950 [&_pre]:border [&_pre]:border-slate-800 [&_pre]:text-slate-100 [&_pre]:font-mono [&_pre]:text-xs [&_code]:font-mono [&_code]:text-xs [&_code]:break-words [&_pre_code]:break-normal">
                  <Markdown>{researchResult.answer}</Markdown>
                </div>

                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Grounded Web Sources ({researchResult.sources.length})
                  </h3>
                  {researchResult.sources.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">No external citation links were returned.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {researchResult.sources.map((src, i) => (
                        <li key={i} className="text-xs">
                          <a
                            href={src.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-blue-700 dark:text-blue-400 hover:text-blue-900 dark:hover:text-blue-200 hover:underline break-all"
                          >
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                            <span>{src.title}</span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ) : (
              <div className="py-10 text-center space-y-1.5">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Ready for live verification</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Select a quick lookup or write a custom query to check live npm dist-tags, GitHub issue status, and upstream Ghidra/Hopper releases.
                </p>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
