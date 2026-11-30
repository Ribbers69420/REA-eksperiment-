'use client';

import React, { useState } from 'react';
import Markdown from 'react-markdown';
import {
  ArrowRight,
  Bot,
  Cpu,
  Download,
  FileText,
  Loader2,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';

interface CopilotHit {
  repoPath: string;
  title: string;
  section: string;
  membership: string;
  provenance: string;
  rawSha256: string | null;
  score: number;
}

interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  engineUsed?: string;
  matchedDocs?: CopilotHit[];
  errorNote?: string;
}

export function WorkbenchCopilotDrawer({
  open,
  onClose,
  activeNav,
  onNavigate,
  onToast,
}: {
  open: boolean;
  onClose: () => void;
  activeNav: string;
  onNavigate: (navId: string) => void;
  onToast: (msg: string) => void;
}) {
  const [engine, setEngine] = useState<'offline_deterministic' | 'cloud_gemini' | 'local_llama_cpp'>(
    'offline_deterministic'
  );
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<CopilotMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      engineUsed: 'offline_deterministic',
      text: [
        '### REA Hybrid Workbench Copilot Ready',
        'Ask anything about the **160 reconciled REA guides** (`142/142` upstream `6.10.1` files archived locally on disk), **Honest Host Readiness vs. Native Decompiler Bridges**, or the **Weight-Space & Bounded RSI Lab** (`Qwen3.5-0.8B` / `Qwen3.8-27B`).',
        '',
        '- **Offline Deterministic Engine** runs 100% locally with zero network calls.',
        '- **Cloud Gemini (`gemini-4-hydrogen`)** synthesizes via the server-side Gemini SDK.',
        '- **Local `llama.cpp` (`127.0.0.1:8080`)** connects strictly to a loopback GGUF server.',
      ].join('\n'),
    },
  ]);

  if (!open) return null;

  const handleSend = async (customPrompt?: string) => {
    const query = (customPrompt ?? prompt).trim();
    if (!query || loading) return;
    if (!customPrompt) setPrompt('');

    const userMsg: CopilotMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: query,
    };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      const res = await fetch('/api/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: query,
          engine,
          activeSection: activeNav,
        }),
      });
      const data = (await res.json()) as {
        engineUsed?: string;
        answer?: string;
        fallbackAnswer?: string;
        matchedDocs?: CopilotHit[];
        error?: string;
      };

      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            engineUsed: engine,
            text: data.fallbackAnswer || 'Could not complete request with the selected engine.',
            matchedDocs: data.matchedDocs,
            errorNote: data.error || `HTTP ${res.status}`,
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            engineUsed: data.engineUsed || engine,
            text: data.answer || 'No response returned.',
            matchedDocs: data.matchedDocs,
          },
        ]);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          engineUsed: engine,
          text: 'Network error communicating with `/api/copilot`.',
          errorNote: err instanceof Error ? err.message : 'Request failed',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadWin11DesktopBundle = async () => {
    try {
      const res = await fetch('/api/copilot', { method: 'GET', cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const bundle = await res.json();

      const blob = new Blob([JSON.stringify(bundle, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'rea-win11-electron-ed25519-kit.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onToast('Downloaded Windows 11 Electron + Ed25519 Rollback Kit JSON.');
    } catch {
      onToast('Failed to export Windows 11 Electron kit.');
    }
  };

  return (
    <div
      role="dialog"
      aria-label="REA Hybrid Workbench Copilot"
      className="fixed inset-y-0 right-0 z-50 w-full max-w-md bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col"
    >
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-md bg-blue-600 text-white flex items-center justify-center shrink-0">
            <Bot className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              REA Hybrid Workbench Copilot
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              142 Bundled Offline Docs · Weight/RSI Lab · Win11 Kit
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Copilot drawer"
          className="p-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 rounded-md"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Engine Selector & Quick Win11 Kit Export */}
      <div className="p-3 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="copilot-engine-select"
            className="text-[11px] font-medium text-slate-600 dark:text-slate-400"
          >
            Execution Engine
          </label>
          <button
            type="button"
            onClick={handleDownloadWin11DesktopBundle}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded transition-colors"
          >
            <Download className="w-3 h-3" />
            Export Win11 EXE Kit
          </button>
        </div>
        <select
          id="copilot-engine-select"
          value={engine}
          onChange={(e) =>
            setEngine(
              e.target.value as 'offline_deterministic' | 'cloud_gemini' | 'local_llama_cpp'
            )
          }
          className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
        >
          <option value="offline_deterministic">
            Offline Deterministic REA Engine (100% Local · 0 Network Calls)
          </option>
          <option value="cloud_gemini">
            Cloud Gemini API (gemini-4-hydrogen · Server-Side Proxy)
          </option>
          <option value="local_llama_cpp">
            Local llama.cpp Server (http://127.0.0.1:8080 · Loopback GGUF)
          </option>
        </select>

        {/* Quick Navigation Chips */}
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {[
            { label: 'Explain Host Readiness', q: 'Explain the current Host Readiness score, JDK/Ghidra status, and Windows 11 .exe/WinGet packaging.' },
            { label: 'Qwen3.8-27B VRAM', q: 'Summarize the Qwen3.8-27B 64-layer hybrid architecture and 24GB VRAM limits.' },
            { label: '142 Offline Docs', q: 'How are the 129 upstream 6.10.1 guides and 142 local files reconciled?' },
          ].map((chip) => (
            <button
              key={chip.label}
              type="button"
              onClick={() => void handleSend(chip.q)}
              className="px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors"
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`rounded-lg p-3 text-xs space-y-2 ${
              msg.role === 'user'
                ? 'bg-blue-600 text-white ml-8'
                : 'bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-200 mr-2'
            }`}
          >
            {msg.role === 'assistant' && msg.engineUsed && (
              <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-500 dark:text-slate-400 pb-1 border-b border-slate-200/70 dark:border-slate-700/70">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  Engine: {msg.engineUsed}
                </span>
              </div>
            )}

            {msg.errorNote && (
              <div className="p-2 rounded bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-200">
                {msg.errorNote}
              </div>
            )}

            {msg.role === 'user' ? (
              <p className="leading-relaxed">{msg.text}</p>
            ) : (
              <div className="markdown-body prose prose-xs dark:prose-invert max-w-none space-y-1.5 leading-relaxed">
                <Markdown>{msg.text}</Markdown>
              </div>
            )}

            {msg.matchedDocs && msg.matchedDocs.length > 0 && (
              <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/70 space-y-1">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Direct Workbench Navigation
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => onNavigate('rea_repository')}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded"
                  >
                    <FileText className="w-3 h-3" />
                    Open Reconciled Docs ({msg.matchedDocs.length} matches)
                    <ArrowRight className="w-2.5 h-2.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('weight_space_lab')}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                  >
                    <Cpu className="w-3 h-3" />
                    Weight &amp; RSI Lab
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
        {loading && (
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 p-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
            <span>Synthesizing verified workbench response...</span>
          </div>
        )}
      </div>

      {/* Input Footer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend();
        }}
        className="p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-2"
      >
        <input
          type="text"
          aria-label="Ask REA Hybrid Copilot"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Ask about REA guides, Qwen3.8-27B, or host setup..."
          className="flex-1 px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
        />
        <button
          type="submit"
          disabled={loading || !prompt.trim()}
          className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md transition-colors shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
          Ask
        </button>
      </form>
    </div>
  );
}
