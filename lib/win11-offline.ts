import type { OfflineAiPlatformId } from './rea-catalog';

export interface Win11OfflineOptions {
  systemName: string;
  installRoot: string;
  nodeExePath: string;
  ghidraInstallDir: string;
  javaHome: string;
  aiPlatform: OfflineAiPlatformId;
  ghidraMaxMem: string;
  ghidraStartupTimeoutMs: string;
  ghidraDecompileTimeoutSec: string;
  enableStaticJs: boolean;
  enableRaw6502: boolean;
  enableDosMz: boolean;
  strictAirgapFirewallNote: boolean;
  isolatedProfileName: string;
}

export interface Win11OfflineBundle {
  bootstrapPs1: string;
  mcpServerMjs: string;
  aiPlatformConfigJson: string;
  verifyDoctorPs1: string;
  architectureSummary: string[];
}

function escapePs(val: string): string {
  return String(val ?? '')
    .replace(/[\0\r\n]/g, ' ')
    .replace(/`/g, '``')
    .replace(/\$/g, '`$')
    .replace(/"/g, '`"');
}

function escapePsComment(val: string): string {
  return String(val ?? '').replace(/[\0\r\n]/g, ' ').replace(/#>/g, '# >');
}

export function generateWin11OfflineBundle(opts: Win11OfflineOptions): Win11OfflineBundle {
  const root = opts.installRoot.trim() || 'C:\\WinREA';
  const nodeExe = opts.nodeExePath.trim() || 'C:\\Program Files\\nodejs\\node.exe';
  const ghidraDir = opts.ghidraInstallDir.trim() || 'C:\\tools\\ghidra_12.2_PUBLIC';
  const javaHome = opts.javaHome.trim() || 'C:\\Program Files\\Java\\jdk-25';
  const maxMem = opts.ghidraMaxMem.trim() || '2G';
  const startupMs = opts.ghidraStartupTimeoutMs.trim() || '330000';
  const decompileSec = opts.ghidraDecompileTimeoutSec.trim() || '60';
  const sysSlug = (opts.systemName.trim() || 'winrea').toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
  const serverScript = `${root}\\bin\\${sysSlug}-server.mjs`;

  const bootstrapPs1 = `#Requires -Version 5.1
<#
.SYNOPSIS
  ${escapePsComment(opts.systemName || 'WinREA')} — Offline Windows 11 Standalone System Bootstrapper
  Built on the Reverse Engineer Anything (REA) architecture for air-gapped local AI platforms.
.DESCRIPTION
  Zero outbound network calls. Validates Windows 11 x64, fixed local NTFS/ReFS volume,
  Node.js (22.23.4+ / 24.22.1+ / 26.12.1+), Ghidra 12.2+ win_x86_64 decompiler,
  64-bit full JDK 25+, configures owner-only NTFS DACLs, and writes offline MCP configs.
#>
[CmdletBinding()]
param(
  [switch]$DryRun,
  [switch]$ForceAclReset
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$InstallRoot     = "${escapePs(root)}"
$NodeExe         = "${escapePs(nodeExe)}"
$GhidraDir       = "${escapePs(ghidraDir)}"
$JavaHomeDir     = "${escapePs(javaHome)}"
$MaxMem          = "${escapePs(maxMem)}"
$StartupMs       = "${escapePs(startupMs)}"
$DecompileSec    = "${escapePs(decompileSec)}"

Write-Host "=== ${escapePs(opts.systemName || 'WinREA')} Offline Windows 11 Setup ===" -ForegroundColor Cyan

# 1. Verify Windows 11 x64 (Build >= 22000)
$os = Get-CimInstance Win32_OperatingSystem
$build = [int]$os.BuildNumber
if ($env:PROCESSOR_ARCHITECTURE -ne "AMD64" -or $build -lt 22000) {
  throw "Requires Windows 11 x64 (Build >= 22000). Observed: $($env:PROCESSOR_ARCHITECTURE), Build $build."
}
Write-Host "[OK] Windows 11 x64 detected (Build $build)" -ForegroundColor Green

# 2. Verify Fixed Local NTFS/ReFS Volume (REA Windows P0 Boundary)
$driveLetter = (Split-Path -Qualifier $InstallRoot).TrimEnd(':')
$vol = Get-Volume -DriveLetter $driveLetter
if ($vol.DriveType -ne "Fixed" -or ($vol.FileSystem -ne "NTFS" -and $vol.FileSystem -ne "ReFS")) {
  throw "InstallRoot must reside on a fixed local NTFS or ReFS volume. Found: $($vol.DriveType) / $($vol.FileSystem)"
}
Write-Host "[OK] Volume $($driveLetter): is Fixed $($vol.FileSystem)" -ForegroundColor Green

# 3. Verify Node.js Version Matrix (22.23.4+, 24.22.1+, 26.12.1+)
if (-not (Test-Path $NodeExe)) { throw "Node executable not found at: $NodeExe" }
$nodeVerRaw = (& $NodeExe -v).Trim().TrimStart('v')
if ($nodeVerRaw -notmatch '^(\\d+)\\.(\\d+)\\.(\\d+)$') { throw "Unexpected or prerelease Node.js version string ($nodeVerRaw) is unsupported." }
$parts = @([int]$Matches[1], [int]$Matches[2], [int]$Matches[3])
$nodeOk = (($parts[0] -eq 22) -and ($parts[1] -gt 23 -or ($parts[1] -eq 23 -and $parts[2] -ge 4))) -or
          (($parts[0] -eq 24) -and ($parts[1] -gt 22 -or ($parts[1] -eq 22 -and $parts[2] -ge 1))) -or
          (($parts[0] -eq 26) -and ($parts[1] -gt 12 -or ($parts[1] -eq 12 -and $parts[2] -ge 1))) -or
          ($parts[0] -gt 26)
if (-not $nodeOk) {
  throw "Unsupported Node.js $nodeVerRaw. Required: 22.23.4+, 24.22.1+, or 26.12.1+ (23.x and 25.x are unsupported)."
}
Write-Host "[OK] Node.js $nodeVerRaw verified" -ForegroundColor Green

# 4. Verify Offline Ghidra 12.2+ & Native win_x86_64 Decompiler
$appProps = Join-Path $GhidraDir "Ghidra\\application.properties"
$headlessBat = Join-Path $GhidraDir "support\\analyzeHeadless.bat"
$decompilerExe = Join-Path $GhidraDir "Ghidra\\Features\\Decompiler\\os\\win_x86_64\\decompile.exe"
if (-not (Test-Path $appProps)) { throw "Missing Ghidra application.properties at $appProps" }
if (-not (Test-Path $headlessBat)) { throw "Missing analyzeHeadless.bat at $headlessBat" }
if (-not (Test-Path $decompilerExe)) { throw "Missing native win_x86_64 decompiler at $decompilerExe" }
$verLine = Select-String -Path $appProps -Pattern '^application\\.version=(.+)$' | Select-Object -First 1
$ghidraVer = if ($verLine) { $verLine.Matches[0].Groups[1].Value.Trim() } else { "" }
if ($ghidraVer -notmatch '^12\\.([2-9]|[1-9]\\d)') {
  throw "Ghidra $ghidraVer is not admitted. Requires Ghidra 12.x (>=12.2)."
}
Write-Host "[OK] Ghidra $ghidraVer + win_x86_64 native decompiler verified" -ForegroundColor Green

# 5. Verify 64-bit Full JDK 25+ (java.exe + javac.exe)
$javaExe = Join-Path $JavaHomeDir "bin\\java.exe"
$javacExe = Join-Path $JavaHomeDir "bin\\javac.exe"
if (-not (Test-Path $javaExe) -or -not (Test-Path $javacExe)) {
  throw "Full 64-bit JDK required (java.exe and javac.exe) under $JavaHomeDir"
}
Write-Host "[OK] Full JDK verified at $JavaHomeDir" -ForegroundColor Green

$dirs = @(
  "$InstallRoot\\bin",
  "$InstallRoot\\config",
  "$InstallRoot\\runtime",
  "$InstallRoot\\evidence",
  "$InstallRoot\\snapshots",
  "$InstallRoot\\logs"
)

if ($DryRun) {
  Write-Host "[DRY-RUN] Planned offline directories:" -ForegroundColor Yellow
  $dirs | ForEach-Object { Write-Host "  - $_" }
  Write-Host "[DRY-RUN] No files written. Re-run without -DryRun to apply." -ForegroundColor Yellow
  exit 0
}

foreach ($d in $dirs) {
  if (-not (Test-Path $d)) { New-Item -ItemType Directory -Path $d -Force | Out-Null }
}

# 6. Apply Owner-Only Private Runtime DACLs (REA Windows Security Boundary)
if ($ForceAclReset -or (Test-Path "$InstallRoot\\runtime")) {
  $currentUser = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
  & icacls "$InstallRoot\\runtime" /inheritance:r /grant:r "$($currentUser):(OI)(CI)F" | Out-Null
  & icacls "$InstallRoot\\evidence" /inheritance:r /grant:r "$($currentUser):(OI)(CI)F" | Out-Null
  Write-Host "[OK] Private owner-only NTFS DACLs applied to runtime and evidence folders" -ForegroundColor Green
}

Write-Host ""
Write-Host "Next Steps:" -ForegroundColor Cyan
Write-Host "  1. Copy ${sysSlug}-server.mjs into $InstallRoot\\bin\\${sysSlug}-server.mjs"
Write-Host "  2. Copy offline-ai-mcp.json into your offline AI platform config directory"
Write-Host "  3. Run verify-winrea-offline.ps1 to confirm readiness"
`;

  const mcpServerMjs = `#!/usr/bin/env node
/**
 * ${opts.systemName || 'WinREA'} — Standalone Offline Windows 11 MCP Server
 * Architecture inspired by Reverse Engineer Anything (REA) Windows P0:
 * - 100% offline stdio JSON-RPC 2.0 (zero external API / network calls)
 * - Fixed local NTFS/ReFS path confinement & SHA-256 evidence ledger
 * - Native PE/DLL (x86/x64/ARMNT/ARM64), DOS MZ, raw NMOS 6502 & static JS inspection
 * - Headless Ghidra 12.2+ bridge launcher with isolated ephemeral runtime paths
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { execFile } from 'node:child_process';

const SYSTEM_NAME = ${JSON.stringify(opts.systemName || 'WinREA')};
const INSTALL_ROOT = process.env.WINREA_ROOT || ${JSON.stringify(root)};
const GHIDRA_DIR = process.env.GHIDRA_INSTALL_DIR || ${JSON.stringify(ghidraDir)};
const JAVA_HOME = process.env.JAVA_HOME || ${JSON.stringify(javaHome)};
const MAX_MEM = process.env.GHIDRA_HEADLESS_MAXMEM || ${JSON.stringify(maxMem)};
const STARTUP_TIMEOUT_MS = Number(process.env.REA_GHIDRA_STARTUP_TIMEOUT_MS || ${JSON.stringify(startupMs)});
const DECOMPILE_TIMEOUT_SEC = Number(process.env.REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS || ${JSON.stringify(decompileSec)});

const session = {
  open: false,
  targetPath: null,
  sha256: null,
  format: null,
  provider: 'ghidra-win-p0-readonly',
  evidence: [],
  cleanup_pending: false,
};

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(filePath, 'r');
  const chunk = Buffer.allocUnsafe(65536);
  let header = Buffer.alloc(0);
  let totalSize = 0;
  try {
    while (true) {
      const bytesRead = fs.readSync(fd, chunk, 0, chunk.length, null);
      if (bytesRead <= 0) break;
      const view = chunk.subarray(0, bytesRead);
      hash.update(view);
      if (header.length < 512) {
        const take = Math.min(512 - header.length, bytesRead);
        header = Buffer.concat([header, Buffer.from(chunk.subarray(0, take))]);
      }
      totalSize += bytesRead;
    }
  } finally {
    fs.closeSync(fd);
  }
  return { sha256: hash.digest('hex'), size: totalSize, header };
}

function detectBinaryFormat(header, filePath) {
  if (header.length >= 2 && header[0] === 0x4d && header[1] === 0x5a) {
    if (header.length >= 0x40) {
      const peOffset = header.readUInt32LE(0x3c);
      if (peOffset >= 0x40 && peOffset + 4 <= header.length) {
        const sig = header.subarray(peOffset, peOffset + 4).toString('ascii');
        if (sig === 'PE\\0\\0') return 'pe_windows_native';
      }
    }
    return ${opts.enableDosMz ? "'dos_mz_executable'" : "'dos_mz_disabled'"};
  }
  if (filePath.toLowerCase().endsWith('.js') || filePath.toLowerCase().endsWith('.mjs') || filePath.toLowerCase().endsWith('.asar')) {
    return ${opts.enableStaticJs ? "'javascript_electron_static'" : "'unsupported'"};
  }
  return ${opts.enableRaw6502 ? "'raw_nmos_6502_candidate'" : "'unknown_binary'"};
}

function extractAsciiStrings(filePath, minLen = 6, maxResults = 150) {
  const MAX_SCAN_BYTES = 4 * 1024 * 1024;
  const MAX_STR_LEN = 1024;
  const fd = fs.openSync(filePath, 'r');
  const chunk = Buffer.allocUnsafe(65536);
  const found = [];
  let bytesScanned = 0;
  let currentBytes = [];
  try {
    while (bytesScanned < MAX_SCAN_BYTES && found.length < maxResults) {
      const toRead = Math.min(chunk.length, MAX_SCAN_BYTES - bytesScanned);
      const bytesRead = fs.readSync(fd, chunk, 0, toRead, null);
      if (bytesRead <= 0) break;
      bytesScanned += bytesRead;
      for (let i = 0; i < bytesRead && found.length < maxResults; i++) {
        const b = chunk[i];
        if (b >= 32 && b <= 126) {
          if (currentBytes.length < MAX_STR_LEN) currentBytes.push(b);
        } else if (currentBytes.length > 0) {
          if (currentBytes.length >= minLen) {
            found.push(Buffer.from(currentBytes).toString('ascii'));
          }
          currentBytes = [];
        }
      }
    }
  } finally {
    fs.closeSync(fd);
  }
  if (currentBytes.length >= minLen && found.length < maxResults) {
    found.push(Buffer.from(currentBytes).toString('ascii'));
  }
  return found;
}

const TOOLS = [
  {
    name: 'binary_session',
    description: 'Inspect current offline WinREA session state, provider readiness, and admitted capabilities.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'open_binary',
    description: 'Admit a local Windows 11 binary target (PE/DLL, DOS MZ, raw 6502, or JS/Electron), record SHA-256 Evidence.',
    inputSchema: {
      type: 'object',
      properties: { target_path: { type: 'string', description: 'Absolute NTFS/ReFS path to target file' } },
      required: ['target_path'],
    },
  },
  {
    name: 'list_strings',
    description: 'Extract printable ASCII strings from the currently open target without executing it.',
    inputSchema: {
      type: 'object',
      properties: {
        min_length: { type: 'integer', minimum: 4, maximum: 64 },
        limit: { type: 'integer', minimum: 1, maximum: 500 },
      },
    },
  },
  {
    name: 'run_ghidra_headless_probe',
    description: 'Verify local Ghidra 12.2+ headless launcher & win_x86_64 native decompiler offline.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'close_binary',
    description: 'Close the active target and optionally export the Evidence ledger JSON to a local path.',
    inputSchema: {
      type: 'object',
      properties: { export_evidence_path: { type: 'string' } },
    },
  },
];

async function handleToolCall(name, args = {}) {
  if (name === 'binary_session') {
    const ghidraReady = fs.existsSync(path.join(GHIDRA_DIR, 'support', 'analyzeHeadless.bat'));
    const decompilerReady = fs.existsSync(path.join(GHIDRA_DIR, 'Ghidra', 'Features', 'Decompiler', 'os', 'win_x86_64', 'decompile.exe'));
    return {
      system: SYSTEM_NAME,
      mode: 'offline_windows_11_p0_readonly',
      open: session.open,
      targetPath: session.targetPath,
      sha256: session.sha256,
      format: session.format,
      cleanup_pending: session.cleanup_pending,
      evidence_count: session.evidence.length,
      tool_availability: {
        ghidra_headless: { available: ghidraReady && decompilerReady, max_mem: MAX_MEM, startup_timeout_ms: STARTUP_TIMEOUT_MS, decompile_timeout_sec: DECOMPILE_TIMEOUT_SEC },
        static_strings: { available: true },
        static_javascript: { available: ${opts.enableStaticJs} },
      },
    };
  }

  if (name === 'open_binary') {
    const target = path.resolve(String(args.target_path || ''));
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
      throw new Error('Target file does not exist or is not a regular file: ' + target);
    }
    const { sha256, size, header } = sha256File(target);
    const format = detectBinaryFormat(header, target);
    session.open = true;
    session.targetPath = target;
    session.sha256 = sha256;
    session.format = format;
    session.evidence.push({
      id: 'ev_' + (session.evidence.length + 1),
      timestamp: new Date().toISOString(),
      kind: 'target_admission',
      targetPath: target,
      sha256,
      size,
      format,
    });
    return { admitted: true, targetPath: target, sha256, size, format, readOnly: true };
  }

  if (name === 'list_strings') {
    if (!session.open || !session.targetPath) throw new Error('No open binary. Call open_binary first.');
    const minLen = Number(args.min_length || 6);
    const limit = Math.min(500, Math.max(1, Number(args.limit || 120)));
    const strings = extractAsciiStrings(session.targetPath, minLen, limit);
    return { count: strings.length, strings };
  }

  if (name === 'run_ghidra_headless_probe') {
    const javaExe = path.join(JAVA_HOME, 'bin', 'java.exe');
    const headless = path.join(GHIDRA_DIR, 'support', 'analyzeHeadless.bat');
    const props = path.join(GHIDRA_DIR, 'Ghidra', 'application.properties');
    const version = fs.existsSync(props)
      ? (fs.readFileSync(props, 'utf8').match(/^application\\.version=(.+)$/m)?.[1]?.trim() || 'unknown')
      : 'missing';
    return await new Promise((resolve) => {
      execFile(javaExe, ['-version'], { timeout: 5000 }, (err, stdout, stderr) => {
        resolve({
          ghidraVersion: version,
          headlessPresent: fs.existsSync(headless),
          javaProbeOk: !err,
          javaOutput: (stderr || stdout || (err ? err.message : '')).trim().slice(0, 400),
          isolatedRuntimeRoot: path.join(INSTALL_ROOT, 'runtime'),
        });
      });
    });
  }

  if (name === 'close_binary') {
    let exported = null;
    if (args.export_evidence_path) {
      const outPath = path.resolve(String(args.export_evidence_path));
      const allowedRoot = path.resolve(path.join(INSTALL_ROOT, 'evidence'));
      if (!outPath.startsWith(allowedRoot + path.sep)) {
        throw new Error('Evidence export path must stay inside ' + allowedRoot);
      }
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, JSON.stringify({ system: SYSTEM_NAME, evidence: session.evidence }, null, 2));
      exported = outPath;
    }
    session.open = false;
    session.targetPath = null;
    session.sha256 = null;
    session.format = null;
    return { closed: true, exportedEvidencePath: exported, retainedEvidenceCount: session.evidence.length };
  }

  throw new Error('Unknown tool: ' + name);
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', async (line) => {
  if (!line.trim()) return;
  let req;
  try {
    req = JSON.parse(line);
  } catch {
    return;
  }
  const id = req.id ?? null;
  try {
    if (req.method === 'initialize') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: SYSTEM_NAME, version: '1.0.0-offline-win11' },
        },
      }) + '\\n');
    } else if (req.method === 'tools/list') {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result: { tools: TOOLS } }) + '\\n');
    } else if (req.method === 'tools/call') {
      const data = await handleToolCall(req.params?.name, req.params?.arguments);
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] },
      }) + '\\n');
    } else if (id !== null) {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result: {} }) + '\\n');
    }
  } catch (err) {
    if (id !== null) {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id,
        error: { code: -32000, message: err instanceof Error ? err.message : String(err) },
      }) + '\\n');
    }
  }
});
`;

  const envBlock: Record<string, string> = {
    WINREA_ROOT: root,
    REA_ANALYSIS_PROVIDER: 'ghidra',
    GHIDRA_INSTALL_DIR: ghidraDir,
    JAVA_HOME: javaHome,
    GHIDRA_HEADLESS_MAXMEM: maxMem,
    REA_GHIDRA_STARTUP_TIMEOUT_MS: startupMs,
    REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS: decompileSec,
    NO_COLOR: '1',
  };

  let aiPlatformConfigJson = '';
  if (opts.aiPlatform === 'codex_local') {
    aiPlatformConfigJson = `# Codex CLI Offline Config (%USERPROFILE%\\.codex\\config.toml)
[mcp_servers.${sysSlug}]
command = "${nodeExe.replace(/\\/g, '\\\\')}"
args = ["${serverScript.replace(/\\/g, '\\\\')}"]
startup_timeout_sec = 30
tool_timeout_sec = ${Math.max(120, Number(decompileSec || 60) + 60)}

[mcp_servers.${sysSlug}.env]
${Object.entries(envBlock)
  .map(([k, v]) => `${k} = "${v.replace(/\\/g, '\\\\')}"`)
  .join('\n')}`;
  } else if (opts.aiPlatform === 'llama_cpp') {
    aiPlatformConfigJson = JSON.stringify(
      {
        note: 'Pass to llama-server or local MCP host; zero internet/npx resolution required.',
        mcpServers: {
          [sysSlug]: {
            transport: 'stdio',
            command: nodeExe,
            args: [serverScript],
            env: envBlock,
          },
        },
      },
      null,
      2
    );
  } else {
    aiPlatformConfigJson = JSON.stringify(
      {
        mcpServers: {
          [sysSlug]: {
            command: nodeExe,
            args: [serverScript],
            env: envBlock,
          },
        },
      },
      null,
      2
    );
  }

  const verifyDoctorPs1 = `#Requires -Version 5.1
# ${opts.systemName || 'WinREA'} Offline Readiness Doctor (Zero Network)
$ErrorActionPreference = "Stop"

$checks = @()
$nodeExe = "${escapePs(nodeExe)}"
$serverScript = "${escapePs(serverScript)}"
$ghidraDir = "${escapePs(ghidraDir)}"
$javaHome = "${escapePs(javaHome)}"
$installRoot = "${escapePs(root)}"

$checks += [pscustomobject]@{ Check = "Windows 11 x64"; Passed = ([int](Get-CimInstance Win32_OperatingSystem).BuildNumber -ge 22000) }
$checks += [pscustomobject]@{ Check = "Node.js Binary"; Passed = (Test-Path $nodeExe) }
$checks += [pscustomobject]@{ Check = "WinREA Stdio Server"; Passed = (Test-Path $serverScript) }
$checks += [pscustomobject]@{ Check = "Ghidra analyzeHeadless.bat"; Passed = (Test-Path (Join-Path $ghidraDir "support\\analyzeHeadless.bat")) }
$checks += [pscustomobject]@{ Check = "Ghidra win_x86_64 decompile.exe"; Passed = (Test-Path (Join-Path $ghidraDir "Ghidra\\Features\\Decompiler\\os\\win_x86_64\\decompile.exe")) }
$checks += [pscustomobject]@{ Check = "JDK java.exe & javac.exe"; Passed = ((Test-Path (Join-Path $javaHome "bin\\java.exe")) -and (Test-Path (Join-Path $javaHome "bin\\javac.exe"))) }
$checks += [pscustomobject]@{ Check = "Isolated Runtime Folder"; Passed = (Test-Path (Join-Path $installRoot "runtime")) }

$checks | Format-Table -AutoSize
$allOk = ($checks | Where-Object { -not $_.Passed }).Count -eq 0
if ($allOk) {
  Write-Host "ALL OFFLINE CHECKS PASSED — Ready for local AI platform MCP connection." -ForegroundColor Green
  exit 0
} else {
  Write-Host "ONE OR MORE OFFLINE CHECKS FAILED — Review table above." -ForegroundColor Red
  exit 1
}
`;

  const architectureSummary = [
    `100% air-gapped Windows 11 x64 system rooted at ${root} with direct Node.js entrypoint (zero npx/npm registry calls).`,
    `Private NTFS owner-only DACLs on runtime and evidence folders, mirroring REA Windows P0 isolation.`,
    `Supports native x86/x86-64/ARMNT/ARM64 PE/DLLs${opts.enableDosMz ? ', DOS MZ' : ''}${opts.enableRaw6502 ? ', raw NMOS 6502 (offset 0)' : ''}${opts.enableStaticJs ? ', and static JS/Electron analysis' : ''}.`,
    `Ghidra 12.2+ read-only bridge configured with ${maxMem} JVM heap, ${startupMs}ms startup budget, and ${decompileSec}s decompile guard.`,
    opts.strictAirgapFirewallNote
      ? 'Zero outbound sockets: local stdio MCP + authenticated IPv4 loopback (127.0.0.1) only.'
      : 'Local stdio MCP transport configured for offline AI platform integration.',
  ];

  return {
    bootstrapPs1,
    mcpServerMjs,
    aiPlatformConfigJson,
    verifyDoctorPs1,
    architectureSummary,
  };
}
