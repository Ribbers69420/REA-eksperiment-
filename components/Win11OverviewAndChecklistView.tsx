'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Cpu,
  Download,
  FileCode2,
  Monitor,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Square,
  CheckSquare,
  Terminal,
  XCircle,
} from 'lucide-react';
import {
  GHIDRA_DEFECT_EXEMPT_OPS,
  GHIDRA_KNOWN_DEFECTS,
  OFFLINE_CHECKLIST_STEPS,
  WIN11_COMPAT_MATRIX,
  exportChecklistToMarkdown,
} from '@/lib/win11-workbench';

type SubTab = 'boundaries' | 'checklist';

const DESKTOP_SHORTCUT_PS = `# Create a Windows 11 Desktop Shortcut to launch the workbench in a standalone Edge App window
$WshShell = New-Object -ComObject WScript.Shell
$Shortcut = $WshShell.CreateShortcut("$HOME\\Desktop\\REA Offline Workbench.lnk")
$Shortcut.TargetPath = "\${env:ProgramFiles(x86)}\\Microsoft\\Edge\\Application\\msedge.exe"
$Shortcut.Arguments = '--app="http://localhost:3000"'
# Or for an exported offline HTML file:
# $Shortcut.Arguments = '--app="file:///C:/tools/rea/rea-offline-workbench.html"'
$Shortcut.Description = "REA Offline Workbench — Windows 11 Edition"
$Shortcut.Save()`;

export function Win11OverviewAndChecklistView({
  checkedSteps,
  onToggleStep,
  onResetSteps,
  onJumpToBuilder,
  onToast,
}: {
  checkedSteps: Record<string, boolean>;
  onToggleStep: (stepId: string) => void;
  onResetSteps: () => void;
  onJumpToBuilder: (mode: 'exe_winget' | 'powershell' | 'mcp') => void;
  onToast: (msg: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<SubTab>('boundaries');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    };
  }, []);

  const totalSteps = OFFLINE_CHECKLIST_STEPS.length;
  const completedCount = OFFLINE_CHECKLIST_STEPS.filter((s) => Boolean(checkedSteps[s.id])).length;
  const progressPct = totalSteps > 0 ? Math.round((completedCount / totalSteps) * 100) : 0;

  const handleCopyText = async (id: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      onToast(`Copied ${label} to clipboard.`);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
        copyTimerRef.current = null;
      }, 1800);
    } catch {
      onToast('Could not access clipboard.');
    }
  };

  const handleDownloadMarkdown = () => {
    const md = exportChecklistToMarkdown(OFFLINE_CHECKLIST_STEPS, checkedSteps);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'rea-win11-offline-checklist.md';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onToast('Downloaded rea-win11-offline-checklist.md.');
  };

  const handleResetClick = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
      resetTimerRef.current = setTimeout(() => {
        setConfirmReset(false);
        resetTimerRef.current = null;
      }, 4000);
      return;
    }
    if (resetTimerRef.current) {
      clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    onResetSteps();
    setConfirmReset(false);
    onToast('Air-gap checklist reset to 0/7.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1.5 max-w-3xl">
          <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
            Windows 11 x64 Platform Matrix · Ghidra P0 Defects · Offline Deployment Readiness
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
            Win11 Boundaries &amp; Air-Gap Checklist
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Reference the exact Windows 11 x64 support matrix, known upstream Ghidra provider defects, and track your 7-step offline installation checklist before deploying REA on an air-gapped workstation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg w-fit max-w-full shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('boundaries')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'boundaries'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Win11 Boundaries &amp; Defects
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('checklist')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'checklist'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5" />
            Air-Gap Checklist
            <span className="font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
              {completedCount}/{totalSteps}
            </span>
          </button>
        </div>
      </div>

      {activeTab === 'boundaries' ? (
        <div className="space-y-6">
          {/* Architecture Callout + Quick-Jump Actions */}
          <div className="bg-blue-50/70 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/80 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5 max-w-3xl">
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-900 dark:text-blue-200">
                <Terminal className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                <span>Upstream REA CLI/MCP vs. Workbench Windows 11 .exe + WinGet Packager</span>
              </div>
              <p className="text-xs text-blue-900/90 dark:text-blue-200 leading-relaxed">
                Upstream <span className="font-mono font-medium">morluto/rea</span> runs locally as a Node.js or Bun CLI and stdio MCP server (<span className="font-mono">scripts\rea.mjs</span>) without an official installer—while this Workbench packages its standalone server with Electron + <span className="font-mono">electron-builder</span> into a signed Windows 11 <span className="font-mono">.exe</span> and provisions online prerequisites via Microsoft <span className="font-mono">winget</span>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onJumpToBuilder('exe_winget')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap"
              >
                Open .exe &amp; WinGet Builder
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onJumpToBuilder('powershell')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/70 rounded-md transition-colors whitespace-nowrap"
              >
                PowerShell Builder
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onJumpToBuilder('mcp')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/70 rounded-md transition-colors whitespace-nowrap"
              >
                MCP JSON Builder
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* 3 Summary Stat Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                <Cpu className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                <span>Node.js / Bun CLI Runtime</span>
              </div>
              <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                22.23.4+ · 24.22.1+ · 26.12.1+
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Bun &gt;= 1.2.17 also supported with Job Object heap budget + 512 MiB reserve. Node 23.x, 25.x, and prereleases are blocked.
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                <ShieldCheck className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                <span>Ghidra 12.2+ P0 (Read-Only)</span>
              </div>
              <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                27 Read-Only Operations
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                15 inventory/search + 12 function analysis operations over 64-bit full JDK 25+ (<span className="font-mono">javac.exe</span>) and <span className="font-mono">os\win_x86_64</span> decompiler.
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                <FileCode2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span>Engine-Free Static JS / Electron</span>
              </div>
              <p className="text-lg font-semibold font-mono text-slate-900 dark:text-slate-100">
                Zero Native Engine Needed
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Run <span className="font-mono">rea analyze-javascript-application PATH --json</span> via CLI or MCP for full Evidence without Ghidra or JDK.
              </p>
            </div>
          </div>

          {/* 11-Row Windows 11 x64 Compatibility Matrix */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Windows 11 x64 Compatibility &amp; Security Matrix
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Exact capabilities, runtime boundaries, and POSIX-only exclusions on Windows 11
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                {WIN11_COMPAT_MATRIX.length} components
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-400">
                    <th className="py-3 px-4 w-64">Component</th>
                    <th className="py-3 px-4 w-40">Win11 x64 Status</th>
                    <th className="py-3 px-4">Requirements &amp; Operating Boundaries</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {WIN11_COMPAT_MATRIX.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/60 transition-colors">
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 align-top">
                        {row.component}
                      </td>
                      <td className="py-3 px-4 align-top">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 font-medium rounded border whitespace-nowrap ${
                            row.status === 'supported'
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70'
                              : row.status === 'experimental_p0'
                              ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70'
                              : 'bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300 border-red-200 dark:border-red-800/70'
                          }`}
                        >
                          {row.status === 'supported' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          ) : row.status === 'experimental_p0' ? (
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                          )}
                          {row.statusLabel}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-400 leading-relaxed align-top">
                        {row.details}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Known Ghidra Provider Defects */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800/80">
              <ShieldAlert className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Known Upstream Ghidra Provider Defects
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Automatically tagged by REA in <span className="font-mono">known_provider_defects</span> and <span className="font-mono">evidence_links</span> on affected function-analysis calls
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {GHIDRA_KNOWN_DEFECTS.map((defect) => (
                <div
                  key={defect.id}
                  className={`p-4 rounded-md border space-y-2 ${
                    defect.severity === 'red'
                      ? 'bg-red-50/60 dark:bg-red-950/40 border-red-200 dark:border-red-800/70'
                      : 'bg-amber-50/60 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {defect.id}
                    </span>
                    <span
                      className={`text-[11px] font-medium px-2 py-0.5 rounded border ${
                        defect.severity === 'red'
                          ? 'bg-red-100 dark:bg-red-950/70 text-red-900 dark:text-red-200 border-red-300 dark:border-red-800/80'
                          : 'bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-800/80'
                      }`}
                    >
                      {defect.severity === 'red' ? 'Open — All Builds' : 'Cleared in 12.2.1+'}
                    </span>
                  </div>
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">{defect.title}</h3>
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{defect.summary}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-200/70 dark:border-slate-800 leading-relaxed">
                    {defect.statusNote}
                  </p>
                </div>
              ))}
            </div>

            <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-md space-y-2">
              <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                Defect-Exempt Operations (not tagged with switch-table warnings):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {GHIDRA_DEFECT_EXEMPT_OPS.map((op) => (
                  <span
                    key={op}
                    className="px-2 py-0.5 text-[11px] font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded text-slate-700 dark:text-slate-300"
                  >
                    {op}
                  </span>
                ))}
              </div>
            </div>
          </section>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Progress Header & Actions */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Windows 11 Air-Gap Installation Readiness
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Progress is persisted locally in your browser. Verify each PowerShell step before taking the machine offline.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleDownloadMarkdown}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download .md Checklist
                </button>
                <button
                  type="button"
                  onClick={handleResetClick}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                    confirmReset
                      ? 'bg-red-600 text-white border-red-700 hover:bg-red-700'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {confirmReset ? 'Click again to confirm reset' : 'Reset Checklist'}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Completed {completedCount} of {totalSteps} verification steps
                </span>
                <span className="font-mono font-semibold tabular-nums text-blue-700 dark:text-blue-400">
                  {progressPct}%
                </span>
              </div>
              <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden border border-slate-200 dark:border-slate-800">
                <div
                  className="h-full bg-blue-700 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          </section>

          {/* 7 Interactive Steps */}
          <div className="space-y-3">
            {OFFLINE_CHECKLIST_STEPS.map((step) => {
              const checked = Boolean(checkedSteps[step.id]);
              return (
                <div
                  key={step.id}
                  className={`bg-white dark:bg-slate-900 border rounded-lg p-4 transition-colors ${
                    checked ? 'border-emerald-300 dark:border-emerald-800/80 bg-emerald-50/30 dark:bg-emerald-950/30' : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      aria-label={step.title}
                      onClick={() => onToggleStep(step.id)}
                      className="mt-0.5 text-slate-500 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-300 focus:outline-none focus:ring-2 focus:ring-blue-600 rounded shrink-0"
                    >
                      {checked ? (
                        <CheckSquare className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Square className="w-5 h-5 text-slate-400" />
                      )}
                    </button>
                    <div className="flex-1 min-w-0 space-y-2">
                      <button
                        type="button"
                        onClick={() => onToggleStep(step.id)}
                        className="text-left block w-full"
                      >
                        <div
                          className={`text-sm font-medium ${
                            checked ? 'line-through text-slate-500 dark:text-slate-400' : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {step.title}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed mt-1">
                          {step.description}
                        </p>
                      </button>

                      <div className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-md px-3 py-2">
                        <code className="text-xs font-mono text-slate-800 dark:text-slate-200 break-all">
                          {step.command}
                        </code>
                        <button
                          type="button"
                          onClick={() => handleCopyText(step.id, step.command, 'PowerShell command')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700/80 rounded transition-colors whitespace-nowrap shrink-0"
                        >
                          {copiedId === step.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copy
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Run as Windows 11 Desktop App Card */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-100 dark:border-slate-800/80">
              <div className="flex items-start gap-2.5">
                <Monitor className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Run as a Windows 11 Desktop App (Edge App Mode)
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    Pin this workbench as a distraction-free Windows 11 desktop window using Microsoft Edge&apos;s <span className="font-mono">--app</span> flag (works against local <span className="font-mono">http://localhost:3000</span> or a local <span className="font-mono">file:///</span> HTML export with zero browser tabs or address bar).
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  handleCopyText('desktop_shortcut', DESKTOP_SHORTCUT_PS, 'Edge shortcut script')
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700/80 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                {copiedId === 'desktop_shortcut' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy Script
                  </>
                )}
              </button>
            </div>
            <pre className="p-3.5 text-xs font-mono leading-relaxed text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
              <code>{DESKTOP_SHORTCUT_PS}</code>
            </pre>
          </section>
        </div>
      )}
    </div>
  );
}
