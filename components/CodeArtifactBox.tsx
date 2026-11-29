'use client';

import React, { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';

interface CodeArtifactBoxProps {
  filename: string;
  languageLabel: string;
  code: string;
  maxHeightClass?: string;
}

export function CodeArtifactBox({
  filename,
  languageLabel,
  code,
  maxHeightClass = 'max-h-[460px]',
}: CodeArtifactBoxProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const lineCount = code.split('\n').length;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
      <div className="flex items-center justify-between gap-4 px-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 min-w-0 overflow-hidden">
          <span className="font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            {filename}
          </span>
          <span aria-hidden="true" className="shrink-0">·</span>
          <span className="truncate">{languageLabel}</span>
          <span aria-hidden="true" className="shrink-0">·</span>
          <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
            {lineCount} lines
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700/80 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Download
          </button>
        </div>
      </div>
      <pre
        className={`p-4 text-xs leading-relaxed font-mono text-slate-800 dark:text-slate-200 bg-slate-50/50 dark:bg-slate-950/60 overflow-auto ${maxHeightClass}`}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}
