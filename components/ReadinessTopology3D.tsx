'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Layers,
  Maximize2,
  Minimize2,
  RotateCcw,
} from 'lucide-react';
import type { ExternalToolCheck, ReadinessStatus } from '@/lib/readiness-engine';
import {
  CameraPresetId,
  ReadinessSceneController,
  createReadinessTopologyScene,
} from '@/lib/readiness-3d-scene';

const SHORT_LABELS: Record<ExternalToolCheck['id'], string> = {
  nodejs: 'Node.js',
  ghidra: 'Ghidra',
  jdk: 'JDK',
  hopper: 'Hopper',
  supervisor: 'Host',
  ai_mcp: 'AI/MCP',
};

const STATUS_DOT_COLOR: Record<ReadinessStatus, string> = {
  ready: 'bg-emerald-600',
  warning: 'bg-amber-500',
  missing: 'bg-red-600',
  unsupported: 'bg-slate-400',
};

export function ReadinessTopology3D({
  overallScore,
  overallStatus,
  tools,
  selectedToolId,
  onSelectTool,
}: {
  overallScore: number;
  overallStatus: ReadinessStatus;
  tools: ExternalToolCheck[];
  selectedToolId: ExternalToolCheck['id'] | null;
  onSelectTool: (id: ExternalToolCheck['id'] | null) => void;
}) {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<ReadinessSceneController | null>(null);
  const onSelectToolRef = useRef(onSelectTool);
  const initialPropsRef = useRef({ overallStatus, tools });

  const [explodePct, setExplodePct] = useState(0);
  const [activePreset, setActivePreset] = useState<CameraPresetId>('overview');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    onSelectToolRef.current = onSelectTool;
  }, [onSelectTool]);

  // Mount Three.js WebGL scene once in dedicated isolated ref container
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;
    const ctrl = createReadinessTopologyScene(mount, {
      onSelectTool: (id) => onSelectToolRef.current(id),
    });
    controllerRef.current = ctrl;
    ctrl.updateStatus(initialPropsRef.current.overallStatus, initialPropsRef.current.tools);

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      } else if (e.key === 'Escape') {
        setFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      ctrl.dispose();
      controllerRef.current = null;
    };
  }, []);

  // Sync live readiness colors to 3D beacons/conduits without tearing down canvas
  useEffect(() => {
    controllerRef.current?.updateStatus(overallStatus, tools);
  }, [overallStatus, tools]);

  // Sync selected tool highlight & damped focus
  useEffect(() => {
    controllerRef.current?.focusTool(selectedToolId);
  }, [selectedToolId]);

  // Resize WebGL when toggling full-viewport mode
  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      controllerRef.current?.resize();
    });
    return () => window.cancelAnimationFrame(id);
  }, [fullscreen]);

  const handleExplodeChange = (val: number) => {
    setExplodePct(val);
    controllerRef.current?.setExplodeFactor(val / 100);
  };

  const handlePreset = (preset: CameraPresetId) => {
    setActivePreset(preset);
    onSelectTool(null);
    controllerRef.current?.setCameraPreset(preset);
  };

  const selectedTool = tools.find((t) => t.id === selectedToolId) || null;

  return (
    <div
      className={
        fullscreen
          ? 'fixed inset-0 z-50 w-screen h-screen bg-[#eef2f7] overflow-hidden'
          : 'relative w-full h-[430px] sm:h-[490px] rounded-lg border border-slate-200 bg-[#eef2f7] overflow-hidden'
      }
    >
      {/* Isolated WebGL Canvas Mount — zero React children */}
      <div
        ref={canvasMountRef}
        aria-label="Interactive 3D AI Readiness Hardware Topology"
        className="w-full h-full cursor-grab active:cursor-grabbing"
      />

      {/* Minimal Top-Left Spec Badge (solid surface, zero backdrop-filter, zero pulsating dots) */}
      <div className="pointer-events-none absolute top-3.5 left-3.5 z-10 flex items-center gap-2.5 px-3 py-2 rounded-md bg-[#ffffffeb] border border-slate-200 shadow-xs">
        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${STATUS_DOT_COLOR[overallStatus]}`} />
        <div className="leading-tight">
          <div className="text-xs font-semibold text-slate-900">
            3D AI Readiness Topology · <span className="font-mono tabular-nums">{overallScore}%</span>
          </div>
          <div className="text-[11px] text-slate-600">
            {selectedTool
              ? `Inspecting: ${selectedTool.name} (${selectedTool.status})`
              : 'Click any satellite node or drag to orbit'}
          </div>
        </div>
      </div>

      {/* Compact Top-Right Fullscreen Toggle */}
      <button
        type="button"
        onClick={() => setFullscreen((prev) => !prev)}
        aria-label={fullscreen ? 'Exit full-screen 3D view' : 'Expand full-screen 3D view'}
        className="absolute top-3.5 right-3.5 z-10 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-[#ffffffeb] hover:bg-white border border-slate-200 rounded-md shadow-xs transition-colors"
      >
        {fullscreen ? (
          <>
            <Minimize2 className="w-3.5 h-3.5" />
            Exit Full View
          </>
        ) : (
          <>
            <Maximize2 className="w-3.5 h-3.5" />
            Full 3D View
          </>
        )}
      </button>

      {/* Collapsible Bottom-Center Control Dock (Zero Mid-Screen Occlusion) */}
      <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 z-10 w-fit max-w-[95%] flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockCollapsed((prev) => !prev)}
          className="inline-flex items-center gap-1 px-3 py-1 text-[11px] font-medium text-slate-700 bg-[#fffffff0] hover:bg-white border border-slate-200 rounded-t-md shadow-xs transition-colors"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              Show Controls (H)
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              Hide Controls (H)
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="px-3.5 py-2.5 rounded-lg bg-[#fffffff2] border border-slate-200 shadow-sm flex flex-wrap items-center justify-center gap-3">
            {/* Exploded View Slider */}
            <label className="flex items-center gap-2 text-xs text-slate-700 whitespace-nowrap">
              <Layers className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span className="font-medium">Explode</span>
              <input
                type="range"
                min={0}
                max={100}
                value={explodePct}
                onChange={(e) => handleExplodeChange(Number(e.target.value))}
                aria-label="Exploded view separation"
                className="w-20 accent-blue-700 cursor-pointer"
              />
              <span className="font-mono tabular-nums text-[11px] text-slate-500 w-7">
                {explodePct}%
              </span>
            </label>

            <span className="hidden sm:inline-block h-4 w-px bg-slate-200" aria-hidden="true" />

            {/* Camera Presets */}
            <div className="flex items-center gap-1">
              {(
                [
                  ['overview', 'Overview'],
                  ['core', 'Core'],
                  ['blueprint', 'Blueprint'],
                ] as [CameraPresetId, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => handlePreset(id)}
                  className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                    activePreset === id && !selectedToolId
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                aria-label="Reset 3D view"
                onClick={() => {
                  handleExplodeChange(0);
                  handlePreset('overview');
                }}
                className="p-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            <span className="hidden sm:inline-block h-4 w-px bg-slate-200" aria-hidden="true" />

            {/* Tool Satellite Focus Buttons */}
            <div className="flex flex-wrap items-center gap-1">
              {tools.map((tool) => {
                const active = selectedToolId === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => onSelectTool(active ? null : tool.id)}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-blue-50 border-blue-600 text-blue-900'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${STATUS_DOT_COLOR[tool.status]}`}
                    />
                    {SHORT_LABELS[tool.id]}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
