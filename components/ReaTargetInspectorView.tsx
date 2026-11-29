'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Binary,
  Bot,
  CheckCircle2,
  FileCode2,
  Play,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import {
  analyzeJavascriptApplicationSource,
  BINARY_SPECIMENS,
  generateRlEnvironmentPlan,
  hexStringToBytes,
  inspectBinaryHeaderBytes,
  JS_ANALYSIS_SPECIMENS,
  type BinaryHeaderInspectionResult,
  type JsAnalysisEvidenceResult,
  type RlEnvironmentBuilderInput,
} from '@/lib/rea-static-analyzer';
import { computeBlobSha256WithRecord, type VerificationRecord } from '@/lib/crypto';
import { CodeArtifactBox } from './CodeArtifactBox';

type InspectorSubTab = 'js_electron' | 'binary_magic' | 'rl_agentenv';

interface ReaTargetInspectorViewProps {
  onToast: (message: string) => void;
}

export function ReaTargetInspectorView({ onToast }: ReaTargetInspectorViewProps) {
  const [subTab, setSubTab] = useState<InspectorSubTab>('js_electron');

  // JS / Electron static inspector state
  const [appName, setAppName] = useState(JS_ANALYSIS_SPECIMENS[0].appName);
  const [filePath, setFilePath] = useState(JS_ANALYSIS_SPECIMENS[0].files[0].path);
  const [sourceCode, setSourceCode] = useState(
    JS_ANALYSIS_SPECIMENS[0].files
      .map((f) => `// === ${f.path} ===\n${f.content}`)
      .join('\n\n')
  );
  const [jsResult, setJsResult] = useState<JsAnalysisEvidenceResult>(() =>
    analyzeJavascriptApplicationSource({
      appName: JS_ANALYSIS_SPECIMENS[0].appName,
      files: JS_ANALYSIS_SPECIMENS[0].files,
    })
  );

  // Binary magic header inspector state
  const [activeBinaryId, setActiveBinaryId] = useState<string>(BINARY_SPECIMENS[0].id);
  const [activeFileForCrossCheck, setActiveFileForCrossCheck] = useState<Blob | null>(null);
  const [binaryResult, setBinaryResult] = useState<BinaryHeaderInspectionResult>(() =>
    inspectBinaryHeaderBytes({
      fileName: BINARY_SPECIMENS[0].fileName,
      bytes: hexStringToBytes(BINARY_SPECIMENS[0].hexBytes),
    })
  );
  const [serverCrossCheck, setServerCrossCheck] = useState<{
    checking: boolean;
    serverSha256: string | null;
    matchesBrowser: boolean | null;
    error: string | null;
  }>({ checking: false, serverSha256: null, matchesBrowser: null, error: null });
  const [hashRecord, setHashRecord] = useState<VerificationRecord | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // RL AgentEnv builder state
  const [rlConfig, setRlConfig] = useState<RlEnvironmentBuilderInput>({
    mode: 'web_app',
    envName: 'notes-rl-env',
    targetUrlOrApp: 'http://127.0.0.1:3000',
    operations: 'listing, creating, renaming, and deleting folders',
    browserPath: '/usr/bin/chromium',
    outputDir: '/tmp/notes-rl-env',
    harOrCapturePath: './session.har',
    secretEnvVarName: 'APP_PASSWORD',
    dryRun: false,
  });

  const rlPlan = useMemo(() => generateRlEnvironmentPlan(rlConfig), [rlConfig]);

  const handleLoadJsSpecimen = (specimenId: string) => {
    const spec = JS_ANALYSIS_SPECIMENS.find((s) => s.id === specimenId);
    if (!spec) return;
    setAppName(spec.appName);
    setFilePath(spec.files[0]?.path || 'index.js');
    setSourceCode(spec.files.map((f) => `// === ${f.path} ===\n${f.content}`).join('\n\n'));
    setJsResult(analyzeJavascriptApplicationSource({ appName: spec.appName, files: spec.files }));
    onToast(`Loaded specimen: ${spec.label}`);
  };

  const handleRunJsAnalysis = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourceCode.trim()) {
      onToast('Paste JavaScript or Electron source code before running static analysis.');
      return;
    }
    // Split multi-file markers if present (`// === path ===`)
    const sections = sourceCode.split(/^\/\/\s*===\s*(.+?)\s*===\s*$/m);
    const files: { path: string; content: string }[] = [];
    if (sections.length >= 3) {
      for (let i = 1; i < sections.length; i += 2) {
        const p = sections[i]?.trim() || filePath;
        const body = sections[i + 1] ?? '';
        files.push({ path: p, content: body.trim() });
      }
    } else {
      files.push({ path: filePath.trim() || 'snippet.js', content: sourceCode });
    }
    const result = analyzeJavascriptApplicationSource({ appName, files });
    setJsResult(result);
    onToast(`Static JS/Electron Evidence generated (${result.evidence_id}).`);
  };

  const handleSelectBinarySpecimen = (specId: string) => {
    const spec = BINARY_SPECIMENS.find((b) => b.id === specId);
    if (!spec) return;
    setUploadError(null);
    setHashRecord(null);
    setServerCrossCheck({ checking: false, serverSha256: null, matchesBrowser: null, error: null });
    setActiveFileForCrossCheck(null);
    setActiveBinaryId(spec.id);
    setBinaryResult(
      inspectBinaryHeaderBytes({
        fileName: spec.fileName,
        bytes: hexStringToBytes(spec.hexBytes),
      })
    );
  };

  const handleLocalFileInspect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    setServerCrossCheck({ checking: false, serverSha256: null, matchesBrowser: null, error: null });
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      // Web Crypto API within bounded RAM ceiling + incremental FIPS 180-4 fallback for large files
      const { sha256, headerBytes, record } = await computeBlobSha256WithRecord(file, 65_536, {
        crossVerify: file.size <= 4 * 1024 * 1024,
      });
      setHashRecord(record);
      setActiveBinaryId('custom_file');
      setActiveFileForCrossCheck(file.size <= 10 * 1024 * 1024 ? file : null);
      setBinaryResult(
        inspectBinaryHeaderBytes({
          fileName: file.name,
          bytes: headerBytes,
          originalFileSizeBytes: record.actualByteLength,
          fullFileSha256: sha256,
        })
      );
      onToast(
        `Hashed ${record.bytesProcessed.toLocaleString()} bytes via ${record.executedEngine} (${record.status}) and inspected ${headerBytes.byteLength.toLocaleString()} header bytes.`
      );
    } catch {
      setUploadError('Could not hash or read selected file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleServerCrossVerify = async () => {
    setServerCrossCheck({ checking: true, serverSha256: null, matchesBrowser: null, error: null });
    try {
      let bodyPayload: BodyInit;
      if (activeFileForCrossCheck) {
        bodyPayload = await activeFileForCrossCheck.arrayBuffer();
      } else {
        const spec = BINARY_SPECIMENS.find((b) => b.id === activeBinaryId);
        if (!spec) {
          throw new Error('File exceeds 10 MiB server cross-check limit; verify with local sha256sum.');
        }
        const bytes = hexStringToBytes(spec.hexBytes);
        bodyPayload = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      }
      const res = await fetch('/api/inspect-hash', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'x-file-name': binaryResult.fileName,
        },
        body: bodyPayload,
      });
      const data = (await res.json()) as { serverSha256?: string; error?: string };
      if (!res.ok || !data.serverSha256) {
        throw new Error(data.error || 'Server SHA-256 verification failed.');
      }
      const matches = data.serverSha256 === binaryResult.sha256;
      setServerCrossCheck({
        checking: false,
        serverSha256: data.serverSha256,
        matchesBrowser: matches,
        error: null,
      });
      onToast(
        matches
          ? 'Browser SHA-256 matches Node.js crypto.createHash("sha256") bit-for-bit.'
          : 'SHA-256 mismatch detected between browser and server!'
      );
    } catch (err) {
      setServerCrossCheck({
        checking: false,
        serverSha256: null,
        matchesBrowser: null,
        error: err instanceof Error ? err.message : 'Cross-verification failed.',
      });
    }
  };

  const jsEvidenceJson = useMemo(
    () =>
      JSON.stringify(
        {
          evidence_id: jsResult.evidence_id,
          operation: jsResult.operation,
          analysis_profile: jsResult.analysis_profile,
          normalized_result: {
            app_name: jsResult.appName,
            file_count: jsResult.fileCount,
            total_bytes: jsResult.totalBytes,
            modules: jsResult.modules,
            electron_ipc_edges: jsResult.electronIpcEdges,
            discovered_api_origins: jsResult.discoveredApiOrigins,
            release_exposures: jsResult.releaseExposures,
          },
          observations: jsResult.observations,
          inferences: jsResult.inferences,
          limitations: jsResult.limitations,
          unknowns: jsResult.unknowns,
        },
        null,
        2
      ),
    [jsResult]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1.5 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium text-blue-700 dark:text-blue-400">Interactive REA Studio</span>
            <span aria-hidden="true">·</span>
            <span>Static JS/Electron &amp; Release Exposure</span>
            <span aria-hidden="true">·</span>
            <span>Binary Header &amp; Magic Classifier</span>
            <span aria-hidden="true">·</span>
            <span>RL AgentEnv Builder</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
            Target Inspector &amp; RL Environment Studio
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Run engine-free static JavaScript/Electron IPC and release-exposure analysis with canonical <span className="font-mono">ev_*</span> Evidence records, classify binary/archive/model magic headers in memory, or generate AgentEnv RL environment capture plans.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg w-fit max-w-full shrink-0">
          {(
            [
              { id: 'js_electron', label: 'JS / Electron & Exposure', icon: FileCode2 },
              { id: 'binary_magic', label: 'Binary Magic Inspector', icon: Binary },
              { id: 'rl_agentenv', label: 'RL AgentEnv Builder', icon: Bot },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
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
      </div>

      {/* SUB-TAB 1: JS / ELECTRON & RELEASE EXPOSURE */}
      {subTab === 'js_electron' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <section className="xl:col-span-5 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800/80">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Source Input &amp; Specimens
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400">Static · Never Executed</span>
            </div>

            <div className="space-y-1.5">
              {JS_ANALYSIS_SPECIMENS.map((spec) => (
                <button
                  key={spec.id}
                  type="button"
                  onClick={() => handleLoadJsSpecimen(spec.id)}
                  className="w-full text-left px-3 py-2 rounded-md bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 transition-colors"
                >
                  <div className="text-xs font-medium text-slate-900 dark:text-slate-100">{spec.label}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{spec.description}</div>
                </button>
              ))}
            </div>

            <form onSubmit={handleRunJsAnalysis} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="js-app-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Target App / Bundle Name
                  </label>
                  <input
                    id="js-app-name"
                    type="text"
                    value={appName}
                    onChange={(e) => setAppName(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="js-file-path" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Default Module Path
                  </label>
                  <input
                    id="js-file-path"
                    type="text"
                    value={filePath}
                    onChange={(e) => setFilePath(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="js-source-code" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  JavaScript / Electron Source (use <span className="font-mono">{'// === path ==='}</span> for multiple files)
                </label>
                <textarea
                  id="js-source-code"
                  rows={12}
                  value={sourceCode}
                  onChange={(e) => setSourceCode(e.target.value)}
                  className="w-full p-3 font-mono text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors"
              >
                <Play className="w-3.5 h-3.5" />
                Run Static JS &amp; Release Exposure Analysis
              </button>
            </form>
          </section>

          <section className="xl:col-span-7 min-w-0 space-y-4">
            {/* Summary Metrics */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800/80">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Canonical Evidence Summary
                  </h2>
                  <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {jsResult.evidence_id} · {jsResult.fileCount} files · {jsResult.totalBytes.toLocaleString()} bytes
                  </p>
                </div>
                <span className="text-xs font-mono text-emerald-700 dark:text-emerald-400">
                  executed_target: false
                </span>
              </div>

              {/* Observations & Inferences */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="space-y-1.5">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">Observations</div>
                  <ul className="space-y-1 text-slate-600 dark:text-slate-400 list-disc pl-4">
                    {jsResult.observations.map((obs, idx) => (
                      <li key={idx}>{obs}</li>
                    ))}
                  </ul>
                </div>
                <div className="space-y-1.5">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">Inferences &amp; Scope</div>
                  <ul className="space-y-1 text-slate-600 dark:text-slate-400 list-disc pl-4">
                    {jsResult.inferences.length > 0 ? (
                      jsResult.inferences.map((inf, idx) => <li key={idx}>{inf}</li>)
                    ) : (
                      <li>No cross-layer IPC pairings inferred from this snippet.</li>
                    )}
                    {jsResult.limitations.slice(0, 1).map((lim, idx) => (
                      <li key={`lim-${idx}`}>{lim}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Electron IPC Edges */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Electron IPC &amp; Preload Boundaries ({jsResult.electronIpcEdges.length})
                </h3>
                {jsResult.electronIpcEdges.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No Electron IPC channels detected in submitted source.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                          <th className="py-2 px-3 font-medium">Channel / Global</th>
                          <th className="py-2 px-3 font-medium">Boundary</th>
                          <th className="py-2 px-3 font-medium">Location</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {jsResult.electronIpcEdges.map((edge, idx) => (
                          <tr key={idx}>
                            <td className="py-2 px-3 font-mono text-slate-900 dark:text-slate-100">{edge.channel}</td>
                            <td className="py-2 px-3 font-mono text-blue-700 dark:text-blue-400">{edge.direction}</td>
                            <td className="py-2 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                              {edge.file}:{edge.line}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Release Exposure Findings */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Release Exposure Findings ({jsResult.releaseExposures.length})
                </h3>
                {jsResult.releaseExposures.length === 0 ? (
                  <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    No hardcoded secrets, unsafe Electron flags, or source map references detected.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {jsResult.releaseExposures.map((finding) => (
                      <div
                        key={finding.id}
                        className={`p-3 rounded-md border text-xs space-y-1 ${
                          finding.severity === 'high'
                            ? 'bg-red-50 dark:bg-red-950/35 border-red-200 dark:border-red-800/70 text-red-900 dark:text-red-200'
                            : 'bg-amber-50 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-medium">
                            {finding.severity === 'high' ? (
                              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            )}
                            {finding.summary}
                          </span>
                          <span className="font-mono text-[11px] shrink-0">
                            {finding.file}:{finding.line}
                          </span>
                        </div>
                        <pre className="font-mono text-[11px] opacity-90 overflow-x-auto">
                          <code>{finding.snippet}</code>
                        </pre>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Discovered API Origins */}
              {jsResult.discoveredApiOrigins.length > 0 && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-1">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Discovered External API Origins (`allowed_origins` for Passive SPA Capture)
                  </h3>
                  <div className="font-mono text-xs text-slate-700 dark:text-slate-300">
                    {jsResult.discoveredApiOrigins.join(' · ')}
                  </div>
                </div>
              )}
            </div>

            <CodeArtifactBox
              filename={`${jsResult.appName}-evidence.json`}
              languageLabel="Canonical REA Evidence JSON"
              code={jsEvidenceJson}
            />

            <CodeArtifactBox
              filename="analyze-js.sh"
              languageLabel="REA CLI (Engine-Free JS/Electron)"
              code={jsResult.recommendedCli}
            />
          </section>
        </div>
      )}

      {/* SUB-TAB 2: BINARY MAGIC & ARTIFACT HEADER INSPECTOR */}
      {subTab === 'binary_magic' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <section className="xl:col-span-5 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="pb-2.5 border-b border-slate-100 dark:border-slate-800/80">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Inspect Local File or Built-In Specimen
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Streams all file bytes locally in 1 MiB chunks for true FIPS 180-4 full-file SHA-256 while retaining only the leading 64 KB for header magic classification — files are never executed.
              </p>
            </div>

            <label className="flex flex-col items-center justify-center gap-2 p-5 rounded-md border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/50 hover:bg-slate-100 dark:hover:bg-slate-800/60 cursor-pointer transition-colors">
              <Upload className="w-5 h-5 text-slate-500 dark:text-slate-400" />
              <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                Select any binary, APK, WASM, GGUF, SQLite, or firmware file
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                ELF · PE/MZ · Mach-O · WASM · GGUF · DEX · ZIP/APK · ESP32 · BEAM · Godot PCK · UnityFS
              </span>
              <input
                type="file"
                aria-label="Inspect local binary header"
                onChange={(e) => void handleLocalFileInspect(e)}
                className="sr-only"
              />
            </label>

            {uploadError && (
              <div role="alert" className="p-3 text-xs text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 rounded-md">
                {uploadError}
              </div>
            )}

            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Built-In Binary &amp; Artifact Header Specimens
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {BINARY_SPECIMENS.map((spec) => {
                  const active = activeBinaryId === spec.id;
                  return (
                    <button
                      key={spec.id}
                      type="button"
                      onClick={() => handleSelectBinarySpecimen(spec.id)}
                      className={`text-left px-3 py-2 rounded-md border text-xs transition-colors ${
                        active
                          ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-300 dark:border-blue-800 text-blue-900 dark:text-blue-200 font-medium'
                          : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="truncate">{spec.label}</div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {spec.fileName}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="xl:col-span-7 min-w-0 space-y-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800/80">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {binaryResult.formatLabel}
                  </h2>
                  <p className="text-xs font-mono text-slate-500 dark:text-slate-400 break-all">
                    {binaryResult.fileName} · {binaryResult.evidence_id}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {binaryResult.isPartialWindowInspected && (
                    <span className="px-2 py-0.5 text-[11px] font-medium rounded border bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800">
                      Partial Header Window (64 KB) · Full-File SHA-256
                    </span>
                  )}
                  <span className="text-xs font-mono text-blue-700 dark:text-blue-400">
                    {binaryResult.operation}
                  </span>
                </div>
              </div>

              {/* Cryptographic Identity & Byte Accounting */}
              <div className="p-3.5 rounded-md bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    Cryptographic File Identity (FIPS 180-4 SHA-256)
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleServerCrossVerify()}
                    disabled={serverCrossCheck.checking}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-blue-800 dark:text-blue-200 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/60 disabled:opacity-50 rounded transition-colors"
                  >
                    {serverCrossCheck.checking ? 'Verifying on Server...' : 'Cross-Verify SHA-256 on Server'}
                  </button>
                </div>

                <div className="space-y-1 font-mono text-[11px]">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <span className="text-slate-500 dark:text-slate-400">Full-File SHA-256 ({binaryResult.sha256Scope}):</span>
                    <span className="text-slate-900 dark:text-slate-100 break-all">{binaryResult.sha256}</span>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <span className="text-slate-500 dark:text-slate-400">Canonical Evidence ID:</span>
                    <span className="text-slate-900 dark:text-slate-100">{binaryResult.evidence_id}</span>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <span className="text-slate-500 dark:text-slate-400">Legacy Evidence ID (v1 compat):</span>
                    <span className="text-slate-600 dark:text-slate-400">{binaryResult.legacy_evidence_id_v1}</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800 text-[11px]">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Original File Size</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {binaryResult.originalFileSizeBytes.toLocaleString()} bytes
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Inspected Header Window</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {binaryResult.inspectedBytesCount.toLocaleString()} bytes
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Header Window Scope</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {binaryResult.isPartialWindowInspected ? 'Partial (Leading 64 KB)' : 'Complete File'}
                    </span>
                  </div>
                </div>

                {hashRecord && (
                  <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                    <span>Engine: {hashRecord.executedEngine}</span>
                    {hashRecord.independentVerificationEngine && (
                      <span>· Cross-Engine: {hashRecord.independentVerificationEngine}</span>
                    )}
                    <span>· Status: {hashRecord.status}</span>
                    <span>· {hashRecord.durationMs} ms</span>
                    <span>· {hashRecord.runId}</span>
                  </div>
                )}

                {serverCrossCheck.error && (
                  <div role="alert" className="p-2 rounded bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-[11px] text-red-800 dark:text-red-300">
                    {serverCrossCheck.error}
                  </div>
                )}

                {serverCrossCheck.serverSha256 && (
                  <div
                    role="status"
                    className={`p-2 rounded border text-[11px] font-mono ${
                      serverCrossCheck.matchesBrowser
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                        : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-800 dark:text-red-300'
                    }`}
                  >
                    {serverCrossCheck.matchesBrowser ? 'MATCH' : 'MISMATCH'} · Node crypto.createHash(&apos;sha256&apos;): {serverCrossCheck.serverSha256}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500 dark:text-slate-400">Architecture &amp; Endianness</div>
                  <div className="font-mono font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                    {binaryResult.architecture} · {binaryResult.endianness}
                  </div>
                </div>
                <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500 dark:text-slate-400">Recommended REA Provider</div>
                  <div className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                    {binaryResult.recommendedProvider}
                  </div>
                </div>
                <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500 dark:text-slate-400">MCP Tool Route</div>
                  <div className="font-mono text-slate-900 dark:text-slate-100 mt-0.5">
                    {binaryResult.recommendedMcpTool}
                  </div>
                </div>
                <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500 dark:text-slate-400">Leading Magic Bytes</div>
                  <div className="font-mono text-slate-900 dark:text-slate-100 mt-0.5">
                    {binaryResult.magicHex}
                  </div>
                </div>
              </div>

              {binaryResult.details.length > 0 && (
                <div className="space-y-1.5 text-xs">
                  {binaryResult.details.map((d, idx) => (
                    <div
                      key={idx}
                      className="flex flex-wrap items-center justify-between gap-2 py-1.5 border-b border-slate-100 dark:border-slate-800/80"
                    >
                      <span className="text-slate-500 dark:text-slate-400">{d.label}</span>
                      <span className="font-mono text-slate-900 dark:text-slate-100">{d.value}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Hex &amp; ASCII Header Preview (Leading 64 Bytes)
                </div>
                <pre className="p-3.5 rounded-md bg-slate-900 dark:bg-slate-950 border border-slate-800 text-slate-100 font-mono text-xs overflow-x-auto leading-relaxed">
                  <code>{binaryResult.hexPreviewLines.join('\n')}</code>
                </pre>
              </div>
            </div>

            <CodeArtifactBox
              filename={`${binaryResult.fileName}-evidence.json`}
              languageLabel="Standalone Verifiable Evidence JSON (sha256sum compatible)"
              code={JSON.stringify(
                {
                  schema: 'rea.binary_identity_evidence.v2',
                  fileName: binaryResult.fileName,
                  evidence_id: binaryResult.evidence_id,
                  legacy_evidence_id_v1: binaryResult.legacy_evidence_id_v1,
                  sha256: binaryResult.sha256,
                  sha256Scope: binaryResult.sha256Scope,
                  originalFileSizeBytes: binaryResult.originalFileSizeBytes,
                  inspectedBytesCount: binaryResult.inspectedBytesCount,
                  isPartialWindowInspected: binaryResult.isPartialWindowInspected,
                  formatId: binaryResult.formatId,
                  formatLabel: binaryResult.formatLabel,
                  architecture: binaryResult.architecture,
                  endianness: binaryResult.endianness,
                  magicHex: binaryResult.magicHex,
                  operation: binaryResult.operation,
                  recommendedProvider: binaryResult.recommendedProvider,
                  recommendedMcpTool: binaryResult.recommendedMcpTool,
                  details: binaryResult.details,
                  ...(serverCrossCheck.serverSha256
                    ? {
                        serverCrossVerification: {
                          serverSha256: serverCrossCheck.serverSha256,
                          matchesBrowser: serverCrossCheck.matchesBrowser,
                        },
                      }
                    : {}),
                },
                null,
                2
              )}
              maxHeightClass="max-h-[260px]"
            />

            <CodeArtifactBox
              filename="inspect-target.sh"
              languageLabel="REA CLI Inspection Command"
              code={binaryResult.recommendedCli}
            />
          </section>
        </div>
      )}

      {/* SUB-TAB 3: RL AGENTENV ENVIRONMENT BUILDER */}
      {subTab === 'rl_agentenv' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <section className="xl:col-span-5 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="pb-2.5 border-b border-slate-100 dark:border-slate-800/80">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                AgentEnv RL Environment Configuration
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Compatible with AgentEnv v0.9.1431 + Docker + Python 3.12 (Web SPA HAR/CDP or Linux Desktop Build Computer).
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
              <button
                type="button"
                onClick={() =>
                  setRlConfig((prev) => ({
                    ...prev,
                    mode: 'web_app',
                    targetUrlOrApp: 'http://127.0.0.1:3000',
                    operations: 'listing, creating, renaming, and deleting folders',
                  }))
                }
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  rlConfig.mode === 'web_app'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Web App (HAR / CDP)
              </button>
              <button
                type="button"
                onClick={() =>
                  setRlConfig((prev) => ({
                    ...prev,
                    mode: 'linux_desktop',
                    targetUrlOrApp: 'inkscape',
                    operations: 'opening a poster SVG, changing the headline text, and saving the output',
                  }))
                }
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  rlConfig.mode === 'linux_desktop'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Linux Desktop App
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label htmlFor="rl-env-name" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Environment Name
                </label>
                <input
                  id="rl-env-name"
                  type="text"
                  value={rlConfig.envName}
                  onChange={(e) => setRlConfig((p) => ({ ...p, envName: e.target.value }))}
                  className="w-full px-3 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label htmlFor="rl-target" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {rlConfig.mode === 'web_app' ? 'Test Web App URL' : 'Linux Desktop Application'}
                </label>
                <input
                  id="rl-target"
                  type="text"
                  value={rlConfig.targetUrlOrApp}
                  onChange={(e) => setRlConfig((p) => ({ ...p, targetUrlOrApp: e.target.value }))}
                  className="w-full px-3 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label htmlFor="rl-ops" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Operations / Task Specification
                </label>
                <textarea
                  id="rl-ops"
                  rows={3}
                  value={rlConfig.operations}
                  onChange={(e) => setRlConfig((p) => ({ ...p, operations: e.target.value }))}
                  className="w-full p-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="rl-output-dir" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Output Directory (New/Empty)
                  </label>
                  <input
                    id="rl-output-dir"
                    type="text"
                    value={rlConfig.outputDir}
                    onChange={(e) => setRlConfig((p) => ({ ...p, outputDir: e.target.value }))}
                    className="w-full px-3 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  />
                </div>
                {rlConfig.mode === 'web_app' && (
                  <div>
                    <label htmlFor="rl-secret-var" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Auth Secret Env Variable
                    </label>
                    <input
                      id="rl-secret-var"
                      type="text"
                      value={rlConfig.secretEnvVarName}
                      onChange={(e) => setRlConfig((p) => ({ ...p, secretEnvVarName: e.target.value }))}
                      className="w-full px-3 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                    />
                  </div>
                )}
              </div>

              <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={rlConfig.dryRun}
                  onChange={(e) => setRlConfig((p) => ({ ...p, dryRun: e.target.checked }))}
                  className="rounded border-slate-300 dark:border-slate-700"
                />
                Include <span className="font-mono">--dry-run</span> to inspect coverage report before writing files
              </label>
            </div>
          </section>

          <section className="xl:col-span-7 min-w-0 space-y-4">
            <CodeArtifactBox
              filename={`${rlConfig.envName}-agent-prompt.txt`}
              languageLabel="AI Agent Prompt (AgentEnv)"
              code={rlPlan.agentPrompt}
            />

            <CodeArtifactBox
              filename={`${rlConfig.envName}-build.sh`}
              languageLabel="REA CLI Build Command"
              code={rlPlan.cliCommand}
            />

            <CodeArtifactBox
              filename={`${rlConfig.envName}-mcp-sequence.json`}
              languageLabel="MCP Tool Sequence JSON"
              code={rlPlan.mcpSequenceJson}
            />

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Verification &amp; Coverage Checklist
              </h3>
              <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-400 list-disc pl-4">
                {rlPlan.coverageChecklist.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
