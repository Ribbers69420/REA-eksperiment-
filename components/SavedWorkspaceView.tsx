'use client';

import React, { useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Database,
  LogIn,
  Search,
  Trash2,
} from 'lucide-react';
import { SUPPORTED_CLIENTS } from '@/lib/rea-catalog';
import {
  deleteRunbook,
  deleteSystemConfig,
  resolveRunbook,
  updateSystemConfigStatus,
} from '@/lib/firebase';
import { useFirebase } from './FirebaseProvider';
import { CodeArtifactBox } from './CodeArtifactBox';

export function SavedWorkspaceView({
  onSavedToast,
}: {
  onSavedToast: (msg: string) => void;
}) {
  const { user, signingIn, signInWithGoogle, configs, runbooks } = useFirebase();
  const [agentQuery, setAgentQuery] = useState('');
  const [expandedConfigId, setExpandedConfigId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const filteredAgents = useMemo(() => {
    const q = agentQuery.trim().toLowerCase();
    if (!q) return SUPPORTED_CLIENTS;
    return SUPPORTED_CLIENTS.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        (c.note && c.note.toLowerCase().includes(q))
    );
  }, [agentQuery]);

  const handleConfigStatus = async (id: string, status: 'verified' | 'archived') => {
    if (!user) return;
    setBusyId(id);
    setActionError(null);
    try {
      await updateSystemConfigStatus(user.uid, id, status);
      onSavedToast(`Marked configuration as ${status}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteConfig = async (id: string) => {
    if (!user) return;
    setBusyId(id);
    setActionError(null);
    try {
      await deleteSystemConfig(user.uid, id);
      onSavedToast('Deleted saved configuration.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete configuration.');
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveRunbook = async (id: string) => {
    if (!user) return;
    setBusyId(id);
    setActionError(null);
    try {
      await resolveRunbook(user.uid, id);
      onSavedToast('Marked runbook as resolved.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to resolve runbook.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteRunbook = async (id: string) => {
    if (!user) return;
    setBusyId(id);
    setActionError(null);
    try {
      await deleteRunbook(user.uid, id);
      onSavedToast('Deleted diagnostic runbook.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete runbook.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="pb-5 border-b border-slate-200 dark:border-slate-800 space-y-1.5">
        <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
          Persistent Cloud Workspace · Complete 42-Agent &amp; Maintenance Reference
        </p>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Saved Profiles, Runbooks &amp; Reference Matrix
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
          Access your persisted Windows 11 offline system profiles, installer presets, and AI diagnostic runbooks across sessions, or search the full 42-client REA compatibility table.
        </p>
      </div>

      {actionError && (
        <div className="p-3.5 text-xs text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 rounded-md">
          {actionError}
        </div>
      )}

      {!user ? (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-start gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Database className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
              <span>Sign in to sync saved profiles and diagnostic runbooks</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-xl">
              Your saved WinREA Windows 11 bundles, installer presets, and doctor runbooks are stored privately under your account with owner-only access rules.
            </p>
          </div>
          <button
            type="button"
            onClick={signInWithGoogle}
            disabled={signingIn}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <LogIn className="w-4 h-4" />
            {signingIn ? 'Signing in...' : 'Sign in with Google'}
          </button>
        </section>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
          {/* Saved System Configs */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800/80">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Saved Configurations ({configs.length})
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400">Owner: {user.email}</span>
            </div>

            {configs.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                No configurations saved yet. Use &ldquo;Save System Profile&rdquo; or &ldquo;Save Installer Preset&rdquo; in any builder tab.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {configs.map((cfg) => (
                  <div key={cfg.id} className="py-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{cfg.title}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          <span>{cfg.kind}</span>
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono">{cfg.targetOs}</span>
                          <span aria-hidden="true"> · </span>
                          <span
                            className={
                              cfg.status === 'verified'
                                ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                : cfg.status === 'archived'
                                ? 'text-slate-500 dark:text-slate-400'
                                : 'text-amber-700 dark:text-amber-400 font-medium'
                            }
                          >
                            {cfg.status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{cfg.summary}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedConfigId(expandedConfigId === cfg.id ? null : cfg.id)
                          }
                          className="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded"
                        >
                          {expandedConfigId === cfg.id ? 'Hide' : 'Script'}
                        </button>
                        {cfg.status !== 'archived' && cfg.status !== 'verified' && (
                          <button
                            type="button"
                            disabled={busyId === cfg.id}
                            onClick={() => handleConfigStatus(cfg.id, 'verified')}
                            aria-label={`Mark ${cfg.title} verified`}
                            className="p-1.5 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 rounded"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                          </button>
                        )}
                        {cfg.status !== 'archived' && (
                          <button
                            type="button"
                            disabled={busyId === cfg.id}
                            onClick={() => handleConfigStatus(cfg.id, 'archived')}
                            aria-label={`Archive ${cfg.title}`}
                            className="p-1.5 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700/80 rounded"
                          >
                            <Archive className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyId === cfg.id}
                          onClick={() => handleDeleteConfig(cfg.id)}
                          aria-label={`Delete ${cfg.title}`}
                          className="p-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 rounded"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    {expandedConfigId === cfg.id && (
                      <CodeArtifactBox
                        filename={`${cfg.kind}-${cfg.id.slice(0, 6)}.txt`}
                        languageLabel="Saved Script"
                        code={cfg.scriptContent}
                        maxHeightClass="max-h-56"
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Saved Runbooks */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800/80">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Diagnostic &amp; Grounded Runbooks ({runbooks.length})
              </h2>
            </div>

            {runbooks.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                No runbooks saved yet. Save a deep diagnostic analysis or grounded search briefing from Readiness Doctor.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {runbooks.map((rb) => (
                  <div key={rb.id} className="py-3.5 space-y-1.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{rb.title}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          <span>{rb.category}</span>
                          <span aria-hidden="true"> · </span>
                          <span
                            className={
                              rb.status === 'resolved' ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-amber-700 dark:text-amber-400 font-medium'
                            }
                          >
                            {rb.status}
                          </span>
                          {rb.sourceUrls.length > 0 && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="tabular-nums">{rb.sourceUrls.length} sources</span>
                            </>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">{rb.querySummary}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {rb.status !== 'resolved' && (
                          <button
                            type="button"
                            disabled={busyId === rb.id}
                            onClick={() => handleResolveRunbook(rb.id)}
                            aria-label={`Resolve ${rb.title}`}
                            className="px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 rounded"
                          >
                            Resolve
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyId === rb.id}
                          onClick={() => handleDeleteRunbook(rb.id)}
                          aria-label={`Delete ${rb.title}`}
                          className="p-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 rounded"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Searchable 42-Agent Matrix & Maintenance Reference */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Complete Supported Agent Registry ({filteredAgents.length} / {SUPPORTED_CLIENTS.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Exact <span className="font-mono">--client</span> identifiers, minimum <span className="font-mono">rea-agents</span> release gates, and registration rules.
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Search supported agents"
              value={agentQuery}
              onChange={(e) => setAgentQuery(e.target.value)}
              placeholder="Search agent name or --client ID..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>
        <div className="overflow-x-auto max-h-96 overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 dark:bg-slate-800/60 sticky top-0 border-b border-slate-200 dark:border-slate-800">
              <tr className="text-xs font-medium text-slate-600 dark:text-slate-400">
                <th className="py-2.5 px-4">Agent Client</th>
                <th className="py-2.5 px-4 font-mono">--client ID</th>
                <th className="py-2.5 px-4">Min Release</th>
                <th className="py-2.5 px-4">Configuration &amp; Safety Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
              {filteredAgents.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/70">
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {c.name}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">{c.id}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {c.minRelease || 'Base'}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">
                    {c.timeoutDefaults ? `${c.timeoutDefaults}. ` : ''}
                    {c.note || 'Standard managed stdio registration with .rea.backup protection.'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1.5">
          <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">Update Owning Install</h3>
          <p className="font-mono text-xs text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/60 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-800">
            rea update
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Updates only the owning npm or Bun 1.2.17+ global installation with lifecycle scripts disabled.
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1.5">
          <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">Uninstall Registrations</h3>
          <p className="font-mono text-xs text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/60 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-800">
            rea uninstall
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Removes only REA-owned entries and skill copies; preserves Hopper, Node.js, Evidence, and peer MCP servers.
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1.5">
          <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">Purge Caches &amp; State</h3>
          <p className="font-mono text-xs text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/60 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-800">
            rea uninstall --purge-data
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Also removes ~/.rea, default Kuna cache, and Linux Hopper archives while keeping rea.json and custom REA_KUNA_CACHE_DIR.
          </p>
        </div>
      </section>
    </div>
  );
}
