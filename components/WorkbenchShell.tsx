'use client';

import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  ClipboardList,
  Database,
  FileCode2,
  HardDrive,
  LogIn,
  LogOut,
  Menu,
  ScrollText,
  SlidersHorizontal,
  Stethoscope,
  Wand2,
  X,
} from 'lucide-react';
import { OFFLINE_CHECKLIST_STEPS } from '@/lib/win11-workbench';
import type { ReadinessReport } from '@/lib/readiness-engine';
import type { SelfHealReport } from '@/lib/self-heal-engine';
import {
  resetWin11Checklist,
  toggleWin11ChecklistStep,
  useWin11Checklist,
} from '@/lib/win11-local-store';
import { useWorkbenchEnvConfig } from '@/lib/workbench-env-store';
import {
  appendWorkbenchActivity,
  useWorkbenchActivityLog,
} from '@/lib/workbench-activity-store';
import { useFirebase } from './FirebaseProvider';
import { AiReadinessDashboard } from './AiReadinessDashboard';
import { SetupWizard } from './SetupWizard';
import { WorkbenchActivityLog } from './WorkbenchActivityLog';
import { WorkbenchErrorBoundary } from './WorkbenchErrorBoundary';
import { Win11OfflineBuilder, Win11SubView } from './Win11OfflineBuilder';
import { Win11OverviewAndChecklistView } from './Win11OverviewAndChecklistView';
import { CrossPlatformInstallerView } from './CrossPlatformInstallerView';
import { SetupAndEngineView } from './SetupAndEngineView';
import { DoctorAndResearchView } from './DoctorAndResearchView';
import { SavedWorkspaceView } from './SavedWorkspaceView';

type NavSectionId =
  | 'ai_readiness'
  | 'setup_wizard'
  | 'activity_log'
  | 'win11_offline'
  | 'win11_overview'
  | 'installer'
  | 'setup_engines'
  | 'doctor_research'
  | 'workspace';

const NAV_ITEMS: {
  id: NavSectionId;
  label: string;
  breadcrumb: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'ai_readiness',
    label: 'AI Readiness',
    breadcrumb: 'Diagnostics / AI Readiness, Self-Heal & 3D Topology',
    icon: Activity,
  },
  {
    id: 'setup_wizard',
    label: 'Setup Wizard',
    breadcrumb: 'Configuration / Guided Environment Setup Wizard',
    icon: Wand2,
  },
  {
    id: 'activity_log',
    label: 'Activity Log',
    breadcrumb: 'Telemetry / Workbench Activity & Validation Log',
    icon: ScrollText,
  },
  {
    id: 'win11_offline',
    label: 'Win11 Offline System',
    breadcrumb: 'WinREA / Offline Windows 11 System',
    icon: HardDrive,
  },
  {
    id: 'win11_overview',
    label: 'Win11 Matrix & Steps',
    breadcrumb: 'Win11 / Compatibility Matrix & Air-Gap Checklist',
    icon: ClipboardList,
  },
  {
    id: 'installer',
    label: 'Cross-Platform Installer',
    breadcrumb: 'REA / Cross-Platform Installer Suite',
    icon: FileCode2,
  },
  {
    id: 'setup_engines',
    label: 'Setup & Engines',
    breadcrumb: 'REA / Setup Planner & Ghidra-Hopper',
    icon: SlidersHorizontal,
  },
  {
    id: 'doctor_research',
    label: 'Doctor & Grounding',
    breadcrumb: 'REA / Readiness Doctor, KB & Grounding',
    icon: Stethoscope,
  },
  {
    id: 'workspace',
    label: 'Saved & Reference',
    breadcrumb: 'Workspace / Saved Profiles & 42 Agents',
    icon: Database,
  },
];

export function WorkbenchShell() {
  const { user, signingIn, authError, signInWithGoogle, signOutUser, clearAuthError, configs, runbooks } =
    useFirebase();
  const checkedSteps = useWin11Checklist();
  const persistedEnv = useWorkbenchEnvConfig();
  const activityEntries = useWorkbenchActivityLog();
  const [activeNav, setActiveNav] = useState<NavSectionId>('ai_readiness');
  const [win11SubView, setWin11SubView] = useState<Win11SubView>('winrea_bundle');
  const [cachedReadinessReport, setCachedReadinessReport] = useState<ReadinessReport | null>(null);
  const [cachedSelfHealReport, setCachedSelfHealReport] = useState<SelfHealReport | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Passive runtime error detector recording unexpected client faults to Activity Log
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      if (!event.message) return;
      appendWorkbenchActivity({
        category: 'runtime',
        outcome: 'failed',
        title: 'Detected Browser Runtime Error',
        summary: event.message,
        durationMs: 0,
        checks: [
          {
            name: 'Browser Runtime Listener',
            status: 'missing',
            detail: event.message,
          },
        ],
        output: `${event.message}${event.filename ? ` (${event.filename}:${event.lineno})` : ''}`,
      });
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason =
        event.reason instanceof Error
          ? event.reason.message
          : typeof event.reason === 'string'
          ? event.reason
          : 'Unhandled promise rejection';
      appendWorkbenchActivity({
        category: 'runtime',
        outcome: 'failed',
        title: 'Detected Unhandled Async Rejection',
        summary: reason,
        durationMs: 0,
        checks: [
          {
            name: 'Async Promise Guard',
            status: 'missing',
            detail: reason,
          },
        ],
        output: reason,
      });
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  const checklistTotal = OFFLINE_CHECKLIST_STEPS.length;
  const checklistDone = OFFLINE_CHECKLIST_STEPS.filter((s) => Boolean(checkedSteps[s.id])).length;

  const showToast = (msg: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastMessage(msg);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 3200);
  };

  const activeMeta = NAV_ITEMS.find((n) => n.id === activeNav) || NAV_ITEMS[0];

  const handleSelectNav = (id: NavSectionId) => {
    setActiveNav(id);
    setMobileMenuOpen(false);
  };

  const handleJumpToBuilder = (mode: 'powershell' | 'mcp') => {
    setWin11SubView(mode);
    setActiveNav('win11_offline');
    setMobileMenuOpen(false);
  };

  const handleReportUpdated = (report: ReadinessReport) => {
    setCachedReadinessReport(report);
  };

  const readinessSummary = cachedReadinessReport
    ? {
        score: cachedReadinessReport.overallScore,
        status: cachedReadinessReport.overallStatus,
      }
    : null;

  const readinessBadgeClass =
    readinessSummary?.status === 'ready'
      ? 'bg-emerald-100 text-emerald-800'
      : readinessSummary?.status === 'warning'
      ? 'bg-amber-100 text-amber-800'
      : 'bg-red-100 text-red-800';

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-slate-200">
        <div className="h-14 px-5 flex items-center border-b border-slate-200">
          <span className="text-base font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            REA Workbench
          </span>
        </div>

        <nav aria-label="Workspace sections" className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'ai_readiness' && readinessSummary && (
                  <span
                    className={`font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded shrink-0 ${readinessBadgeClass}`}
                  >
                    {readinessSummary.score}%
                  </span>
                )}
                {item.id === 'setup_wizard' && persistedEnv.wizardCompleted && (
                  <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 shrink-0">
                    Saved
                  </span>
                )}
                {item.id === 'activity_log' && activityEntries.length > 0 && (
                  <span className="font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 shrink-0">
                    {activityEntries.length}
                  </span>
                )}
                {item.id === 'win11_overview' && (
                  <span
                    className={`font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                      checklistDone === checklistTotal
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {checklistDone}/{checklistTotal}
                  </span>
                )}
                {item.id === 'workspace' && user && (
                  <span className="font-mono text-xs tabular-nums text-slate-500">
                    {configs.length + runbooks.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-1 text-xs text-slate-500">
          <div className="font-medium text-slate-700">morluto/rea · Docs Aligned</div>
          <div className="font-mono tabular-nums">Node 22.23.4+ · Ghidra 12.2+</div>
        </div>
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-slate-900/40"
            />
            <motion.aside
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-64 max-w-[80vw] bg-white border-r border-slate-200 flex flex-col z-10"
            >
              <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200">
                <span className="text-base font-semibold text-slate-900">REA Workbench</span>
                <button
                  type="button"
                  aria-label="Close navigation menu"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-2 text-slate-600 hover:text-slate-900 rounded-md"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav aria-label="Mobile workspace sections" className="flex-1 p-3 space-y-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeNav === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectNav(item.id)}
                      className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 text-sm font-medium rounded-md transition-colors ${
                        active
                          ? 'bg-blue-50 text-blue-800'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.id === 'ai_readiness' && readinessSummary && (
                        <span
                          className={`font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded shrink-0 ${readinessBadgeClass}`}
                        >
                          {readinessSummary.score}%
                        </span>
                      )}
                      {item.id === 'setup_wizard' && persistedEnv.wizardCompleted && (
                        <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 shrink-0">
                          Saved
                        </span>
                      )}
                      {item.id === 'activity_log' && activityEntries.length > 0 && (
                        <span className="font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 shrink-0">
                          {activityEntries.length}
                        </span>
                      )}
                      {item.id === 'win11_overview' && (
                        <span className="font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                          {checklistDone}/{checklistTotal}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (SaaS Dashboard Contract: Breadcrumb on left, 1 primary action on right) */}
        <header className="h-14 px-4 sm:px-6 bg-white border-b border-slate-200 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-medium text-slate-700 truncate">
              {activeMeta.breadcrumb}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {user ? (
              <div className="flex items-center gap-3">
                <span className="hidden sm:inline text-xs text-slate-600 max-w-[180px] truncate">
                  {user.email}
                </span>
                <button
                  type="button"
                  onClick={signOutUser}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={signInWithGoogle}
                disabled={signingIn}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                {signingIn ? 'Signing in...' : 'Sign in'}
              </button>
            )}
          </div>
        </header>

        {authError && (
          <div className="px-4 sm:px-6 py-2.5 bg-red-50 border-b border-red-200 flex items-center justify-between gap-4 text-xs text-red-800">
            <span>{authError}</span>
            <button
              type="button"
              onClick={clearAuthError}
              className="font-medium underline whitespace-nowrap shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {toastMessage && (
          <div
            role="status"
            className="px-4 sm:px-6 py-2.5 bg-emerald-50 border-b border-emerald-200 text-xs font-medium text-emerald-900"
          >
            {toastMessage}
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1360px] w-full mx-auto">
          <WorkbenchErrorBoundary onRecovered={() => setActiveNav('ai_readiness')}>
            <motion.div
              key={activeNav}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            >
              {activeNav === 'ai_readiness' && (
                <AiReadinessDashboard
                  initialReport={cachedReadinessReport}
                  initialSelfHealReport={cachedSelfHealReport}
                  onReportUpdated={handleReportUpdated}
                  onSelfHealUpdated={setCachedSelfHealReport}
                  onOpenSetupWizard={() => handleSelectNav('setup_wizard')}
                  onOpenActivityLog={() => handleSelectNav('activity_log')}
                  onToast={showToast}
                />
              )}
              {activeNav === 'setup_wizard' && (
                <SetupWizard
                  onComplete={(rep) => {
                    if (rep) handleReportUpdated(rep);
                  }}
                  onToast={showToast}
                />
              )}
              {activeNav === 'activity_log' && (
                <WorkbenchActivityLog
                  onRunValidationNow={async () => {
                    const started = performance.now();
                    try {
                      const res = await fetch('/api/readiness', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          ghidraPath: persistedEnv.ghidraPath,
                          javaHome: persistedEnv.javaHome,
                          hopperPath: persistedEnv.hopperPath,
                          ghidraHeadlessMaxMem: persistedEnv.ghidraHeadlessMaxMem,
                          reaStartupTimeoutMs: persistedEnv.reaStartupTimeoutMs,
                          reaDecompileTimeoutSec: persistedEnv.reaDecompileTimeoutSec,
                          reaAnalysisProvider: persistedEnv.reaAnalysisProvider,
                        }),
                      });
                      const data = (await res.json()) as ReadinessReport;
                      if (res.ok) {
                        handleReportUpdated(data);
                        appendWorkbenchActivity({
                          category: 'validation',
                          outcome:
                            data.overallStatus === 'ready'
                              ? 'passed'
                              : data.overallStatus === 'warning'
                              ? 'warning'
                              : 'failed',
                          title: 'On-Demand Setup Validation Script Run',
                          summary: data.summaryText,
                          durationMs: Math.round(performance.now() - started),
                          hostLabel: `${data.platform}/${data.arch}`,
                          score: data.overallScore,
                          checks: data.toolChecks.map((t) => ({
                            name: t.name,
                            status: t.status,
                            detail: t.detail,
                          })),
                          output: data.validationTranscript,
                        });
                        showToast(
                          `Validation complete — AI Readiness: ${data.overallScore}%.`
                        );
                      }
                    } catch {
                      showToast('Could not complete validation script run.');
                    }
                  }}
                  onToast={showToast}
                />
              )}
              {activeNav === 'win11_offline' && (
                <Win11OfflineBuilder
                  subView={win11SubView}
                  onSubViewChange={setWin11SubView}
                  onSavedToast={showToast}
                />
              )}
              {activeNav === 'win11_overview' && (
                <Win11OverviewAndChecklistView
                  checkedSteps={checkedSteps}
                  onToggleStep={toggleWin11ChecklistStep}
                  onResetSteps={resetWin11Checklist}
                  onJumpToBuilder={handleJumpToBuilder}
                  onToast={showToast}
                />
              )}
              {activeNav === 'installer' && <CrossPlatformInstallerView onSavedToast={showToast} />}
              {activeNav === 'setup_engines' && <SetupAndEngineView onSavedToast={showToast} />}
              {activeNav === 'doctor_research' && <DoctorAndResearchView onSavedToast={showToast} />}
              {activeNav === 'workspace' && <SavedWorkspaceView onSavedToast={showToast} />}
            </motion.div>
          </WorkbenchErrorBoundary>
        </main>
      </div>
    </div>
  );
}
