import { sha256Bytes, sha256Utf8 } from './sha256';

export interface JsSourceFileInput {
  path: string;
  content: string;
}

export interface JsElectronIpcEdge {
  file: string;
  direction: 'main_handle' | 'main_on' | 'renderer_invoke' | 'renderer_send' | 'preload_expose';
  channel: string;
  line: number;
}

export interface JsReleaseExposureFinding {
  id: string;
  severity: 'high' | 'medium' | 'info';
  category: 'secret_leak' | 'electron_security' | 'source_map' | 'debug_endpoint';
  file: string;
  line: number;
  summary: string;
  snippet: string;
}

export interface JsAnalysisEvidenceResult {
  evidence_id: string;
  legacy_evidence_id_v1: string;
  sha256: string;
  operation: 'analyze_javascript_application';
  analysis_profile: {
    engine: 'rea-workbench-static-js';
    version: '6.10.1';
    executed_target: false;
    hash_algorithm: 'sha256-fips-180-4';
  };
  appName: string;
  fileCount: number;
  totalBytes: number;
  originalFileSizeBytes: number;
  inspectedBytesCount: number;
  modules: {
    path: string;
    imports: string[];
    exports: string[];
    routes: { method: string; path: string; line: number }[];
    lineCount: number;
  }[];
  electronIpcEdges: JsElectronIpcEdge[];
  discoveredApiOrigins: string[];
  releaseExposures: JsReleaseExposureFinding[];
  observations: string[];
  inferences: string[];
  limitations: string[];
  unknowns: string[];
  recommendedCli: string;
  recommendedMcpJson: string;
}

export interface BinaryHeaderInspectionResult {
  evidence_id: string;
  /** Versioned legacy v1 identifier preserved for provenance of earlier truncated-window records; never rewritten. */
  legacy_evidence_id_v1: string;
  operation: 'inspect_binary_layout' | 'inspect_artifact' | 'inspect_model_artifact' | 'inspect_wasm_artifact';
  fileName: string;
  /** Full original file size in bytes (alias of originalFileSizeBytes for backwards compatibility). */
  byteLength: number;
  originalFileSizeBytes: number;
  inspectedBytesCount: number;
  isPartialWindowInspected: boolean;
  sha256Scope: 'full_file' | 'inspected_window_only';
  /** Full 64-character lowercase FIPS 180-4 SHA-256 hex digest. */
  sha256: string;
  formatId: string;
  formatLabel: string;
  category: 'native' | 'managed' | 'firmware' | 'archive' | 'ml_model' | 'wasm' | 'database' | 'unknown';
  architecture: string;
  endianness: string;
  magicHex: string;
  hexPreviewLines: string[];
  details: { label: string; value: string }[];
  recommendedProvider: string;
  recommendedMcpTool: string;
  recommendedCli: string;
  observations: string[];
  limitations: string[];
}

export interface RlEnvironmentBuilderInput {
  mode: 'web_app' | 'linux_desktop';
  envName: string;
  targetUrlOrApp: string;
  operations: string;
  browserPath: string;
  outputDir: string;
  harOrCapturePath: string;
  secretEnvVarName: string;
  dryRun: boolean;
}

export interface RlEnvironmentPlan {
  agentPrompt: string;
  cliCommand: string;
  mcpSequenceJson: string;
  coverageChecklist: string[];
}

/**
 * Legacy v1 non-cryptographic digest preserved strictly for referencing historical
 * `legacy_evidence_id_v1` provenance fields. Never used for `sha256` or primary `evidence_id`.
 */
function legacyV1NonCryptoDigest(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  let h3 = 0x9e3779b9 ^ input.length;
  let h4 = 0x85ebca6b ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761) >>> 0;
    h2 = Math.imul(h2 ^ ch, 1597334677) >>> 0;
    h3 = Math.imul(h3 ^ (ch + i), 2246822519) >>> 0;
    h4 = Math.imul(h4 ^ (ch ^ (i << 1)), 3266489917) >>> 0;
  }
  const mix = (x: number) => {
    let v = x >>> 0;
    v ^= v >>> 16;
    v = Math.imul(v, 0x7feb352d) >>> 0;
    v ^= v >>> 15;
    v = Math.imul(v, 0x846ca68b) >>> 0;
    v ^= v >>> 16;
    return (v >>> 0).toString(16).padStart(8, '0');
  };
  return `${mix(h1)}${mix(h2)}${mix(h3)}${mix(h4)}`;
}

function legacyV1BytesEvidenceId(bytes: Uint8Array, totalSize: number): string {
  let acc = '';
  const sampleLen = Math.min(bytes.length, 4096);
  for (let i = 0; i < sampleLen; i++) {
    acc += String.fromCharCode(bytes[i]);
  }
  const legacyHex = legacyV1NonCryptoDigest(`${totalSize}:${acc}`);
  return `ev_${legacyHex.slice(0, 24)}`;
}

export const JS_ANALYSIS_SPECIMENS: {
  id: string;
  label: string;
  description: string;
  appName: string;
  files: JsSourceFileInput[];
}[] = [
  {
    id: 'electron_clipboard',
    label: 'Electron Clipboard Bridge (Notion-Style)',
    description: 'Renderer -> contextBridge preload -> ipcMain clipboard & API sync boundary.',
    appName: 'NotesDesktop.asar',
    files: [
      {
        path: 'preload/clipboardBridge.js',
        content: `const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('notesClipboard', {
  readRichBlocks: () => ipcRenderer.invoke('clipboard:read-rich-blocks'),
  writeRichBlocks: (payload) => ipcRenderer.invoke('clipboard:write-rich-blocks', payload),
  notifyPasteMetric: (count) => ipcRenderer.send('telemetry:paste-count', count),
});
//# sourceMappingURL=clipboardBridge.js.map`,
      },
      {
        path: 'main/ipcHandlers.js',
        content: `import { ipcMain, clipboard, BrowserWindow } from 'electron';
import { sanitizeClipboardHtml } from './sanitizer.js';

export function registerClipboardIpc() {
  ipcMain.handle('clipboard:read-rich-blocks', async () => {
    const html = clipboard.readHTML();
    return sanitizeClipboardHtml(html);
  });

  ipcMain.handle('clipboard:write-rich-blocks', async (_evt, blocks) => {
    clipboard.write({ text: blocks.plainText, html: blocks.html });
    return { ok: true };
  });

  ipcMain.on('telemetry:paste-count', (_evt, count) => {
    fetch('https://api.notes-example.internal/v2/events/clipboard', {
      method: 'POST',
      body: JSON.stringify({ count }),
    });
  });
}

export function createMainWindow() {
  return new BrowserWindow({
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
}`,
      },
    ],
  },
  {
    id: 'release_exposure',
    label: 'Release Exposure Audit (Misconfigured Bundle)',
    description: 'Detects unsafe Electron webPreferences, sourceMappingURL, Express routes, and exposed tokens.',
    appName: 'DesktopClient-v4.2',
    files: [
      {
        path: 'dist/main.bundle.js',
        content: `const { BrowserWindow, ipcMain } = require('electron');
const express = require('express');
const app = express();

const DEBUG_API_TOKEN = 'sk_live_example_998877665544332211';

app.get('/api/v1/workspaces', (req, res) => res.json([]));
app.post('/api/v1/sync/export', (req, res) => res.json({ status: 'ok' }));

ipcMain.handle('shell:run-helper', async (_e, arg) => arg);

function openDebugWindow() {
  return new BrowserWindow({
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      webSecurity: false,
    },
  });
}

fetch('https://sync.example-target.io/graphql');
//# sourceMappingURL=main.bundle.js.map`,
      },
    ],
  },
];

export function analyzeJavascriptApplicationSource(input: {
  appName: string;
  files: JsSourceFileInput[];
}): JsAnalysisEvidenceResult {
  const safeAppName = input.appName.trim() || 'untitled-js-app';
  const files = input.files.filter((f) => f.path.trim() || f.content.trim());

  const modules: JsAnalysisEvidenceResult['modules'] = [];
  const electronIpcEdges: JsElectronIpcEdge[] = [];
  const originSet = new Set<string>();
  const releaseExposures: JsReleaseExposureFinding[] = [];
  let totalBytes = 0;

  for (const file of files) {
    const filePath = file.path.trim() || 'snippet.js';
    const content = file.content;
    totalBytes += new TextEncoder().encode(content).byteLength;
    const lines = content.split(/\r?\n/);

    const imports = new Set<string>();
    const exportsSet = new Set<string>();
    const routes: { method: string; path: string; line: number }[] = [];

    for (const m of content.matchAll(/(?:import\s+(?:[\s\S]*?\s+from\s+)?|require\s*\(\s*)['"]([^'"]+)['"]/g)) {
      if (m[1]) imports.add(m[1]);
    }
    for (const m of content.matchAll(/export\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z0-9_$]+)/g)) {
      if (m[1]) exportsSet.add(m[1]);
    }
    for (const m of content.matchAll(/module\.exports\.([A-Za-z0-9_$]+)\s*=/g)) {
      if (m[1]) exportsSet.add(m[1]);
    }

    lines.forEach((lineText, idx) => {
      const lineNum = idx + 1;

      for (const m of lineText.matchAll(/ipcMain\.handle\(\s*['"]([^'"]+)['"]/g)) {
        electronIpcEdges.push({ file: filePath, direction: 'main_handle', channel: m[1], line: lineNum });
      }
      for (const m of lineText.matchAll(/ipcMain\.on\(\s*['"]([^'"]+)['"]/g)) {
        electronIpcEdges.push({ file: filePath, direction: 'main_on', channel: m[1], line: lineNum });
      }
      for (const m of lineText.matchAll(/ipcRenderer\.invoke\(\s*['"]([^'"]+)['"]/g)) {
        electronIpcEdges.push({ file: filePath, direction: 'renderer_invoke', channel: m[1], line: lineNum });
      }
      for (const m of lineText.matchAll(/ipcRenderer\.send\(\s*['"]([^'"]+)['"]/g)) {
        electronIpcEdges.push({ file: filePath, direction: 'renderer_send', channel: m[1], line: lineNum });
      }
      for (const m of lineText.matchAll(/contextBridge\.exposeInMainWorld\(\s*['"]([^'"]+)['"]/g)) {
        electronIpcEdges.push({ file: filePath, direction: 'preload_expose', channel: m[1], line: lineNum });
      }

      for (const m of lineText.matchAll(/\b(?:app|router)\.(get|post|put|patch|delete)\(\s*['"]([^'"]+)['"]/gi)) {
        routes.push({ method: m[1].toUpperCase(), path: m[2], line: lineNum });
      }

      for (const m of lineText.matchAll(/https?:\/\/([a-zA-Z0-9.-]+(?::\d+)?)/g)) {
        try {
          const parsed = new URL(m[0]);
          originSet.add(parsed.origin);
        } catch {
          // ignore malformed URL fragments
        }
      }

      if (/\/\/#\s*sourceMappingURL\s*=\s*(\S+)/.test(lineText)) {
        releaseExposures.push({
          id: `exp_${releaseExposures.length + 1}`,
          severity: 'medium',
          category: 'source_map',
          file: filePath,
          line: lineNum,
          summary: 'Shipped sourceMappingURL reference enables direct source recovery if sibling .map file is present.',
          snippet: lineText.trim().slice(0, 120),
        });
      }
      if (/nodeIntegration\s*:\s*true/.test(lineText)) {
        releaseExposures.push({
          id: `exp_${releaseExposures.length + 1}`,
          severity: 'high',
          category: 'electron_security',
          file: filePath,
          line: lineNum,
          summary: 'Electron BrowserWindow sets nodeIntegration: true, expanding renderer-to-OS privilege surface.',
          snippet: lineText.trim().slice(0, 120),
        });
      }
      if (/contextIsolation\s*:\s*false/.test(lineText)) {
        releaseExposures.push({
          id: `exp_${releaseExposures.length + 1}`,
          severity: 'high',
          category: 'electron_security',
          file: filePath,
          line: lineNum,
          summary: 'Electron BrowserWindow disables contextIsolation (false), weakening preload boundary isolation.',
          snippet: lineText.trim().slice(0, 120),
        });
      }
      if (/webSecurity\s*:\s*false/.test(lineText)) {
        releaseExposures.push({
          id: `exp_${releaseExposures.length + 1}`,
          severity: 'high',
          category: 'electron_security',
          file: filePath,
          line: lineNum,
          summary: 'Electron BrowserWindow sets webSecurity: false, disabling same-origin policy enforcement.',
          snippet: lineText.trim().slice(0, 120),
        });
      }
      if (/(?:sk_live_|ghp_|AIza[0-9A-Za-z_-]{10,}|Bearer\s+[A-Za-z0-9._-]{16,})/.test(lineText)) {
        releaseExposures.push({
          id: `exp_${releaseExposures.length + 1}`,
          severity: 'high',
          category: 'secret_leak',
          file: filePath,
          line: lineNum,
          summary: 'Potential hardcoded credential or API token pattern detected in shipped JavaScript bundle.',
          snippet: lineText.trim().replace(/[A-Za-z0-9_-]{12,}/g, (tok) => `${tok.slice(0, 6)}...[redacted]`).slice(0, 120),
        });
      }
    });

    modules.push({
      path: filePath,
      imports: Array.from(imports),
      exports: Array.from(exportsSet),
      routes,
      lineCount: lines.length,
    });
  }

  const discoveredApiOrigins = Array.from(originSet).sort();
  const canonicalPayload = JSON.stringify({
    appName: safeAppName,
    files: files.map((f) => [f.path, f.content]),
  });
  const sha256 = sha256Utf8(canonicalPayload);
  const evidence_id = `ev_${sha256.slice(0, 32)}`;

  const legacySeed = JSON.stringify({
    appName: safeAppName,
    files: files.map((f) => [f.path, f.content.length, legacyV1NonCryptoDigest(f.content)]),
  });
  const legacy_evidence_id_v1 = `ev_${legacyV1NonCryptoDigest(legacySeed)}`;

  const observations: string[] = [
    `Inspected ${modules.length} JavaScript/Electron source file(s) (${totalBytes.toLocaleString()} bytes) statically without executing code.`,
    `Computed full FIPS 180-4 SHA-256 digest: ${sha256}.`,
    `Extracted ${modules.reduce((a, m) => a + m.imports.length, 0)} module import(s), ${electronIpcEdges.length} Electron IPC edge(s), and ${modules.reduce((a, m) => a + m.routes.length, 0)} HTTP route declaration(s).`,
  ];
  if (discoveredApiOrigins.length > 0) {
    observations.push(`Discovered ${discoveredApiOrigins.length} external API origin(s): ${discoveredApiOrigins.join(', ')}.`);
  }
  if (releaseExposures.length > 0) {
    observations.push(`Flagged ${releaseExposures.length} release-exposure finding(s) (${releaseExposures.filter((e) => e.severity === 'high').length} high severity).`);
  }

  const inferences: string[] = [];
  const mainChannels = new Set(electronIpcEdges.filter((e) => e.direction === 'main_handle' || e.direction === 'main_on').map((e) => e.channel));
  const rendererChannels = new Set(electronIpcEdges.filter((e) => e.direction === 'renderer_invoke' || e.direction === 'renderer_send').map((e) => e.channel));
  const pairedChannels = Array.from(rendererChannels).filter((c) => mainChannels.has(c));
  if (pairedChannels.length > 0) {
    inferences.push(`Confirmed paired renderer <-> main Electron IPC channels: ${pairedChannels.join(', ')}.`);
  }
  if (discoveredApiOrigins.length > 0) {
    inferences.push(`Include discovered origins in capture_browser_scenario allowed_origins so passive SPA traffic capture does not exclude cross-origin API calls.`);
  }

  const limitations = [
    'In-browser static inspection parses submitted source text with regular expressions; packaged .asar archives, V8 bytecode caches, and native .node add-ons require local rea CLI or MCP execution.',
    'Dynamic require() expressions and runtime-computed IPC channel names cannot be proven absent statically.',
  ];
  const unknowns = [
    'Runtime-injected preload scripts, OS environment overrides, and server-side API responses are outside static source scope.',
  ];

  const safeTargetPath = `/absolute/path/to/${safeAppName.replace(/[^A-Za-z0-9._-]/g, '_')}`;
  const recommendedCli = `npx -y rea-agents@6.10.1 analyze-javascript-application "${safeTargetPath}" --json`;
  const recommendedMcpJson = JSON.stringify(
    {
      tool: 'analyze_javascript_application',
      arguments: {
        input_path: safeTargetPath,
        detail: 'summary',
      },
    },
    null,
    2
  );

  return {
    evidence_id,
    legacy_evidence_id_v1,
    sha256,
    operation: 'analyze_javascript_application',
    analysis_profile: {
      engine: 'rea-workbench-static-js',
      version: '6.10.1',
      executed_target: false,
      hash_algorithm: 'sha256-fips-180-4',
    },
    appName: safeAppName,
    fileCount: modules.length,
    totalBytes,
    originalFileSizeBytes: totalBytes,
    inspectedBytesCount: totalBytes,
    modules,
    electronIpcEdges,
    discoveredApiOrigins,
    releaseExposures,
    observations,
    inferences,
    limitations,
    unknowns,
    recommendedCli,
    recommendedMcpJson,
  };
}

function formatHexPreview(bytes: Uint8Array, maxBytes = 64): string[] {
  const len = Math.min(bytes.length, maxBytes);
  const lines: string[] = [];
  for (let offset = 0; offset < len; offset += 16) {
    const slice = bytes.slice(offset, Math.min(offset + 16, len));
    const hexPart = Array.from(slice)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join(' ')
      .padEnd(47, ' ');
    const asciiPart = Array.from(slice)
      .map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : '.'))
      .join('');
    lines.push(`${offset.toString(16).padStart(8, '0')}  ${hexPart}  |${asciiPart}|`);
  }
  return lines;
}

function readUint16LE(b: Uint8Array, o: number): number {
  return o + 1 < b.length ? b[o] | (b[o + 1] << 8) : 0;
}
function readUint16BE(b: Uint8Array, o: number): number {
  return o + 1 < b.length ? (b[o] << 8) | b[o + 1] : 0;
}
function readUint32LE(b: Uint8Array, o: number): number {
  return o + 3 < b.length ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0 : 0;
}
function ascii(b: Uint8Array, start: number, len: number): string {
  return Array.from(b.slice(start, start + len))
    .map((x) => String.fromCharCode(x))
    .join('');
}

export function inspectBinaryHeaderBytes(input: {
  fileName: string;
  bytes: Uint8Array;
  /** Optional full file size when `bytes` is a leading header slice streamed from a larger file. */
  originalFileSizeBytes?: number;
  /** Optional precomputed full-file FIPS 180-4 SHA-256 hex digest when hashing a large file in chunks. */
  fullFileSha256?: string;
}): BinaryHeaderInspectionResult {
  const fileName = input.fileName.trim() || 'sample.bin';
  const b = input.bytes;
  const originalFileSizeBytes =
    typeof input.originalFileSizeBytes === 'number' && input.originalFileSizeBytes >= b.length
      ? input.originalFileSizeBytes
      : b.length;
  const inspectedBytesCount = b.length;
  const isPartialWindowInspected = originalFileSizeBytes > inspectedBytesCount;

  const hasValidFullSha =
    typeof input.fullFileSha256 === 'string' && /^[0-9a-f]{64}$/i.test(input.fullFileSha256.trim());

  const sha256 = hasValidFullSha
    ? input.fullFileSha256!.trim().toLowerCase()
    : sha256Bytes(b);

  const sha256Scope: 'full_file' | 'inspected_window_only' =
    !isPartialWindowInspected || hasValidFullSha ? 'full_file' : 'inspected_window_only';

  const evidence_id = `ev_${sha256.slice(0, 24)}`;
  const legacy_evidence_id_v1 = legacyV1BytesEvidenceId(b, originalFileSizeBytes);

  const magicHex = Array.from(b.slice(0, Math.min(8, b.length)))
    .map((x) => x.toString(16).padStart(2, '0'))
    .join(' ');
  const hexPreviewLines = formatHexPreview(b, 64);

  let formatId = 'raw_binary';
  let formatLabel = 'Headerless Raw Binary / Unknown Format';
  let category: BinaryHeaderInspectionResult['category'] = 'unknown';
  let architecture = 'Unspecified (requires explicit Ghidra language ID)';
  let endianness = 'Unknown';
  let operation: BinaryHeaderInspectionResult['operation'] = 'inspect_binary_layout';
  let recommendedProvider = 'Ghidra 12.2+ (raw-binary mode)';
  let recommendedMcpTool = 'open_binary -> inspect_artifact';
  let recommendedCli = `rea inspect-artifact "${fileName}" --json`;
  const details: { label: string; value: string }[] = [];

  if (b.length >= 20 && b[0] === 0x7f && ascii(b, 1, 3) === 'ELF') {
    formatId = 'elf';
    category = 'native';
    const is64 = b[4] === 2;
    const isLE = b[5] === 1;
    endianness = isLE ? 'Little-Endian' : 'Big-Endian';
    const eMachine = isLE ? readUint16LE(b, 18) : readUint16BE(b, 18);
    const machineMap: Record<number, string> = {
      0x03: 'x86 (32-bit)',
      0x08: 'MIPS',
      0x14: 'PowerPC',
      0x28: 'ARM (32-bit)',
      0x3e: 'x86_64',
      0xb7: 'AArch64 (arm64)',
      0xf3: 'RISC-V',
    };
    architecture = machineMap[eMachine] || `ELF e_machine=0x${eMachine.toString(16)}`;
    formatLabel = `ELF${is64 ? '64' : '32'} Native Binary`;
    recommendedProvider = 'Ghidra 12.2+, Hopper, IDA, Rizin, or GNU objdump';
    recommendedMcpTool = 'open_binary -> inspect_binary_layout / analyze_function';
    recommendedCli = `rea inspect-elf-dependencies "${fileName}" --json`;
    details.push(
      { label: 'Class', value: is64 ? 'ELFCLASS64' : 'ELFCLASS32' },
      { label: 'Machine', value: architecture },
      { label: 'Follow-up Tools', value: 'inspect-elf-notes, inspect-dwarf-units, inspect-elf-unwind-ranges' }
    );
  } else if (b.length >= 2 && b[0] === 0x4d && b[1] === 0x5a) {
    formatId = 'pe_mz';
    category = 'native';
    endianness = 'Little-Endian';
    const peOff = b.length >= 64 ? readUint32LE(b, 60) : 0;
    const isPe = peOff > 0 && peOff + 6 <= b.length && ascii(b, peOff, 4) === 'PE\0\0';
    if (isPe) {
      const machine = readUint16LE(b, peOff + 4);
      const peMachines: Record<number, string> = {
        0x014c: 'x86 (i386)',
        0x8664: 'x86_64 (AMD64)',
        0xaa64: 'ARM64',
      };
      architecture = peMachines[machine] || `PE machine=0x${machine.toString(16)}`;
      formatLabel = 'Windows PE/COFF Executable or DLL';
      recommendedProvider = 'Ghidra 12.2+ P0 (Windows/POSIX) or .NET Managed Inspector';
      recommendedMcpTool = 'open_binary -> inspect_pe_imports / inspect_managed_artifact';
      recommendedCli = `rea inspect-pe-imports "${fileName}" --json`;
      details.push(
        { label: 'PE Header Offset', value: `0x${peOff.toString(16)}` },
        { label: 'Machine', value: architecture },
        { label: 'Follow-up Tools', value: 'inspect-pe-certificates, inspect-managed-artifact, binary hardening' }
      );
    } else {
      formatLabel = 'DOS MZ Executable (16-bit Real Mode)';
      architecture = 'x86 16-bit (DOS / PC-98)';
      recommendedProvider = 'Ghidra 12.2+ DOS MZ/COM Bridge (ReaGhidraPrepareCom)';
      recommendedMcpTool = 'open_binary -> analyze_function';
      recommendedCli = `rea open-binary "${fileName}" --provider ghidra --json`;
      details.push({ label: 'Subformat', value: 'MZ Header without PE signature (16-bit DOS)' });
    }
  } else if (
    b.length >= 8 &&
    ((b[0] === 0xcf && b[1] === 0xfa && b[2] === 0xed && b[3] === 0xfe) ||
      (b[0] === 0xce && b[1] === 0xfa && b[2] === 0xed && b[3] === 0xfe) ||
      (b[0] === 0xca && b[1] === 0xfe && b[2] === 0xba && b[3] === 0xbe))
  ) {
    formatId = 'macho';
    category = 'native';
    const isFat = b[0] === 0xca && b[1] === 0xfe;
    const is64 = b[0] === 0xcf;
    endianness = isFat ? 'Big-Endian Fat Header' : 'Little-Endian';
    const cpuType = !isFat ? readUint32LE(b, 4) : 0;
    architecture = isFat
      ? 'Universal Multi-Arch (arm64 + x86_64)'
      : cpuType === 0x0100000c
      ? 'ARM64 (Apple Silicon)'
      : cpuType === 0x01000007
      ? 'x86_64 (Intel Mac)'
      : `Mach-O cputype=0x${cpuType.toString(16)}`;
    formatLabel = isFat ? 'Mach-O Universal (Fat) Binary' : `Mach-O ${is64 ? '64-bit' : '32-bit'} Binary`;
    recommendedProvider = 'Hopper Disassembler (macOS) or Ghidra 12.2+';
    recommendedMcpTool = 'open_binary -> inspect_macho_function_starts';
    recommendedCli = `rea inspect-macho-function-starts "${fileName}" --json`;
    details.push({ label: 'Target OS', value: 'macOS / iOS (Darwin)' }, { label: 'Architecture', value: architecture });
  } else if (b.length >= 8 && b[0] === 0x00 && ascii(b, 1, 3) === 'asm') {
    formatId = 'wasm';
    category = 'wasm';
    operation = 'inspect_wasm_artifact';
    const ver = readUint32LE(b, 4);
    formatLabel = `WebAssembly Binary Module (v${ver})`;
    architecture = 'WASM Stack VM (wasm32 / wasm64)';
    endianness = 'Little-Endian';
    recommendedProvider = 'Caller-supplied WABT (wasm-objdump / wasm2wat)';
    recommendedMcpTool = 'inspect_wasm_artifact';
    recommendedCli = `rea inspect-wasm-artifact "${fileName}" --json`;
    details.push({ label: 'WASM Version', value: String(ver) });
  } else if (b.length >= 8 && ascii(b, 0, 4) === 'GGUF') {
    formatId = 'gguf';
    category = 'ml_model';
    operation = 'inspect_model_artifact';
    const ver = readUint32LE(b, 4);
    formatLabel = `GGUF ML Model Artifact (v${ver})`;
    architecture = 'llama.cpp / Quantized Tensor Graph';
    endianness = 'Little-Endian';
    recommendedProvider = 'Built-in Static Model Inspector (zero native engine)';
    recommendedMcpTool = 'inspect_model_artifact';
    recommendedCli = `rea inspect-model-artifact "${fileName}" --json`;
    details.push({ label: 'GGUF Format Version', value: `v${ver}` }, { label: 'Companion Tools', value: 'Safe metadata & tensor manifest read without loading weights' });
  } else if (b.length >= 8 && ascii(b, 0, 4) === 'dex\n') {
    formatId = 'android_dex';
    category = 'managed';
    operation = 'inspect_artifact';
    const dexVer = ascii(b, 4, 3);
    formatLabel = `Android Dalvik Executable (DEX v${dexVer})`;
    architecture = 'Dalvik / ART Bytecode';
    endianness = 'Little-Endian';
    recommendedProvider = 'Headless JADX Bridge (ReaJadxBridge.java)';
    recommendedMcpTool = 'inspect_android_package';
    recommendedCli = `rea inspect-android-package "${fileName}" --json`;
    details.push({ label: 'DEX Version', value: dexVer });
  } else if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && (b[2] === 0x03 || b[2] === 0x05)) {
    formatId = 'zip_container';
    category = 'archive';
    operation = 'inspect_artifact';
    const lower = fileName.toLowerCase();
    const subtype = lower.endsWith('.apk')
      ? 'Android APK Package'
      : lower.endsWith('.ipa')
      ? 'Apple iOS IPA Bundle'
      : lower.endsWith('.nupkg')
      ? 'NuGet .NET Package'
      : lower.endsWith('.vsix')
      ? 'VS Code Extension (.vsix)'
      : lower.endsWith('.msix') || lower.endsWith('.appx')
      ? 'Windows MSIX/AppX Package'
      : 'ZIP Archive Container';
    formatLabel = subtype;
    architecture = 'Archive Container';
    endianness = 'Little-Endian';
    recommendedProvider = lower.endsWith('.apk') ? 'Static APK Signature + JADX' : 'Built-in Static Archive Inspector';
    recommendedMcpTool = lower.endsWith('.apk') ? 'inspect_apk_signature / inspect_android_package' : 'open_binary -> inspect_artifact';
    recommendedCli = lower.endsWith('.apk')
      ? `rea inspect-apk-signature "${fileName}" --json`
      : `rea inspect-artifact "${fileName}" --detail summary --json`;
    details.push({ label: 'Container Family', value: subtype });
  } else if (b.length >= 16 && ascii(b, 0, 15) === 'SQLite format 3') {
    formatId = 'sqlite3';
    category = 'database';
    operation = 'inspect_artifact';
    formatLabel = 'SQLite 3 Database File';
    architecture = 'Relational Page Store';
    endianness = 'Big-Endian Header';
    recommendedProvider = 'Built-in SQLite Snapshot Inspector (Node.js 24.x / 26.x)';
    recommendedMcpTool = 'inspect_sqlite_database';
    recommendedCli = `rea inspect-artifact "${fileName}" --json`;
    details.push({ label: 'Node Gate Note', value: 'SQLite inspection requires REA on Node.js 24.x or 26.x (unavailable on 22.x).' });
  } else if (b.length >= 4 && b[0] === 0xe9 && (b[1] >= 1 && b[1] <= 16)) {
    formatId = 'esp32_image';
    category = 'firmware';
    operation = 'inspect_artifact';
    formatLabel = 'ESP32-Family App / Bootloader Image (0xE9)';
    architecture = 'Xtensa / RISC-V (ESP32)';
    endianness = 'Little-Endian';
    recommendedProvider = 'Built-in Static ESP Inspector (no provider required)';
    recommendedMcpTool = 'inspect_artifact';
    recommendedCli = `rea inspect-artifact "${fileName}" --json`;
    details.push({ label: 'Segment Count', value: String(b[1]) }, { label: 'Flash Mode Byte', value: `0x${b[2].toString(16).padStart(2, '0')}` });
  } else if (b.length >= 12 && ascii(b, 0, 4) === 'FOR1' && ascii(b, 8, 4) === 'BEAM') {
    formatId = 'erlang_beam';
    category = 'managed';
    operation = 'inspect_artifact';
    formatLabel = 'Erlang / Elixir BEAM Bytecode';
    architecture = 'BEAM Virtual Machine';
    endianness = 'Big-Endian IFF';
    recommendedProvider = 'Built-in Static BEAM Inspector';
    recommendedMcpTool = 'inspect_erlang_beam';
    recommendedCli = `rea inspect-erlang-beam "${fileName}" --json`;
    details.push({ label: 'Container', value: 'IFF FOR1 / BEAM chunks (AtU8, ExpT, ImpT, Code)' });
  } else if (b.length >= 4 && ascii(b, 0, 4) === 'GDPC') {
    formatId = 'godot_pck';
    category = 'archive';
    operation = 'inspect_artifact';
    formatLabel = 'Godot Engine PCK Resource Pack';
    architecture = 'Godot Asset Archive';
    endianness = 'Little-Endian';
    recommendedProvider = 'Built-in Static Godot PCK Inspector';
    recommendedMcpTool = 'inspect_artifact / extract_artifact';
    recommendedCli = `rea inspect-artifact "${fileName}" --detail summary --json`;
    details.push({ label: 'Format Magic', value: 'GDPC' });
  } else if (b.length >= 7 && ascii(b, 0, 7) === 'UnityFS') {
    formatId = 'unityfs';
    category = 'archive';
    operation = 'inspect_artifact';
    formatLabel = 'UnityFS AssetBundle Archive';
    architecture = 'Unity Asset Container';
    endianness = 'Big-Endian';
    recommendedProvider = 'Built-in Static UnityFS Inspector';
    recommendedMcpTool = 'inspect_artifact / extract_artifact';
    recommendedCli = `rea inspect-artifact "${fileName}" --detail summary --json`;
    details.push({ label: 'Format Magic', value: 'UnityFS' });
  } else if (b.length >= 4 && (ascii(b, 0, 4) === 'NSO0' || ascii(b, 0, 4) === 'NRO0')) {
    formatId = 'switch_exec';
    category = 'firmware';
    operation = 'inspect_artifact';
    formatLabel = `Nintendo Switch ${ascii(b, 0, 4)} Executable`;
    architecture = 'ARM64 (Tegra X1)';
    endianness = 'Little-Endian';
    recommendedProvider = 'Built-in Static Switch Inspector + Ghidra 12.2+';
    recommendedMcpTool = 'inspect_artifact / extract_artifact';
    recommendedCli = `rea inspect-artifact "${fileName}" --json`;
    details.push({ label: 'Executable Type', value: ascii(b, 0, 4) });
  } else if (b.length >= 4 && ascii(b, 0, 3) === 'NES' && b[3] === 0x1a) {
    formatId = 'ines_rom';
    category = 'firmware';
    operation = 'inspect_artifact';
    formatLabel = 'iNES / NES 2.0 ROM Container';
    architecture = '6502 (Ricoh 2A03)';
    endianness = 'Little-Endian';
    recommendedProvider = 'Built-in Static iNES Inspector';
    recommendedMcpTool = 'inspect_artifact';
    recommendedCli = `rea inspect-artifact "${fileName}" --json`;
    details.push({ label: 'PRG ROM Banks', value: String(b[4] ?? 0) }, { label: 'CHR ROM Banks', value: String(b[5] ?? 0) });
  }

  const observations = [
    `Original file size: ${originalFileSizeBytes.toLocaleString()} bytes; inspected header window: ${inspectedBytesCount.toLocaleString()} bytes (target never executed).`,
    `SHA-256 (${sha256Scope === 'full_file' ? 'full file' : 'inspected window only'}): ${sha256}`,
    `Leading magic bytes (${magicHex || 'empty'}) classified as ${formatLabel}.`,
  ];

  const limitations = [
    'In-browser inspection validates header magic, architecture, full-file SHA-256 identity, and routing metadata; full disassembly/decompilation runs locally through REA MCP/CLI providers.',
  ];
  if (isPartialWindowInspected) {
    limitations.push(
      sha256Scope === 'full_file'
        ? `Header classification parsed the leading ${inspectedBytesCount.toLocaleString()} bytes while SHA-256 streamed all ${originalFileSizeBytes.toLocaleString()} original bytes.`
        : `Only a ${inspectedBytesCount.toLocaleString()}-byte slice of the ${originalFileSizeBytes.toLocaleString()}-byte file was supplied; SHA-256 covers the inspected window only.`
    );
  }

  return {
    evidence_id,
    legacy_evidence_id_v1,
    operation,
    fileName,
    byteLength: originalFileSizeBytes,
    originalFileSizeBytes,
    inspectedBytesCount,
    isPartialWindowInspected,
    sha256Scope,
    sha256,
    formatId,
    formatLabel,
    category,
    architecture,
    endianness,
    magicHex,
    hexPreviewLines,
    details,
    recommendedProvider,
    recommendedMcpTool,
    recommendedCli,
    observations,
    limitations,
  };
}

export const BINARY_SPECIMENS: {
  id: string;
  label: string;
  fileName: string;
  hexBytes: string;
}[] = [
  {
    id: 'elf64_x64',
    label: 'Linux ELF64 (x86_64)',
    fileName: 'service-daemon.elf',
    hexBytes: '7f454c4602010100000000000000000003003e000100000040100000000000004000000000000000',
  },
  {
    id: 'pe64_win',
    label: 'Windows PE32+ (AMD64)',
    fileName: 'desktop-helper.exe',
    hexBytes:
      '4d5a90000300000004000000ffff0000b800000000000000400000000000000000000000000000000000000000000000000000000000000000000000400000005045000064860600',
  },
  {
    id: 'macho_arm64',
    label: 'macOS Mach-O (ARM64)',
    fileName: 'NotesApp.macho',
    hexBytes: 'cffaedfe0c000001000000000200000018000000e00a00008500200000000000',
  },
  {
    id: 'wasm_v1',
    label: 'WebAssembly Module (v1)',
    fileName: 'crypto-kernel.wasm',
    hexBytes: '0061736d0100000001070160027f7f017f03020100070701036164640000',
  },
  {
    id: 'gguf_v3',
    label: 'GGUF ML Model (v3)',
    fileName: 'qwen2.5-coder-7b.gguf',
    hexBytes: '474755460300000020010000000000001e00000000000000',
  },
  {
    id: 'esp32_img',
    label: 'ESP32 Firmware (0xE9)',
    fileName: 'sensor-node-esp32.bin',
    hexBytes: 'e904022f30080040ee000000000000000000000000000001',
  },
  {
    id: 'android_dex',
    label: 'Android DEX (v039)',
    fileName: 'classes.dex',
    hexBytes: '6465780a30333900a1b2c3d4e5f60718293a4b5c6d7e8f90',
  },
  {
    id: 'godot_pck',
    label: 'Godot Engine PCK',
    fileName: 'game-assets.pck',
    hexBytes: '474450430200000004000000030000000000000000000000',
  },
];

export function hexStringToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '');
  const len = Math.floor(clean.length / 2);
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function generateRlEnvironmentPlan(input: RlEnvironmentBuilderInput): RlEnvironmentPlan {
  const envName = input.envName.trim().replace(/[^a-zA-Z0-9._-]/g, '-') || 'my-rea-env';
  const target = input.targetUrlOrApp.trim() || (input.mode === 'web_app' ? 'http://127.0.0.1:3000' : 'inkscape');
  const operations =
    input.operations.trim() ||
    (input.mode === 'web_app'
      ? 'listing, creating, renaming, and deleting items'
      : 'opening a sample document, editing the headline text, and exporting the result');
  const browserPath = input.browserPath.trim() || '/usr/bin/chromium';
  const outputDir = input.outputDir.trim() || `/tmp/${envName}`;
  const harPath = input.harOrCapturePath.trim() || './session.har';
  const secretVar = input.secretEnvVarName.trim().replace(/[^A-Z0-9_]/g, '') || 'APP_PASSWORD';

  if (input.mode === 'web_app') {
    const agentPrompt = [
      `Use REA to build an AgentEnv environment from my test web app at ${target}.`,
      `Cover ${operations}.`,
      `You may create and remove test records; leave existing seed data unchanged.`,
      `Authenticate using the password stored in the ${secretVar} environment variable (never echo credentials in the prompt).`,
      `Use the Chromium executable at ${browserPath}.`,
      `Save the exported environment bundle to ${outputDir}, which does not exist yet.`,
      `Record the session, verify read/write coverage (state vs recorded replay), and export the bundle. Report any withheld write operations and their recording hints.`,
    ].join('\n');

    const cliCommand = `rea environment-build "${harPath}" "${outputDir}" --name "${envName}"${input.dryRun ? ' --dry-run' : ''} --json`;

    const mcpSequenceJson = JSON.stringify(
      [
        {
          step: 1,
          tool: 'capture_browser_scenario',
          arguments: {
            url: target,
            browser_executable_path: browserPath,
            allowed_origins: [target],
            record_network_bodies: true,
          },
        },
        {
          step: 2,
          tool: 'export_environment_bundle',
          arguments: {
            name: envName,
            output_dir: outputDir,
            dry_run: input.dryRun,
          },
        },
      ],
      null,
      2
    );

    return {
      agentPrompt,
      cliCommand,
      mcpSequenceJson,
      coverageChecklist: [
        'Inspect `state` to confirm whether reads/writes execute against local state or recorded-response replay.',
        'Check `coverage.reads` and `coverage.writes` for any withheld create/edit/delete operations and recording hints.',
        `Run the exported environment with AgentEnv v0.9.1431 + Docker + Python 3.12.`,
        `Keep ${secretVar} strictly in the MCP server process environment rather than chat transcripts.`,
      ],
    };
  }

  const agentPrompt = [
    `Use REA to build a Linux desktop AgentEnv environment for ${target}.`,
    `Target task: ${operations}.`,
    `Read the desktop-build skill reference first, start a build computer via start_build_computer, prepare the initial seed state, drive the application through the edit workflow, and export + witness the runnable environment to ${outputDir}.`,
  ].join('\n');

  const cliCommand = `rea capture-desktop-application "${target}" --output "${outputDir}" --name "${envName}"${input.dryRun ? ' --dry-run' : ''} --json`;

  const mcpSequenceJson = JSON.stringify(
    [
      {
        step: 1,
        tool: 'start_build_computer',
        arguments: {
          application: target,
        },
      },
      {
        step: 2,
        tool: 'export_environment_bundle',
        arguments: {
          name: envName,
          output_dir: outputDir,
          mode: 'desktop',
          dry_run: input.dryRun,
        },
      },
    ],
    null,
    2
  );

  return {
    agentPrompt,
    cliCommand,
    mcpSequenceJson,
    coverageChecklist: [
      'Confirm the Linux desktop app installs cleanly and launches without interactive license blockers.',
      'Capture the initial seed artifact before applying the target task edit.',
      'Verify the exported witness script passes deterministically inside Docker + AgentEnv v0.9.1431.',
      'Audit `warnings` in the build report to scrub any local paths or personal data.',
    ],
  };
}
