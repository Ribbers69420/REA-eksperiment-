'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  Binary,
  ClipboardList,
  Database,
  FileCode2,
  FolderGit2,
  HardDrive,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Pause,
  Play,
  ScrollText,
  ShieldCheck,
  SlidersHorizontal,
  Stethoscope,
  Sun,
  Wand2,
  X,
} from 'lucide-react';
import { OFFLINE_CHECKLIST_STEPS } from '@/lib/win11-workbench';
import type { ReadinessReport } from '@/lib/readiness-engine';
import type { SelfHealReport } from '@/lib/self-heal-engine';
import {
  resetWin11Checklist,
  toggleWin11ChecklistStep,
  updateWin11BuilderState,
  useWin11Checklist,
} from '@/lib/win11-local-store';
import {
  getRawWorkbenchEnvConfigInput,
  getWorkbenchEnvConfigSnapshot,
  saveWorkbenchEnvConfig,
  useWorkbenchEnvConfig,
} from '@/lib/workbench-env-store';
import {
  appendWorkbenchActivity,
  useWorkbenchActivityLog,
} from '@/lib/workbench-activity-store';
import { useWorkbenchTheme } from '@/lib/theme-store';
import { useFirebase } from './FirebaseProvider';
import { AiReadinessDashboard } from './AiReadinessDashboard';
import { RuntimeValidator } from './RuntimeValidator';
import type { AutonomousMaintenanceStatus } from './SelfHealPanel';
import { SetupWizard } from './SetupWizard';
import { WorkbenchActivityLog } from './WorkbenchActivityLog';
import { WorkbenchErrorBoundary } from './WorkbenchErrorBoundary';
import { Win11OfflineBuilder, Win11SubView } from './Win11OfflineBuilder';
import { Win11OverviewAndChecklistView } from './Win11OverviewAndChecklistView';
import { CrossPlatformInstallerView } from './CrossPlatformInstallerView';
import { SetupAndEngineView } from './SetupAndEngineView';
import { DoctorAndResearchView } from './DoctorAndResearchView';
import { SavedWorkspaceView } from './SavedWorkspaceView';
import { ReaRepoExplorerView } from './ReaRepoExplorerView';
import { ReaTargetInspectorView } from './ReaTargetInspectorView';

type NavSectionId =
  | 'ai_readiness'
  | 'rea_repository'
  | 'target_inspector'
  | 'runtime_validator'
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
    id: 'rea_repository',
    label: 'REA Repository',
    breadcrumb: 'morluto/rea / Targets, Tool Families, Bridges & 156 Docs',
    icon: FolderGit2,
  },
  {
    id: 'target_inspector',
    label: 'Target Inspector',
    breadcrumb: 'Studio / JS-Electron Analyzer, Binary Magic & RL AgentEnv',
    icon: Binary,
  },
  {
    id: 'runtime_validator',
    label: 'Runtime Validator',
    breadcrumb: 'Diagnostics / Live process.env Runtime Validator',
    icon: ShieldCheck,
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
  const { isDark, toggleTheme } = useWorkbenchTheme();
  const [activeNav, setActiveNav] = useState<NavSectionId>('ai_readiness');
  const [win11SubView, setWin11SubView] = useState<Win11SubView>('winrea_bundle');
  const [cachedReadinessReport, setCachedReadinessReport] = useState<ReadinessReport | null>(null);
  const [cachedSelfHealReport, setCachedSelfHealReport] = useState<SelfHealReport | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [autoMaintainEnabled, setAutoMaintainEnabled] = useState(true);
  const [maintenanceState, setMaintenanceState] = useState<{
    running: boolean;
    cycleCount: number;
    lastCheckedAt: string | null;
    totalRepairs: number;
    lastRepairNote: string | null;
  }>({
    running: false,
    cycleCount: 0,
    lastCheckedAt: null,
    totalRepairs: 0,
    lastRepairNote: null,
  });
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const maintenanceInFlightRef = useRef(false);
  const lastHealthScoreRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastMessage(msg);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  const runAutonomousMaintenanceCycle = useCallback(
    async (trigger: 'boot' | 'interval' | 'visibility' | 'runtime_error' | 'manual') => {
      if (maintenanceInFlightRef.current) return;
      maintenanceInFlightRef.current = true;
      setMaintenanceState((prev) => ({ ...prev, running: true }));
      const started = performance.now();

      try {
        const rawEnv = getRawWorkbenchEnvConfigInput();
        const res = await fetch('/api/self-heal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'auto_heal_all',
            envConfig: rawEnv ?? {},
          }),
        });
        if (!res.ok) {
          setMaintenanceState((prev) => ({ ...prev, running: false }));
          return;
        }
        const data = (await res.json()) as SelfHealReport;

        setCachedSelfHealReport(data);
        if (data.readinessReport) {
          setCachedReadinessReport(data.readinessReport);
        }

        const repairs = data.repairsApplied ?? [];
        const repairsCount = repairs.length;
        const currentClientEnv = getWorkbenchEnvConfigSnapshot();
        const norm = data.normalizedEnvConfig;
        const clientEnvDiffers =
          rawEnv === null ||
          currentClientEnv.ghidraPath !== norm.ghidraPath ||
          currentClientEnv.javaHome !== norm.javaHome ||
          currentClientEnv.hopperPath !== norm.hopperPath ||
          currentClientEnv.ghidraHeadlessMaxMem !== norm.ghidraHeadlessMaxMem ||
          currentClientEnv.reaStartupTimeoutMs !== norm.reaStartupTimeoutMs ||
          currentClientEnv.reaDecompileTimeoutSec !== norm.reaDecompileTimeoutSec ||
          currentClientEnv.reaAnalysisProvider !== norm.reaAnalysisProvider ||
          currentClientEnv.reaLogLevel !== norm.reaLogLevel;

        if (clientEnvDiffers || repairsCount > 0 || data.configCorrections.length > 0) {
          const saved = saveWorkbenchEnvConfig(norm);
          updateWin11BuilderState({
            ...(saved.ghidraPath ? { ghidraDir: saved.ghidraPath } : {}),
            ...(saved.javaHome ? { javaHome: saved.javaHome } : {}),
            maxMem: saved.ghidraHeadlessMaxMem,
            startupTimeout: saved.reaStartupTimeoutMs,
            decompileTimeout: saved.reaDecompileTimeoutSec,
          });
        }

        setMaintenanceState((prev) => ({
          running: false,
          cycleCount: prev.cycleCount + 1,
          lastCheckedAt: data.timestamp,
          totalRepairs: prev.totalRepairs + repairsCount,
          lastRepairNote: repairsCount > 0 ? repairs[0] : prev.lastRepairNote,
        }));

        const scoreChanged =
          lastHealthScoreRef.current !== null && lastHealthScoreRef.current !== data.healthScore;
        lastHealthScoreRef.current = data.healthScore;

        const shouldLog =
          trigger === 'boot' ||
          trigger === 'manual' ||
          trigger === 'runtime_error' ||
          repairsCount > 0 ||
          scoreChanged;

        if (shouldLog) {
          const triggerLabel: Record<typeof trigger, string> = {
            boot: 'Autonomous Boot Verification & Self-Heal',
            interval: 'Real-Time Autonomous Self-Heal Repair',
            visibility: 'Focus-Restore Autonomous Self-Heal',
            runtime_error: 'Runtime-Fault Autonomous Recovery',
            manual: 'Manual Autonomous Maintenance Cycle',
          };
          appendWorkbenchActivity({
            category: 'self_heal',
            outcome:
              data.detectedCount === 0 && data.dependenciesMissing === 0
                ? 'passed'
                : data.dependenciesMissing > 0
                ? 'failed'
                : 'warning',
            title: triggerLabel[trigger],
            summary:
              repairsCount > 0
                ? `Auto-repaired ${repairsCount} item(s) · Health ${data.healthScore}% · ${data.dependenciesHealthy}/${data.dependenciesTotal} deps verified.`
                : `Health ${data.healthScore}% · AI Readiness ${data.readinessReport?.overallScore ?? 100}% · ${data.dependenciesHealthy}/${data.dependenciesTotal} packages healthy.`,
            durationMs: Math.round(performance.now() - started),
            hostLabel: data.readinessReport
              ? `${data.readinessReport.platform}/${data.readinessReport.arch}`
              : undefined,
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
            output:
              repairsCount > 0
                ? `[AUTO-REPAIRS]\n${repairs.map((r) => `  - ${r}`).join('\n')}\n\n${data.executionLog}`
                : data.executionLog,
          });
        }

        if (repairsCount > 0) {
          showToast(
            `Autonomous Guardian auto-repaired ${repairsCount} issue(s) — Health: ${data.healthScore}%.`
          );
        } else if (trigger === 'manual') {
          showToast(
            `Autonomous Maintenance verified — Health: ${data.healthScore}% (${data.dependenciesHealthy}/${data.dependenciesTotal} deps).`
          );
        }
      } catch {
        setMaintenanceState((prev) => ({ ...prev, running: false }));
      } finally {
        maintenanceInFlightRef.current = false;
      }
    },
    [showToast]
  );

  // Run initial autonomous boot check immediately on mount via timer callback (avoids sync setState in effect)
  useEffect(() => {
    const bootTimer = window.setTimeout(() => {
      void runAutonomousMaintenanceCycle('boot');
    }, 0);
    return () => {
      window.clearTimeout(bootTimer);
    };
  }, [runAutonomousMaintenanceCycle]);

  // Real-time autonomous maintenance loop (20s interval + tab focus restore)
  useEffect(() => {
    if (!autoMaintainEnabled) return;
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void runAutonomousMaintenanceCycle('interval');
      }
    }, 20000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void runAutonomousMaintenanceCycle('visibility');
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [autoMaintainEnabled, runAutonomousMaintenanceCycle]);

  // Passive runtime error detector recording unexpected client faults and triggering auto-recovery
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
      if (autoMaintainEnabled) {
        void runAutonomousMaintenanceCycle('runtime_error');
      }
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
      if (autoMaintainEnabled) {
        void runAutonomousMaintenanceCycle('runtime_error');
      }
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, [autoMaintainEnabled, runAutonomousMaintenanceCycle]);

  const maintenanceStatus: AutonomousMaintenanceStatus = {
    enabled: autoMaintainEnabled,
    ...maintenanceState,
  };

  const checklistTotal = OFFLINE_CHECKLIST_STEPS.length;
  const checklistDone = OFFLINE_CHECKLIST_STEPS.filter((s) => Boolean(checkedSteps[s.id])).length;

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
      ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300'
      : readinessSummary?.status === 'warning'
      ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
      : 'bg-red-100 dark:bg-red-950/70 text-red-800 dark:text-red-300';

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
        <div className="h-14 px-5 flex items-center border-b border-slate-200 dark:border-slate-800">
          <span className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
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
                    ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700/80 hover:text-slate-900 dark:hover:text-slate-100'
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
                  <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 shrink-0">
                    Saved
                  </span>
                )}
                {item.id === 'activity_log' && activityEntries.length > 0 && (
                  <span className="font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0">
                    {activityEntries.length}
                  </span>
                )}
                {item.id === 'win11_overview' && (
                  <span
                    className={`font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                      checklistDone === checklistTotal
                        ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {checklistDone}/{checklistTotal}
                  </span>
                )}
                {item.id === 'workspace' && user && (
                  <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {configs.length + runbooks.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3.5 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs text-slate-500 dark:text-slate-400">
          <div className="p-2.5 rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    autoMaintainEnabled ? 'bg-emerald-600 animate-pulse' : 'bg-amber-500'
                  }`}
                />
                Auto-Maintain: {autoMaintainEnabled ? 'Active' : 'Paused'}
              </span>
              <button
                type="button"
                aria-label={
                  autoMaintainEnabled
                    ? 'Pause autonomous maintenance'
                    : 'Resume autonomous maintenance'
                }
                onClick={() => setAutoMaintainEnabled((prev) => !prev)}
                className="p-1 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-700 rounded transition-colors"
              >
                {autoMaintainEnabled ? (
                  <Pause className="w-3 h-3" />
                ) : (
                  <Play className="w-3 h-3" />
                )}
              </button>
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              <span>Cycle #{maintenanceState.cycleCount}</span>
              <span>{maintenanceState.totalRepairs} repairs</span>
            </div>
          </div>
          <div className="px-0.5 space-y-0.5">
            <div className="font-medium text-slate-700 dark:text-slate-300">morluto/rea · Docs Aligned</div>
            <div className="font-mono tabular-nums">Node 22.23.4+ · Ghidra 12.2+</div>
          </div>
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
              className="relative w-64 max-w-[80vw] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col z-10"
            >
              <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
                <span className="text-base font-semibold text-slate-900 dark:text-slate-100">REA Workbench</span>
                <button
                  type="button"
                  aria-label="Close navigation menu"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-2 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-md"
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
                          ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700/80 hover:text-slate-900 dark:hover:text-slate-100'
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
                        <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 shrink-0">
                          Saved
                        </span>
                      )}
                      {item.id === 'activity_log' && activityEntries.length > 0 && (
                        <span className="font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0">
                          {activityEntries.length}
                        </span>
                      )}
                      {item.id === 'win11_overview' && (
                        <span className="font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 shrink-0">
                          {checklistDone}/{checklistTotal}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
              <div className="p-3.5 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        autoMaintainEnabled ? 'bg-emerald-600 animate-pulse' : 'bg-amber-500'
                      }`}
                    />
                    Auto-Maintain: {autoMaintainEnabled ? 'Active' : 'Paused'}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums">
                    #{maintenanceState.cycleCount}
                  </span>
                </div>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (SaaS Dashboard Contract: Breadcrumb on left, 1 primary action on right) */}
        <header className="h-14 px-4 sm:px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300 truncate">
              {activeMeta.breadcrumb}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-pressed={isDark}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              {isDark ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              )}
            </button>
            {user ? (
              <div className="flex items-center gap-3">
                <span className="hidden sm:inline text-xs text-slate-600 dark:text-slate-300 max-w-[180px] truncate">
                  {user.email}
                </span>
                <button
                  type="button"
                  onClick={signOutUser}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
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
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                {signingIn ? 'Signing in...' : 'Sign in'}
              </button>
            )}
          </div>
        </header>

        {authError && (
          <div className="px-4 sm:px-6 py-2.5 bg-red-50 dark:bg-red-950/40 border-b border-red-200 dark:border-red-800/70 flex items-center justify-between gap-4 text-xs text-red-800 dark:text-red-300">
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
            className="px-4 sm:px-6 py-2.5 bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-800/70 text-xs font-medium text-emerald-900 dark:text-emerald-200"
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
                  maintenanceStatus={maintenanceStatus}
                  onToggleAutoMaintain={() => setAutoMaintainEnabled((prev) => !prev)}
                  onRunMaintenanceNow={() => void runAutonomousMaintenanceCycle('manual')}
                  onReportUpdated={handleReportUpdated}
                  onSelfHealUpdated={setCachedSelfHealReport}
                  onOpenRuntimeValidator={() => handleSelectNav('runtime_validator')}
                  onOpenSetupWizard={() => handleSelectNav('setup_wizard')}
                  onOpenActivityLog={() => handleSelectNav('activity_log')}
                  onToast={showToast}
                />
              )}
              {activeNav === 'rea_repository' && (
                <ReaRepoExplorerView
                  onOpenInspector={() => handleSelectNav('target_inspector')}
                  onToast={showToast}
                />
              )}
              {activeNav === 'target_inspector' && (
                <ReaTargetInspectorView onToast={showToast} />
              )}
              {activeNav === 'runtime_validator' && (
                <RuntimeValidator
                  mode="full"
                  onOpenSetupWizard={() => handleSelectNav('setup_wizard')}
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
                          reaLogLevel: persistedEnv.reaLogLevel,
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
