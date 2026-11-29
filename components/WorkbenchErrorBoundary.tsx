'use client';

import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { appendWorkbenchActivity } from '@/lib/workbench-activity-store';

interface State {
  hasError: boolean;
  message: string;
}

export class WorkbenchErrorBoundary extends React.Component<
  { children: React.ReactNode; onRecovered?: () => void },
  State
> {
  constructor(props: { children: React.ReactNode; onRecovered?: () => void }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Unexpected UI runtime complication detected.',
    };
  }

  componentDidCatch(error: Error) {
    appendWorkbenchActivity({
      category: 'runtime',
      outcome: 'failed',
      title: 'Caught Runtime UI Complication',
      summary: error?.message || 'React Error Boundary isolated a runtime fault.',
      durationMs: 0,
      checks: [
        {
          name: 'UI Runtime Isolation',
          status: 'missing',
          detail: error?.message || 'Component threw during render.',
        },
      ],
      output: error?.stack || error?.message || 'Runtime exception captured.',
    });
  }

  handleRecover = () => {
    appendWorkbenchActivity({
      category: 'runtime',
      outcome: 'passed',
      title: 'Auto-Recovered UI Runtime Boundary',
      summary: 'Reset isolated view state and resumed workbench operation.',
      durationMs: 0,
      checks: [
        {
          name: 'UI Runtime Recovery',
          status: 'ready',
          detail: 'Faulty component state cleared safely.',
        },
      ],
      output: `[Recovery] Cleared boundary error: ${this.state.message}`,
    });
    this.setState({ hasError: false, message: '' });
    this.props.onRecovered?.();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-800/70 rounded-lg p-6 space-y-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-700 dark:text-red-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Workbench Self-Recovery Isolated a Runtime Error
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 font-mono">{this.state.message}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={this.handleRecover}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Auto-Recover &amp; Reset View
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
