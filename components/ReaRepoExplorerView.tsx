'use client';

import React, { useCallback, useMemo, useState } from 'react';
import Markdown from 'react-markdown';
import {
  BookOpen,
  Boxes,
  Check,
  Code2,
  Copy,
  ExternalLink,
  FileText,
  FolderGit2,
  Layers,
  Loader2,
  Search,
  ShieldAlert,
  Sparkles,
  Terminal,
  Wrench,
} from 'lucide-react';
import {
  buildToolFamilyScopeEnv,
  isWorkflowAdvertised,
  REA_BRIDGES,
  REA_DOCUMENTATION_SECTIONS,
  REA_GUIDED_WORKFLOWS,
  REA_MANAGED_SKILLS,
  REA_REPO_META,
  REA_ROOT_DOCS,
  REA_SHOWCASES,
  REA_SUPPORTED_TARGETS,
  REA_TARGET_CATEGORIES,
  REA_TOOL_FAMILIES,
  REA_TOOL_FAMILY_IDS,
  renderGuidedWorkflowArtifacts,
  type ReaGuidedWorkflowSpec,
  type ReaTargetCategoryId,
  type ReaToolFamilyId,
} from '@/lib/rea-repo-catalog';
import {
  buildCorpusReconciliationManifest,
  REA_UPSTREAM_PROVENANCE,
  type CorpusMembership,
} from '@/lib/rea-corpus-reconciliation';
import { CodeArtifactBox } from './CodeArtifactBox';

type RepoSubTab = 'overview' | 'targets' | 'tools_workflows' | 'docs_skills';
type CorpusFilterMode =
  | 'guide_union'
  | 'upstream_129'
  | 'shared_125'
  | 'upstream_only_4'
  | 'extended_only_31'
  | 'skills_9';

interface LoadedDocState {
  path: string;
  revision: string;
  commitSha?: string;
  source:
    | 'github_pinned_commit'
    | 'local_offline_snapshot'
    | 'local_offline_companion_snapshot'
    | 'missing_original';
  provenance:
    | 'verified_original_github_commit'
    | 'pinned_local_snapshot_verified'
    | 'workbench_companion_reference'
    | 'missing_original_on_disk';
  originalAvailable: boolean;
  originalSha256: string | null;
  originalByteLength: number | null;
  githubUrl: string;
  content: string | null;
  companionGuide?: string;
  byteLength: number;
  truncated: boolean;
  httpStatus?: number;
  offlineOnly?: boolean;
}

interface ReaRepoExplorerViewProps {
  onOpenInspector: () => void;
  onToast: (message: string) => void;
}

export function ReaRepoExplorerView({ onOpenInspector, onToast }: ReaRepoExplorerViewProps) {
  const [subTab, setSubTab] = useState<RepoSubTab>('overview');
  const [targetCategory, setTargetCategory] = useState<ReaTargetCategoryId | 'all'>('all');
  const [targetSearch, setTargetSearch] = useState('');

  // Tool family scoping & guided workflow state
  const [selectedFamilies, setSelectedFamilies] = useState<ReaToolFamilyId[]>(() =>
    REA_TOOL_FAMILIES.filter((f) => f.defaultSelected).map((f) => f.id)
  );
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<ReaGuidedWorkflowSpec['id']>('investigate_feature');
  const [workflowArgs, setWorkflowArgs] = useState<Record<string, string>>({
    feature: 'clipboard bridge and offline search',
    document: 'Notes',
  });
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Live official docs & skills viewer state
  const [docSearch, setDocSearch] = useState('');
  const [corpusFilter, setCorpusFilter] = useState<CorpusFilterMode>('guide_union');
  const [offlineOnly, setOfflineOnly] = useState(false);
  const [activeDocPath, setActiveDocPath] = useState<string>('README.md');
  const [loadedDoc, setLoadedDoc] = useState<LoadedDocState | null>(null);
  const [docLoading, setDocLoading] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);

  const selectedFamilySet = useMemo(() => new Set<ReaToolFamilyId>(selectedFamilies), [selectedFamilies]);
  const corpusManifest = useMemo(() => buildCorpusReconciliationManifest(), []);

  const reconciledGuideCount = corpusManifest.counts.guideUnionTotal;
  const upstreamTagCount = corpusManifest.counts.upstreamTagGuides;
  const extendedOnlyCount = corpusManifest.counts.extendedOnlyGuides;
  const totalBridgeFiles = useMemo(
    () => REA_BRIDGES.reduce((acc, b) => acc + b.fileCount, 0),
    []
  );

  const fetchOfficialDoc = useCallback(async (repoPath: string, forceOffline?: boolean) => {
    setActiveDocPath(repoPath);
    setDocLoading(true);
    setDocError(null);
    const useOffline = typeof forceOffline === 'boolean' ? forceOffline : offlineOnly;
    try {
      const qs = new URLSearchParams({ path: repoPath });
      if (useOffline) qs.set('offlineOnly', '1');
      const res = await fetch(`/api/rea-docs?${qs.toString()}`);
      const data = await res.json();
      if (res.status === 404 && data?.provenance === 'missing_original_on_disk') {
        setLoadedDoc({ ...(data as LoadedDocState), httpStatus: res.status });
        setDocError(null);
      } else if (!res.ok) {
        setDocError(data?.error || 'Could not load document.');
        setLoadedDoc(null);
      } else {
        setLoadedDoc({ ...(data as LoadedDocState), httpStatus: res.status });
      }
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Network error loading document.');
      setLoadedDoc(null);
    } finally {
      setDocLoading(false);
    }
  }, [offlineOnly]);

  const handleSelectSubTab = (next: RepoSubTab) => {
    setSubTab(next);
    if (next === 'docs_skills' && (!loadedDoc || loadedDoc.path !== activeDocPath)) {
      void fetchOfficialDoc(activeDocPath);
    }
  };

  const handleOpenDocGuide = (repoPath: string) => {
    setActiveDocPath(repoPath);
    setSubTab('docs_skills');
    void fetchOfficialDoc(repoPath);
  };

  const handleCopyText = async (key: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      onToast(`Copied ${label} to clipboard.`);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onToast('Clipboard unavailable — select and copy manually.');
    }
  };

  const filteredTargets = useMemo(() => {
    const q = targetSearch.trim().toLowerCase();
    return REA_SUPPORTED_TARGETS.filter((item) => {
      if (targetCategory !== 'all' && item.category !== targetCategory) return false;
      if (!q) return true;
      return (
        item.target.toLowerCase().includes(q) ||
        item.extracts.toLowerCase().includes(q) ||
        item.requirements.toLowerCase().includes(q)
      );
    });
  }, [targetCategory, targetSearch]);

  const filteredReconciledGuides = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    const matchMembership = (m: CorpusMembership): boolean => {
      if (corpusFilter === 'guide_union') {
        return m === 'SHARED_125' || m === 'TAG_6_10_1_ONLY_4' || m === 'EXTENDED_ONLY_31';
      }
      if (corpusFilter === 'upstream_129') {
        return m === 'SHARED_125' || m === 'TAG_6_10_1_ONLY_4';
      }
      if (corpusFilter === 'shared_125') return m === 'SHARED_125';
      if (corpusFilter === 'upstream_only_4') return m === 'TAG_6_10_1_ONLY_4';
      if (corpusFilter === 'extended_only_31') return m === 'EXTENDED_ONLY_31';
      return false;
    };

    const grouped = new Map<string, typeof corpusManifest.entries>();
    for (const entry of corpusManifest.entries) {
      if (!matchMembership(entry.membership)) continue;
      if (
        q &&
        !entry.title.toLowerCase().includes(q) &&
        !entry.repoPath.toLowerCase().includes(q) &&
        !entry.section.toLowerCase().includes(q)
      ) {
        continue;
      }
      const list = grouped.get(entry.section) ?? [];
      list.push(entry);
      grouped.set(entry.section, list);
    }
    return Array.from(grouped.entries()).map(([section, items]) => ({ section, items }));
  }, [corpusManifest, corpusFilter, docSearch]);

  const filteredSkills = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    if (!q) return REA_MANAGED_SKILLS;
    return REA_MANAGED_SKILLS.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.repoPath.toLowerCase().includes(q) ||
        s.role.toLowerCase().includes(q)
    );
  }, [docSearch]);

  const activeWorkflow = useMemo(
    () => REA_GUIDED_WORKFLOWS.find((w) => w.id === selectedWorkflowId) || REA_GUIDED_WORKFLOWS[0],
    [selectedWorkflowId]
  );

  const renderedWorkflow = useMemo(
    () => renderGuidedWorkflowArtifacts(activeWorkflow, workflowArgs, selectedFamilySet),
    [activeWorkflow, workflowArgs, selectedFamilySet]
  );

  const scopeEnvLine = useMemo(() => buildToolFamilyScopeEnv(selectedFamilySet), [selectedFamilySet]);

  const toggleFamily = (id: ReaToolFamilyId) => {
    setSelectedFamilies((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Sub-Navigation */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1.5 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium text-blue-700 dark:text-blue-400">{REA_REPO_META.fullName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">v{REA_REPO_META.version}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{REA_SUPPORTED_TARGETS.length} Targets</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{REA_TOOL_FAMILY_IDS.length} Tool Families</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{reconciledGuideCount} Reconciled Guides ({upstreamTagCount} Tag 6.10.1 + {extendedOnlyCount} Ext)</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
            Reverse Engineer Anything Repository Hub
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Interactive mirror of <span className="font-mono">github.com/morluto/rea</span> pinned to <span className="font-mono">rea-agents-6.10.1</span>: browse all {REA_SUPPORTED_TARGETS.length} supported target formats, configure the {REA_TOOL_FAMILY_IDS.length} MCP tool families and 6 guided investigation workflows, inspect all {totalBridgeFiles} native/runtime bridge modules, and verify reconciled guides and skills directly.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenInspector}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Wrench className="w-3.5 h-3.5" />
            Open Target Inspector
          </button>
          <a
            href={REA_REPO_META.githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <FolderGit2 className="w-3.5 h-3.5" />
            morluto/rea
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* Segmented Control Bar */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg w-fit max-w-full">
        {(
          [
            { id: 'overview', label: 'Overview & Bridges', icon: FolderGit2 },
            { id: 'targets', label: `Supported Targets (${REA_SUPPORTED_TARGETS.length})`, icon: Boxes },
            { id: 'tools_workflows', label: 'Tool Families & Workflows', icon: Layers },
            { id: 'docs_skills', label: `Docs (${reconciledGuideCount}) & Skills (${REA_MANAGED_SKILLS.length})`, icon: BookOpen },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleSelectSubTab(tab.id)}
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

      {/* SUB-TAB 1: OVERVIEW, QUICK START, SHOWCASES & BRIDGES */}
      {subTab === 'overview' && (
        <div className="space-y-6">
          {/* Quantitative Architecture Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">Supported Targets</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {REA_SUPPORTED_TARGETS.length}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-400">
                Native, JS/Electron, .NET, Android, Firmware &amp; ML models
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">MCP Tool Families</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {REA_TOOL_FAMILY_IDS.length}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-400">
                Plus 6 guided MCP workflows &amp; session completions
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">Native &amp; Runtime Bridges</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {totalBridgeFiles}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-400">
                Across {REA_BRIDGES.length} subsystems (Ghidra, Hopper, IDA, JADX, AgentEnv)
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">Reconciled Docs &amp; Skills</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {corpusManifest.counts.totalReconciledPaths}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-400">
                {upstreamTagCount} tag 6.10.1 + {extendedOnlyCount} ext guides ({REA_DOCUMENTATION_SECTIONS.length} sections) + {REA_MANAGED_SKILLS.length} skills + 4 root
              </div>
            </div>
          </div>

          {/* Provenance & Quick Start */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <section className="xl:col-span-7 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800/80">
                <div className="flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-slate-600 dark:text-slate-400" />
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Official CLI &amp; MCP Quick Start
                  </h2>
                </div>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  rea-agents@{REA_REPO_META.version}
                </span>
              </div>

              <div className="space-y-3">
                {[
                  {
                    id: 'setup',
                    label: '1. Register MCP server & managed skill with your AI assistant',
                    cmd: 'npx rea-agents setup',
                  },
                  {
                    id: 'js_cli',
                    label: '2. Engine-free static JavaScript / Electron / ASAR analysis',
                    cmd: 'npx -y rea-agents@latest analyze-javascript-application /absolute/path/to/app --json',
                  },
                  {
                    id: 'providers',
                    label: '3. Inspect active providers, capabilities, and readiness doctor',
                    cmd: 'rea providers --json && rea capabilities --json && rea doctor --json',
                  },
                  {
                    id: 'update',
                    label: '4. Update global npm/Bun installation or refresh npx setup',
                    cmd: 'rea update',
                  },
                ].map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        {item.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyText(item.id, item.cmd, 'CLI command')}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors whitespace-nowrap shrink-0"
                      >
                        {copiedKey === item.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="text-xs font-mono text-slate-900 dark:text-slate-100 overflow-x-auto">
                      <code>{item.cmd}</code>
                    </pre>
                  </div>
                ))}
              </div>
            </section>

            <section className="xl:col-span-5 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800/80">
                <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Official Distribution &amp; Lawful Scope
                </h2>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {REA_REPO_META.securityNotice}
              </p>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800/80">
                  <span className="text-slate-500 dark:text-slate-400">Node.js Gate</span>
                  <span className="font-mono text-slate-900 dark:text-slate-100">22.23.4+ / 24.22.1+ / 26.12.1+</span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800/80">
                  <span className="text-slate-500 dark:text-slate-400">AgentEnv Compatibility</span>
                  <span className="font-mono text-slate-900 dark:text-slate-100">v{REA_REPO_META.agentEnvVersion} (Python 3.12)</span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800/80">
                  <span className="text-slate-500 dark:text-slate-400">Plugin Distribution</span>
                  <span className="font-mono text-slate-900 dark:text-slate-100">Claude · Codex · Cursor · skills.sh</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {REA_ROOT_DOCS.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => handleOpenDocGuide(doc.repoPath)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Read {doc.title}
                  </button>
                ))}
              </div>
            </section>
          </div>

          {/* Official Showcases */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between gap-4 pb-2.5 border-b border-slate-100 dark:border-slate-800/80">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Official Clean-Room Showcases
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Published verification case studies from morluto/rea demonstrating evidence-backed reconstruction
                </p>
              </div>
              <a
                href={REA_REPO_META.showcaseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
              >
                All Showcases
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {REA_SHOWCASES.map((sc) => (
                <article
                  key={sc.id}
                  className="p-4 rounded-md bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="text-xs text-slate-500 dark:text-slate-400">{sc.targetType}</div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {sc.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {sc.summary}
                    </p>
                    <div className="text-xs font-mono text-slate-700 dark:text-slate-300 pt-1">
                      {sc.verificationMetric}
                    </div>
                  </div>
                  <div className="space-y-2 pt-2 border-t border-slate-200/80 dark:border-slate-700/70">
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      Tools: {sc.workflowTools.join(' · ')}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <a
                        href={sc.caseStudyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-blue-700 dark:text-blue-400 hover:underline"
                      >
                        Case study
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      {sc.repoUrl && (
                        <a
                          href={sc.repoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300 hover:underline"
                        >
                          Reconstruction repo
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>

          {/* All 12 Bridge Subsystems (39 files) */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Analysis &amp; Runtime Bridge Subsystems ({REA_BRIDGES.length} Subsystems · {totalBridgeFiles} Source Files)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Complete inventory of <span className="font-mono">bridge/</span> adapters connecting REA to native decompilers, debuggers, and AgentEnv
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                    <th className="py-2.5 px-4 font-medium">Subsystem</th>
                    <th className="py-2.5 px-4 font-medium">Path &amp; Language</th>
                    <th className="py-2.5 px-4 font-medium">Files</th>
                    <th className="py-2.5 px-4 font-medium">Role &amp; Host Support</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {REA_BRIDGES.map((bridge) => (
                    <tr
                      key={bridge.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors align-top"
                    >
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {bridge.name}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono text-slate-800 dark:text-slate-200">{bridge.directory}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{bridge.language}</div>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {bridge.fileCount}
                      </td>
                      <td className="py-3 px-4 space-y-1">
                        <div className="text-slate-700 dark:text-slate-300 leading-relaxed">{bridge.role}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Hosts: {bridge.supportedHosts} · Key files: <span className="font-mono">{bridge.files.slice(0, 3).join(', ')}{bridge.files.length > 3 ? ` +${bridge.files.length - 3} more` : ''}</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* SUB-TAB 2: ALL 55 SUPPORTED TARGETS */}
      {subTab === 'targets' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="p-5 border-b border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Complete Supported Targets &amp; Requirements Matrix ({filteredTargets.length}/{REA_SUPPORTED_TARGETS.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Synced directly with <span className="font-mono">docs/reference/supported-targets.md</span> — click any guide to read full documentation
                </p>
              </div>
              <div className="relative w-full md:w-72">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  aria-label="Filter supported targets"
                  value={targetSearch}
                  onChange={(e) => setTargetSearch(e.target.value)}
                  placeholder="Filter by format, tool, or requirement..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg w-fit max-w-full">
              {REA_TARGET_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setTargetCategory(cat.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    targetCategory === cat.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {filteredTargets.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No target formats match &ldquo;{targetSearch}&rdquo;
              </p>
              <button
                type="button"
                onClick={() => {
                  setTargetSearch('');
                  setTargetCategory('all');
                }}
                className="px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                    <th className="py-2.5 px-4 font-medium">Target Format</th>
                    <th className="py-2.5 px-4 font-medium">Extracted Evidence</th>
                    <th className="py-2.5 px-4 font-medium">Requirements &amp; Engine</th>
                    <th className="py-2.5 px-4 font-medium text-right">Official Guide</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredTargets.map((item) => (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors align-top"
                    >
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {item.target}
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300 leading-relaxed">
                        {item.extracts}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-400 leading-relaxed">
                        {item.requirements}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {item.docSource ? (
                          <button
                            type="button"
                            onClick={() => handleOpenDocGuide(`docs/${item.docSource}`)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded transition-colors"
                          >
                            <BookOpen className="w-3 h-3" />
                            Read Guide
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400 dark:text-slate-500">Built-in</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* SUB-TAB 3: 19 TOOL FAMILIES & 6 GUIDED MCP WORKFLOWS */}
      {subTab === 'tools_workflows' && (
        <div className="space-y-6">
          {/* Tool Family Scope Builder */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800/80">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Interactive <span className="font-mono">REA_MCP_TOOL_FAMILIES</span> Scope Configurator ({selectedFamilies.length}/{REA_TOOL_FAMILY_IDS.length} Active)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Select tool families to minimize MCP context tokens for Codex, Claude Code, Cursor, or local LLMs. Guided workflows automatically reflect your active scope.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedFamilies([...REA_TOOL_FAMILY_IDS])}
                  className="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded transition-colors"
                >
                  Select All 19
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedFamilies(['session', 'enhanced', 'application', 'artifact'])}
                  className="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded transition-colors"
                >
                  JS/Electron Minimal
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedFamilies(['session', 'direct', 'enhanced', 'native', 'artifact'])}
                  className="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded transition-colors"
                >
                  Native Binary Core
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {REA_TOOL_FAMILIES.map((fam) => {
                const checked = selectedFamilySet.has(fam.id);
                return (
                  <button
                    key={fam.id}
                    type="button"
                    aria-pressed={checked}
                    onClick={() => toggleFamily(fam.id)}
                    className={`min-w-0 overflow-hidden text-left p-3.5 rounded-md border transition-colors space-y-1.5 ${
                      checked
                        ? 'bg-blue-50/70 dark:bg-blue-950/35 border-blue-300 dark:border-blue-800'
                        : 'bg-slate-50/50 dark:bg-slate-950/40 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {fam.id}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                        {fam.domain} · {checked ? 'Advertised' : 'Disabled'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed break-words">
                      {fam.summary}
                    </p>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                      {fam.sampleTools.join(', ')}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="p-3 rounded-md bg-slate-900 dark:bg-slate-950 border border-slate-800 flex items-center justify-between gap-3">
              <pre className="text-xs font-mono text-slate-100 overflow-x-auto">
                <code>{scopeEnvLine}</code>
              </pre>
              <button
                type="button"
                onClick={() => void handleCopyText('scope_env', scopeEnvLine, 'REA_MCP_TOOL_FAMILIES')}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-100 bg-slate-800 hover:bg-slate-700 rounded transition-colors whitespace-nowrap shrink-0"
              >
                {copiedKey === 'scope_env' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                Copy Env
              </button>
            </div>
          </section>

          {/* 6 Guided MCP Workflows Renderer */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <section className="xl:col-span-5 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800/80">
                <Sparkles className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  6 Guided MCP Investigation Workflows
                </h2>
              </div>

              <div className="space-y-2">
                {REA_GUIDED_WORKFLOWS.map((wf) => {
                  const active = wf.id === activeWorkflow.id;
                  const advertised = isWorkflowAdvertised(wf, selectedFamilySet);
                  return (
                    <button
                      key={wf.id}
                      type="button"
                      onClick={() => setSelectedWorkflowId(wf.id)}
                      className={`w-full text-left p-3 rounded-md border transition-colors space-y-1 ${
                        active
                          ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-300 dark:border-blue-800'
                          : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {wf.id}
                        </span>
                        <span
                          className={`text-[11px] font-medium ${
                            advertised
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {advertised ? 'Advertised' : 'Requires Families'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400">{wf.description}</p>
                    </button>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-3">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Prompt Arguments ({activeWorkflow.id})
                </h3>
                {activeWorkflow.arguments.map((arg) => (
                  <div key={arg.name} className="space-y-1">
                    <label
                      htmlFor={`wf-arg-${arg.name}`}
                      className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      <span>
                        {arg.label}{' '}
                        {arg.required && <span className="text-blue-700 dark:text-blue-400">*</span>}
                      </span>
                      {arg.completionSource && (
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          completion: {arg.completionSource}
                        </span>
                      )}
                    </label>
                    <input
                      id={`wf-arg-${arg.name}`}
                      type="text"
                      value={workflowArgs[arg.name] ?? ''}
                      onChange={(e) =>
                        setWorkflowArgs((prev) => ({ ...prev, [arg.name]: e.target.value }))
                      }
                      placeholder={arg.placeholder}
                      className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                ))}
              </div>
            </section>

            <section className="xl:col-span-7 min-w-0 space-y-4">
              {!renderedWorkflow.advertised && (
                <div
                  role="alert"
                  className="p-3.5 text-xs text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-lg"
                >
                  This workflow is omitted from <span className="font-mono">prompts/list</span> under your current{' '}
                  <span className="font-mono">REA_MCP_TOOL_FAMILIES</span> selection. Enable required families:{' '}
                  <span className="font-mono font-semibold">{renderedWorkflow.missingFamilies.join(', ')}</span>.
                </div>
              )}

              <CodeArtifactBox
                filename={`${activeWorkflow.id}-workflow.md`}
                languageLabel="Guided MCP Prompt"
                code={renderedWorkflow.renderedPrompt}
              />

              <CodeArtifactBox
                filename={`${activeWorkflow.id}-cli.sh`}
                languageLabel="REA CLI Command"
                code={renderedWorkflow.cliCommand}
              />

              <CodeArtifactBox
                filename={`${activeWorkflow.id}-prompts-get.json`}
                languageLabel="MCP JSON-RPC prompts/get"
                code={renderedWorkflow.mcpGetRequestJson}
              />
            </section>
          </div>
        </div>
      )}

      {/* SUB-TAB 4: RECONCILED CORPUS (129 UPSTREAM VS 156 EXTENDED = 160 UNION + 9 SKILLS) */}
      {subTab === 'docs_skills' && (
        <div className="space-y-4">
          {/* Reconciled Corpus Provenance & Filter Strip */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 text-xs">
              <div className="space-y-0.5">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  Programmatically Reconciled REA Corpus ({corpusManifest.counts.guideUnionTotal} Guide Union + {corpusManifest.counts.managedSkills} Skills + {corpusManifest.counts.rootDocs} Root Docs)
                </div>
                <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  Pinned {REA_UPSTREAM_PROVENANCE.tag} · commit {REA_UPSTREAM_PROVENANCE.commitSha.slice(0, 12)} · {corpusManifest.counts.bundledLocalSnapshots}/142 upstream files bundled locally on disk · License: {REA_UPSTREAM_PROVENANCE.license}
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={offlineOnly}
                  onChange={(e) => {
                    const nextVal = e.target.checked;
                    setOfflineOnly(nextVal);
                    void fetchOfficialDoc(activeDocPath, nextVal);
                  }}
                />
                Offline-Only Mode (Fail Closed)
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg w-fit max-w-full">
              {(
                [
                  { id: 'guide_union', label: `Guide Union (${corpusManifest.counts.guideUnionTotal})` },
                  { id: 'upstream_129', label: `Upstream 6.10.1 (${corpusManifest.counts.upstreamTagGuides})` },
                  { id: 'shared_125', label: `Shared (${corpusManifest.counts.sharedGuides})` },
                  { id: 'upstream_only_4', label: `Upstream-Only (${corpusManifest.counts.upstreamTagOnlyGuides})` },
                  { id: 'extended_only_31', label: `Extended (${corpusManifest.counts.extendedOnlyGuides})` },
                  { id: 'skills_9', label: `Skills (${corpusManifest.counts.managedSkills})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setCorpusFilter(f.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    corpusFilter === f.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Left Index */}
            <section className="xl:col-span-4 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-4">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  aria-label="Search official documentation and skills"
                  value={docSearch}
                  onChange={(e) => setDocSearch(e.target.value)}
                  placeholder="Search 160 reconciled guides & 9 skills..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="max-h-[680px] overflow-y-auto pr-1 space-y-4">
                {/* Root Repo Files */}
                {corpusFilter === 'guide_union' && (
                  <div className="space-y-1">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 px-2">
                      Repository Root ({REA_ROOT_DOCS.length})
                    </div>
                    {REA_ROOT_DOCS.map((doc) => {
                      const active = activeDocPath === doc.repoPath;
                      return (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => void fetchOfficialDoc(doc.repoPath)}
                          className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs transition-colors flex items-center justify-between gap-2 ${
                            active
                              ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 font-medium'
                              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <span className="truncate font-mono">{doc.title}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Managed Skill Bundle */}
                {(corpusFilter === 'guide_union' || corpusFilter === 'skills_9') &&
                  filteredSkills.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 px-2">
                        Managed Agent Skill Bundle ({filteredSkills.length})
                      </div>
                      {filteredSkills.map((sk) => {
                        const active = activeDocPath === sk.repoPath;
                        return (
                          <button
                            key={sk.id}
                            type="button"
                            onClick={() => void fetchOfficialDoc(sk.repoPath)}
                            className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs transition-colors block ${
                              active
                                ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 font-medium'
                                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <div className="truncate">{sk.title}</div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                {/* Reconciled Guide Sections */}
                {corpusFilter !== 'skills_9' &&
                  filteredReconciledGuides.map((sec) => (
                    <div key={sec.section} className="space-y-1">
                      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 px-2">
                        {sec.section} ({sec.items.length})
                      </div>
                      {sec.items.map((item) => {
                        const active = activeDocPath === item.repoPath;
                        return (
                          <button
                            key={item.repoPath}
                            type="button"
                            onClick={() => void fetchOfficialDoc(item.repoPath)}
                            className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs transition-colors flex items-center justify-between gap-2 ${
                              active
                                ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 font-medium'
                                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <span className="truncate">{item.title}</span>
                            {item.membership === 'TAG_6_10_1_ONLY_4' && (
                              <span className="text-[10px] font-mono text-amber-700 dark:text-amber-400 shrink-0">
                                tag-only
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ))}
              </div>
            </section>

            {/* Right Live Official Document Reader */}
            <section className="xl:col-span-8 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800/80">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <Code2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="font-mono truncate">{activeDocPath}</span>
                    {loadedDoc && (
                      <>
                        <span aria-hidden="true">·</span>
                        {loadedDoc.originalAvailable ? (
                          <span className="px-2 py-0.5 text-[11px] font-medium rounded border bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800">
                            Verified Original ({loadedDoc.revision})
                            {loadedDoc.originalSha256 ? ` · SHA-256 ${loadedDoc.originalSha256.slice(0, 12)}…` : ''}
                          </span>
                        ) : loadedDoc.provenance === 'workbench_companion_reference' ? (
                          <span className="px-2 py-0.5 text-[11px] font-medium rounded border bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800">
                            Local Offline Reference (SHA-256 Verified · Non-Original)
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 text-[11px] font-medium rounded border bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800">
                            Original Not Bundled (HTTP {loadedDoc.httpStatus} at {loadedDoc.revision})
                          </span>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{(loadedDoc.byteLength / 1024).toFixed(1)} KB</span>
                      </>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {loadedDoc && (loadedDoc.content || loadedDoc.companionGuide) && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyText(
                          'doc_md',
                          loadedDoc.content ?? loadedDoc.companionGuide ?? '',
                          activeDocPath
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded transition-colors"
                    >
                      {copiedKey === 'doc_md' ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      {loadedDoc.originalAvailable ? 'Copy Original Markdown' : 'Copy Offline Note'}
                    </button>
                  )}
                  <a
                    href={`${REA_REPO_META.githubUrl}/blob/${REA_UPSTREAM_PROVENANCE.commitSha}/${activeDocPath}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded transition-colors"
                  >
                    Open Pinned Commit
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              {docLoading ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading pinned morluto/rea ({REA_UPSTREAM_PROVENANCE.commitSha.slice(0, 12)}) document...
                </div>
              ) : docError ? (
                <div
                  role="alert"
                  className="p-4 text-xs text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 rounded-md"
                >
                  {docError}
                </div>
              ) : loadedDoc ? (
                <div className="space-y-4">
                  {!loadedDoc.originalAvailable && (
                    <div
                      role="status"
                      className="p-3.5 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-900 dark:text-amber-200 space-y-1"
                    >
                      <div className="font-semibold">
                        {loadedDoc.provenance === 'workbench_companion_reference'
                          ? 'Serving verified local workbench companion reference (non-original upstream markdown)'
                          : `Original upstream file is not bundled locally (HTTP ${loadedDoc.httpStatus} for ${loadedDoc.revision})`}
                      </div>
                      <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                        {offlineOnly
                          ? 'Offline-Only fail-closed mode is active; live GitHub fetches are blocked.'
                          : 'Showing local companion reference instead of fabricating original upstream raw bytes.'}
                      </p>
                    </div>
                  )}
                  <div className="min-w-0 max-w-full break-words space-y-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed [&_h1]:text-lg [&_h1]:font-semibold [&_h1]:text-slate-900 dark:[&_h1]:text-slate-100 [&_h1]:mb-2 [&_h2]:text-sm [&_h2]:font-semibold [&_h2]:text-slate-900 dark:[&_h2]:text-slate-100 [&_h2]:mt-5 [&_h2]:mb-1.5 [&_h3]:text-xs [&_h3]:font-semibold [&_h3]:text-slate-900 dark:[&_h3]:text-slate-100 [&_h3]:mt-4 [&_h3]:mb-1 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:space-y-1 [&_pre]:overflow-x-auto [&_pre]:max-w-full [&_pre]:p-3.5 [&_pre]:rounded-md [&_pre]:bg-slate-900 dark:[&_pre]:bg-slate-950 [&_pre]:border [&_pre]:border-slate-800 [&_pre]:text-slate-100 [&_pre]:font-mono [&_pre]:text-xs [&_code]:font-mono [&_code]:text-xs [&_code]:break-words [&_pre_code]:break-normal [&_a]:text-blue-700 dark:[&_a]:text-blue-400 [&_a]:underline [&_table]:w-full [&_table]:text-xs [&_table]:border-collapse [&_th]:text-left [&_th]:p-2 [&_th]:border [&_th]:border-slate-200 dark:[&_th]:border-slate-700 [&_td]:p-2 [&_td]:border [&_td]:border-slate-200 dark:[&_td]:border-slate-700">
                    <Markdown
                      components={{
                        a: ({ href, children }) => (
                          <a
                            href={href && /^https?:\/\//i.test(href) ? href : undefined}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {children}
                          </a>
                        ),
                        img: () => null,
                      }}
                    >
                      {loadedDoc.content ?? loadedDoc.companionGuide ?? ''}
                    </Markdown>
                  </div>
                </div>
              ) : null}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
