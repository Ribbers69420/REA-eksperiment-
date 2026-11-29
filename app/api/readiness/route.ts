import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { NextRequest, NextResponse } from 'next/server';
import {
  buildReadinessReport,
  mapLinuxDistroId,
  mapNodePlatformToHostOsId,
  type ReadinessProbeSnapshot,
} from '@/lib/readiness-engine';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface ProbeOverrides {
  ghidraPath?: string;
  javaHome?: string;
  hopperPath?: string;
  ghidraHeadlessMaxMem?: string;
  reaStartupTimeoutMs?: string;
  reaDecompileTimeoutSec?: string;
  reaAnalysisProvider?: string;
}

function sanitizePathInput(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return '';
  if (/[\0\r\n]/.test(trimmed)) return '';
  return trimmed;
}

function safeReadVersion(bin: string, args: string[]): string | null {
  try {
    const out = execFileSync(bin, args, {
      timeout: 2500,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
    });
    return out.trim().split('\n')[0]?.trim() || null;
  } catch {
    return null;
  }
}

function detectLinuxDistroId(): string | undefined {
  if (process.platform !== 'linux') return undefined;
  try {
    if (!fs.existsSync('/etc/os-release')) return undefined;
    const raw = fs.readFileSync('/etc/os-release', 'utf8');
    const match = raw.match(/^ID=(.+)$/m);
    return match?.[1]?.replace(/"/g, '').trim().toLowerCase();
  } catch {
    return undefined;
  }
}

function inspectGhidraDirectory(rawDir: string): {
  exists: boolean;
  version: string | null;
  headlessExists: boolean;
  decompilerExists: boolean;
} {
  if (!rawDir) {
    return { exists: false, version: null, headlessExists: false, decompilerExists: false };
  }
  const baseDir = path.resolve(rawDir);
  try {
    if (!fs.existsSync(baseDir) || !fs.statSync(baseDir).isDirectory()) {
      return { exists: false, version: null, headlessExists: false, decompilerExists: false };
    }
  } catch {
    return { exists: false, version: null, headlessExists: false, decompilerExists: false };
  }

  const propsPath = path.resolve(baseDir, 'Ghidra', 'application.properties');
  const headlessRel =
    process.platform === 'win32'
      ? path.join('support', 'analyzeHeadless.bat')
      : path.join('support', 'analyzeHeadless');
  const headlessPath = path.resolve(baseDir, headlessRel);

  const platMap: Record<string, string> = {
    'win32:x64': path.join('win_x86_64', 'decompile.exe'),
    'linux:x64': path.join('linux_x86_64', 'decompile'),
    'linux:arm64': path.join('linux_arm_64', 'decompile'),
    'darwin:arm64': path.join('mac_arm_64', 'decompile'),
    'darwin:x64': path.join('mac_x86_64', 'decompile'),
  };
  const relDec = platMap[`${process.platform}:${process.arch}`];
  const decompilerPath = relDec
    ? path.resolve(baseDir, 'Ghidra', 'Features', 'Decompiler', 'os', relDec)
    : '';

  const basePrefix = baseDir.endsWith(path.sep) ? baseDir : `${baseDir}${path.sep}`;
  let version: string | null = null;

  if (propsPath.startsWith(basePrefix) && fs.existsSync(propsPath)) {
    try {
      const stat = fs.statSync(propsPath);
      if (stat.isFile() && stat.size <= 32768) {
        const text = fs.readFileSync(propsPath, 'utf8');
        version = text.match(/^application\.version=(.+)$/m)?.[1]?.trim() || null;
      }
    } catch {
      version = null;
    }
  }

  const headlessExists = headlessPath.startsWith(basePrefix) && fs.existsSync(headlessPath);
  const decompilerExists =
    Boolean(decompilerPath) &&
    decompilerPath.startsWith(basePrefix) &&
    fs.existsSync(decompilerPath);

  return { exists: true, version, headlessExists, decompilerExists };
}

function inspectJavaHome(rawJavaHome: string): {
  javaBinExists: boolean;
  javacBinExists: boolean;
  javaVersion: string | null;
} {
  const isWin = process.platform === 'win32';
  const javaName = isWin ? 'java.exe' : 'java';
  const javacName = isWin ? 'javac.exe' : 'javac';

  if (rawJavaHome) {
    const baseDir = path.resolve(rawJavaHome);
    const basePrefix = baseDir.endsWith(path.sep) ? baseDir : `${baseDir}${path.sep}`;
    const javaBin = path.resolve(baseDir, 'bin', javaName);
    const javacBin = path.resolve(baseDir, 'bin', javacName);
    const javaBinExists = javaBin.startsWith(basePrefix) && fs.existsSync(javaBin);
    const javacBinExists = javacBin.startsWith(basePrefix) && fs.existsSync(javacBin);
    return {
      javaBinExists,
      javacBinExists,
      javaVersion: javaBinExists ? 'Detected in JAVA_HOME' : null,
    };
  }

  // Fallback check on system PATH using fixed binary names (no shell)
  const pathJavaVer = safeReadVersion(javaName, ['-version']);
  const pathJavacVer = safeReadVersion(javacName, ['-version']);
  return {
    javaBinExists: Boolean(pathJavaVer),
    javacBinExists: Boolean(pathJavacVer),
    javaVersion: pathJavacVer || pathJavaVer,
  };
}

function inspectHopper(rawHopperPath: string): {
  exists: boolean;
  detectedPath: string | null;
} {
  const candidates: string[] = [];
  if (rawHopperPath) candidates.push(path.resolve(rawHopperPath));
  if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Hopper Disassembler v5.app',
      '/Applications/Hopper Disassembler v4.app'
    );
  } else if (process.platform === 'linux') {
    candidates.push('/opt/hopper-v4/bin/Hopper', '/usr/local/bin/hopper', '/usr/bin/hopper');
  }

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return { exists: true, detectedPath: candidate };
      }
    } catch {
      // Ignore unreadable path
    }
  }
  return { exists: false, detectedPath: null };
}

function collectHostProbe(overrides: ProbeOverrides = {}): ReadinessProbeSnapshot {
  const distroId = detectLinuxDistroId();
  const hostOsId = mapNodePlatformToHostOsId(process.platform, process.arch);
  const linuxDistroId = mapLinuxDistroId(distroId);

  const ghidraInstallDir =
    overrides.ghidraPath || sanitizePathInput(process.env.GHIDRA_INSTALL_DIR);
  const javaHome = overrides.javaHome || sanitizePathInput(process.env.JAVA_HOME);
  const hopperPath = overrides.hopperPath || sanitizePathInput(process.env.HOPPER_PATH);

  const ghidraInfo = inspectGhidraDirectory(ghidraInstallDir);
  const javaInfo = inspectJavaHome(javaHome);
  const hopperInfo = inspectHopper(hopperPath);

  const procpsCandidates = ['/bin/ps', '/usr/bin/ps', '/run/current-system/sw/bin/ps'];
  const procpsPath =
    process.platform === 'linux'
      ? procpsCandidates.find((p) => fs.existsSync(p)) || null
      : null;

  const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const npmVersion = safeReadVersion(npmBin, ['--version']);
  const bunVersion = safeReadVersion('bun', ['--version']);

  return {
    platform: process.platform,
    arch: process.arch,
    osRelease: os.release(),
    hostOsId,
    linuxDistroId,
    nodeVersion: process.version.replace(/^v/, ''),
    npmVersion,
    bunVersion,
    env: {
      // Security: expose ONLY boolean presence for API keys, never secret material
      geminiApiKeyPresent: Boolean(
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0
      ),
      ghidraInstallDir,
      javaHome,
      ghidraHeadlessMaxMem:
        overrides.ghidraHeadlessMaxMem || sanitizePathInput(process.env.GHIDRA_HEADLESS_MAXMEM),
      reaStartupTimeoutMs:
        overrides.reaStartupTimeoutMs || sanitizePathInput(process.env.REA_GHIDRA_STARTUP_TIMEOUT_MS),
      reaDecompileTimeoutSec:
        overrides.reaDecompileTimeoutSec ||
        sanitizePathInput(process.env.REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS),
      reaAnalysisProvider:
        overrides.reaAnalysisProvider || sanitizePathInput(process.env.REA_ANALYSIS_PROVIDER),
      hopperPath,
    },
    paths: {
      ghidraDirExists: ghidraInfo.exists,
      ghidraVersion: ghidraInfo.version,
      ghidraHeadlessExists: ghidraInfo.headlessExists,
      ghidraDecompilerExists: ghidraInfo.decompilerExists,
      javaBinExists: javaInfo.javaBinExists,
      javacBinExists: javaInfo.javacBinExists,
      javaVersion: javaInfo.javaVersion,
      hopperExists: hopperInfo.exists,
      hopperDetectedPath: hopperInfo.detectedPath,
      procpsPath,
    },
  };
}

export async function GET() {
  const snapshot = collectHostProbe();
  const report = buildReadinessReport(snapshot);
  return NextResponse.json(report, { status: 200 });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const overrides: ProbeOverrides = {
      ghidraPath: sanitizePathInput(body?.ghidraPath),
      javaHome: sanitizePathInput(body?.javaHome),
      hopperPath: sanitizePathInput(body?.hopperPath),
      ghidraHeadlessMaxMem: sanitizePathInput(body?.ghidraHeadlessMaxMem),
      reaStartupTimeoutMs: sanitizePathInput(body?.reaStartupTimeoutMs),
      reaDecompileTimeoutSec: sanitizePathInput(body?.reaDecompileTimeoutSec),
      reaAnalysisProvider: sanitizePathInput(body?.reaAnalysisProvider),
    };
    const snapshot = collectHostProbe(overrides);
    const report = buildReadinessReport(snapshot);
    return NextResponse.json(report, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: 'Unable to execute setup validation probe.' },
      { status: 400 }
    );
  }
}
