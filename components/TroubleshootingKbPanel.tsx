'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Search,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import {
  TROUBLESHOOTING_TOPICS,
  generateNpx5259Recovery,
} from '@/lib/win11-workbench';
import { CodeArtifactBox } from './CodeArtifactBox';

const SCOPED_DOCTOR_SNIPPET = `# Scoped read-only diagnostics (fast, focused JSON output)
rea doctor --provider ghidra --json
rea doctor --client claude_code --skill --json
rea doctor --filter-output healthy --json

# Engine-free static JavaScript / Electron analysis (no Ghidra/JDK needed)
rea analyze-javascript-application "C:\\targets\\app.asar" --json`;

const EOVERRIDE_3690_SNIPPET = `# Fix Issue #3690 (npm workspace EOVERRIDE before REA starts):
# Option A — Run from a neutral directory outside any package.json workspace with overrides:
Set-Location $HOME
npx.cmd --yes rea-agents@6.10.1 doctor --json

# Option B (Recommended for Windows 11 Offline) — Install globally or invoke scripts\\rea.mjs directly:
npm install --global rea-agents
& "C:\\Program Files\\nodejs\\node.exe" "C:\\tools\\rea\\scripts\\rea.mjs" doctor --json`;

const UPDATE_UNINSTALL_SNIPPET = `# Upgrade global REA safely (Bun requires >= 1.2.17 for 'bun info')
rea update --dry-run --json
rea update

# Remove MCP registrations while preserving local Evidence, captures, and rea.json
rea uninstall --dry-run --json
rea uninstall

# Remove registrations AND purge REA-managed caches/runtime data (still preserves user Evidence!)
rea uninstall --purge-data --dry-run --json

# Separate cleanup for Claude Code project-local scope (not tracked by rea uninstall):
Set-Location "C:\\projects\\my-analysis-project"
claude mcp remove --scope local rea`;

const WIN_VERIFY_LANES_SNIPPET = `# Run official Windows Ghidra P0 verification lanes from a local source checkout:
npm run verify:ghidra:windows
npm run verify:ghidra:windows:package

# Runtime tuning notes:
# - Ghidra launches lazily on first open_binary call (not at MCP handshake)
# - Startup timeout default: 330000 ms (valid range: 1..2147483647)
# - Decompile timeout cap: 2147483 sec (prevents 32-bit ms overflow)
# - Runtime adjustments: call MCP tool update_analysis_settings`;

function CompactCommandSnippet({
  id,
  title,
  code,
  copiedId,
  onCopy,
}: {
  id: string;
  title: string;
  code: string;
  copiedId: string | null;
  onCopy: (id: string, text: string) => void;
}) {
  return (
    <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden bg-slate-50 dark:bg-slate-800/60">
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-slate-100/80 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800">
        <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">{title}</span>
        <button
          type="button"
          onClick={() => onCopy(id, code)}
          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 rounded transition-colors"
        >
          {copiedId === id ? (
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
      <pre className="p-3 text-xs font-mono text-slate-800 dark:text-slate-200 leading-relaxed overflow-x-auto">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function TroubleshootingKbPanel({
  initialTopicId,
  initialNpxKey = '',
  onToast,
}: {
  initialTopicId?: string;
  initialNpxKey?: string;
  onToast: (msg: string) => void;
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [openIds, setOpenIds] = useState<Record<string, boolean>>(() => {
    if (initialTopicId) {
      return { [initialTopicId]: true };
    }
    const initial: Record<string, boolean> = {};
    for (const topic of TROUBLESHOOTING_TOPICS) {
      if (topic.defaultOpen) initial[topic.id] = true;
    }
    return initial;
  });
  const [npxCacheKey, setNpxCacheKey] = useState(initialNpxKey);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredTopics = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return TROUBLESHOOTING_TOPICS;
    return TROUBLESHOOTING_TOPICS.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.badge.toLowerCase().includes(q) ||
        t.searchKeywords.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const npxRecoveryScript = useMemo(
    () => generateNpx5259Recovery(npxCacheKey),
    [npxCacheKey]
  );

  const toggleTopic = (id: string) => {
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const expandAll = () => {
    const next: Record<string, boolean> = {};
    for (const t of TROUBLESHOOTING_TOPICS) next[t.id] = true;
    setOpenIds(next);
  };

  const collapseAll = () => {
    setOpenIds({});
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      onToast('Copied command block to clipboard.');
      setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
      }, 1800);
    } catch {
      onToast('Could not access clipboard.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Search & Controls Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-xl">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            aria-label="Search troubleshooting knowledge base"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter topics (e.g. MSIX, 5259, EOVERRIDE, purge-data, binary_session)..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white dark:focus:bg-slate-900"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400 px-2.5 py-1 bg-slate-100 dark:bg-slate-800 rounded border border-slate-200 dark:border-slate-800">
            {filteredTopics.length} / {TROUBLESHOOTING_TOPICS.length} topics
          </span>
          <button
            type="button"
            onClick={expandAll}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 rounded-md transition-colors"
          >
            Expand All
          </button>
          <button
            type="button"
            onClick={collapseAll}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 rounded-md transition-colors"
          >
            Collapse All
          </button>
        </div>
      </div>

      {/* Empty Search State */}
      {filteredTopics.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-8 text-center space-y-2">
          <Wrench className="w-6 h-6 text-slate-400 mx-auto" />
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            No troubleshooting topics match &ldquo;{searchQuery}&rdquo;
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Try searching for <span className="font-mono">MSIX</span>, <span className="font-mono">5259</span>, <span className="font-mono">EOVERRIDE</span>, or <span className="font-mono">purge-data</span>.
          </p>
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="mt-2 inline-flex items-center px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded-md transition-colors"
          >
            Clear filter
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredTopics.map((topic) => {
            const isOpen = Boolean(openIds[topic.id]) || searchQuery.trim().length > 0;
            const badgeStyle =
              topic.badgeTone === 'red'
                ? 'bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300 border-red-200 dark:border-red-800/70'
                : topic.badgeTone === 'amber'
                ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70'
                : topic.badgeTone === 'emerald'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70'
                : 'bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800/80';

            return (
              <div
                key={topic.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => toggleTopic(topic.id)}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {isOpen ? (
                      <ChevronDown className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                    )}
                    <span
                      className={`text-[11px] font-medium px-2 py-0.5 rounded border whitespace-nowrap shrink-0 ${badgeStyle}`}
                    >
                      {topic.badge}
                    </span>
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {topic.title}
                    </span>
                  </div>
                </button>

                {isOpen && (
                  <div className="px-5 pb-5 pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    {topic.id === 'scoped_doctor' && (
                      <>
                        <p>
                          Use scoped <span className="font-mono">rea doctor</span> flags to inspect a single provider or client without scanning unrelated host tooling. Live MCP clients can also call <span className="font-mono">binary_session</span> to inspect <span className="font-mono">result.tool_availability</span> and <span className="font-mono">registration_environment:&lt;client&gt;</span> directly from inside the session.
                        </p>
                        <div className="p-3 bg-blue-50/70 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/80 rounded-md text-blue-900 dark:text-blue-200">
                          <strong>Logging Scope Note:</strong> <span className="font-mono">REA_LOG_LEVEL</span> is evaluated at the global process/env block level—do not attempt to pass it as a per-call MCP argument.
                        </div>
                        <CompactCommandSnippet
                          id="kb-scoped-doctor"
                          title="Scoped Diagnostics & Static JS Analysis"
                          code={SCOPED_DOCTOR_SNIPPET}
                          copiedId={copiedId}
                          onCopy={handleCopy}
                        />
                      </>
                    )}

                    {topic.id === 'npx_5259' && (
                      <>
                        <p>
                          On Windows, interrupted or AV-scanned <span className="font-mono">npx</span> extractions can leave a broken <span className="font-mono">_npx\&lt;KEY&gt;</span> cache entry that throws <span className="font-mono">ERR_MODULE_NOT_FOUND</span> (e.g. missing <span className="font-mono">@modelcontextprotocol/sdk</span> files). Paste the cache folder key from the error path below to generate targeted cleanup commands that preserve all REA configs and Evidence.
                        </p>

                        <div className="max-w-md">
                          <label
                            htmlFor="npx-cache-key-input"
                            className="block text-xs font-medium text-slate-800 dark:text-slate-200 mb-1"
                          >
                            Damaged <span className="font-mono">_npx\&lt;KEY&gt;</span> Folder Name
                          </label>
                          <input
                            id="npx-cache-key-input"
                            type="text"
                            value={npxCacheKey}
                            onChange={(e) => setNpxCacheKey(e.target.value)}
                            placeholder="e.g. 8f4a2b1c9d0e3f45"
                            className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>

                        <CodeArtifactBox
                          filename="recover-npx-5259.ps1"
                          languageLabel="PowerShell Targeted Cache Recovery"
                          code={npxRecoveryScript}
                          maxHeightClass="max-h-[260px]"
                        />

                        <div className="p-3.5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 rounded-md space-y-1.5">
                          <div className="flex items-center gap-1.5 font-semibold text-red-900 dark:text-red-200">
                            <ShieldAlert className="w-4 h-4 text-red-700 dark:text-red-400 shrink-0" />
                            <span>Forbidden Workarounds — Do NOT Attempt</span>
                          </div>
                          <ul className="list-disc pl-5 space-y-1 text-red-800 dark:text-red-300">
                            <li>
                              Never manually rename <span className="font-mono">index.cjs</span> to <span className="font-mono">index.mjs</span> inside <span className="font-mono">_npx</span>—it corrupts ESM/CJS resolution further.
                            </li>
                            <li>
                              Never disable Windows Security / Defender real-time protection globally; instead eliminate <span className="font-mono">npx</span> by installing globally or using direct <span className="font-mono">scripts\rea.mjs</span> paths.
                            </li>
                          </ul>
                        </div>
                      </>
                    )}

                    {topic.id === 'msix_backups' && (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div className="p-3.5 bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-md space-y-1">
                            <div className="font-semibold text-amber-950 dark:text-amber-200 flex items-center gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                              MSIX AppData Redirection
                            </div>
                            <p className="text-amber-900/90 dark:text-amber-200">
                              Windows Store (MSIX) builds of Claude Desktop virtualize <span className="font-mono">%APPDATA%\Claude</span> into a package-private folder. REA detects redirected paths and refuses blind writes rather than silently writing to an ignored file.
                            </p>
                          </div>
                          <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-md space-y-1">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              Verified Backup &amp; Hard-Link Safety
                            </div>
                            <p className="text-slate-600 dark:text-slate-400">
                              REA preserves the original <span className="font-mono">.rea.backup</span>, writes verified <span className="font-mono">.rea.backup.&lt;sha256&gt;.recovery</span> snapshots using exclusive hard-link creation, and refuses symlinks (<span className="font-mono">unmanaged</span> / <span className="font-mono">ENOTDIR</span>) or overwriting foreign non-REA MCP launchers.
                            </p>
                          </div>
                        </div>
                        <p className="text-slate-600 dark:text-slate-400">
                          Always quit Claude Desktop completely from the system tray before running <span className="font-mono">rea setup</span>; otherwise the running app flushes its in-memory config on exit and overwrites the registration.
                        </p>
                      </div>
                    )}

                    {topic.id === 'eoverride_3690' && (
                      <>
                        <p>
                          If you run <span className="font-mono">npx rea-agents</span> inside a directory tree whose <span className="font-mono">package.json</span> declares npm <span className="font-mono">overrides</span> or workspaces, npm can abort with <span className="font-mono">EOVERRIDE</span> before REA code even executes.
                        </p>
                        <CompactCommandSnippet
                          id="kb-eoverride"
                          title="Bypass Workspace EOVERRIDE (#3690)"
                          code={EOVERRIDE_3690_SNIPPET}
                          copiedId={copiedId}
                          onCopy={handleCopy}
                        />
                      </>
                    )}

                    {topic.id === 'update_uninstall' && (
                      <>
                        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300">
                                <th className="py-2 px-3">Mode</th>
                                <th className="py-2 px-3">Removed</th>
                                <th className="py-2 px-3">Preserved</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                              <tr>
                                <td className="py-2 px-3 font-mono font-medium text-slate-900 dark:text-slate-100">
                                  rea uninstall
                                </td>
                                <td className="py-2 px-3 text-slate-700 dark:text-slate-300">
                                  REA-owned MCP entries &amp; bundled client skills
                                </td>
                                <td className="py-2 px-3 text-slate-700 dark:text-slate-300">
                                  Evidence archives, captures, <span className="font-mono">rea.json</span>, foreign MCP servers, <span className="font-mono">.rea.backup</span>
                                </td>
                              </tr>
                              <tr>
                                <td className="py-2 px-3 font-mono font-medium text-slate-900 dark:text-slate-100">
                                  rea uninstall --purge-data
                                </td>
                                <td className="py-2 px-3 text-slate-700 dark:text-slate-300">
                                  Registrations + REA-managed runtime caches, scratchdirs &amp; temp state
                                </td>
                                <td className="py-2 px-3 text-slate-700 dark:text-slate-300">
                                  User-authored Evidence outputs, binary samples, and unrelated project files
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                        <CompactCommandSnippet
                          id="kb-update-uninstall"
                          title="Safe Update, Uninstall & Local-Scope Cleanup"
                          code={UPDATE_UNINSTALL_SNIPPET}
                          copiedId={copiedId}
                          onCopy={handleCopy}
                        />
                      </>
                    )}

                    {topic.id === 'win_verify_lanes' && (
                      <>
                        <p>
                          On Windows 11, Ghidra initializes lazily when <span className="font-mono">open_binary</span> is first called rather than blocking MCP startup. For large PE binaries or cold antivirus scans, raise <span className="font-mono">REA_GHIDRA_STARTUP_TIMEOUT_MS</span> (default <span className="font-mono">330000</span>) or adjust timeouts dynamically via <span className="font-mono">update_analysis_settings</span>.
                        </p>
                        <CompactCommandSnippet
                          id="kb-win-verify"
                          title="Windows Ghidra P0 Verification Lanes"
                          code={WIN_VERIFY_LANES_SNIPPET}
                          copiedId={copiedId}
                          onCopy={handleCopy}
                        />
                      </>
                    )}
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
