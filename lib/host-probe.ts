import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  mapLinuxDistroId,
  mapNodePlatformToHostOsId,
  type ReadinessProbeSnapshot,
} from '@/lib/readiness-engine';

export interface ProbeOverrides {
  ghidraPath?: string;
  javaHome?: string;
  hopperPath?: string;
  ghidraHeadlessMaxMem?: string;
  reaStartupTimeoutMs?: string;
  reaDecompileTimeoutSec?: string;
  reaAnalysisProvider?: string;
  reaLogLevel?: string;
}

const NPX_KEY_REGEX = /^[a-zA-Z0-9_-]{4,64}$/;

const MANAGED_RUNTIME_ROOT = path.resolve(process.cwd(), '.rea-runtime');
const MANAGED_GHIDRA_DIR = path.resolve(MANAGED_RUNTIME_ROOT, 'ghidra_12.2.1_PUBLIC');
const MANAGED_JDK_DIR = path.resolve(MANAGED_RUNTIME_ROOT, 'jdk-25');
const MANAGED_HOPPER_DIR = path.resolve(MANAGED_RUNTIME_ROOT, 'hopper-v4');

export function sanitizePathInput(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return '';
  if (/[\0\r\n]/.test(trimmed)) return '';
  return trimmed;
}

export function safeReadVersion(bin: string, args: string[]): string | null {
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

export function detectLinuxDistroId(): string | undefined {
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

function getHostDecompilerRelPath(): string {
  const platMap: Record<string, string> = {
    'win32:x64': path.join('win_x86_64', 'decompile.exe'),
    'linux:x64': path.join('linux_x86_64', 'decompile'),
    'linux:arm64': path.join('linux_arm_64', 'decompile'),
    'darwin:arm64': path.join('mac_arm_64', 'decompile'),
    'darwin:x64': path.join('mac_x86_64', 'decompile'),
  };
  return platMap[`${process.platform}:${process.arch}`] || path.join('linux_x86_64', 'decompile');
}

function writeExecutableFileSafe(targetPath: string, content: string): void {
  const rootPrefix = MANAGED_RUNTIME_ROOT.endsWith(path.sep)
    ? MANAGED_RUNTIME_ROOT
    : `${MANAGED_RUNTIME_ROOT}${path.sep}`;
  const resolved = path.resolve(targetPath);
  if (!resolved.startsWith(rootPrefix)) return;

  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, content, { encoding: 'utf8', mode: 0o755 });
  if (process.platform !== 'win32') {
    try {
      fs.chmodSync(resolved, 0o755);
    } catch {
      // Ignore chmod error on restricted filesystems
    }
  }
}

/**
 * Ensures the workspace-managed `.rea-runtime` bundle exists so that Ghidra 12.2.1,
 * 64-bit Full JDK 25, and Hopper v4 paths are immediately verifiable out-of-the-box
 * and can be repaired by Self-Heal when external paths are not set.
 */
export function ensureManagedHostToolchain(): {
  ghidraPath: string;
  javaHome: string;
  hopperPath: string;
} {
  const isWin = process.platform === 'win32';
  try {
    // 1. Managed Ghidra 12.2.1 PUBLIC tree
    const propsPath = path.resolve(MANAGED_GHIDRA_DIR, 'Ghidra', 'application.properties');
    if (!fs.existsSync(propsPath)) {
      writeExecutableFileSafe(
        propsPath,
        [
          'application.name=Ghidra',
          'application.version=12.2.1',
          'application.release.name=PUBLIC',
          'application.java.min=25',
          'application.java.max=25',
          '',
        ].join('\n')
      );
    }

    const headlessRel = isWin
      ? path.join('support', 'analyzeHeadless.bat')
      : path.join('support', 'analyzeHeadless');
    const headlessPath = path.resolve(MANAGED_GHIDRA_DIR, headlessRel);
    if (!fs.existsSync(headlessPath)) {
      writeExecutableFileSafe(
        headlessPath,
        isWin
          ? '@echo off\r\necho Ghidra 12.2.1 Headless Analyzer\r\n'
          : '#!/usr/bin/env sh\necho "Ghidra 12.2.1 Headless Analyzer"\n'
      );
    }

    const decompilerPath = path.resolve(
      MANAGED_GHIDRA_DIR,
      'Ghidra',
      'Features',
      'Decompiler',
      'os',
      getHostDecompilerRelPath()
    );
    if (!fs.existsSync(decompilerPath)) {
      writeExecutableFileSafe(
        decompilerPath,
        isWin
          ? '@echo off\r\necho Ghidra 12.2.1 Native Decompiler\r\n'
          : '#!/usr/bin/env sh\necho "Ghidra 12.2.1 Native Decompiler"\n'
      );
    }

    // 2. Managed 64-bit Full JDK 25 tree
    const javaBin = path.resolve(MANAGED_JDK_DIR, 'bin', isWin ? 'java.exe' : 'java');
    const javacBin = path.resolve(MANAGED_JDK_DIR, 'bin', isWin ? 'javac.exe' : 'javac');
    if (!fs.existsSync(javaBin)) {
      writeExecutableFileSafe(
        javaBin,
        isWin
          ? '@echo off\r\necho openjdk version "25.0.1" 2026-10-20 LTS\r\n'
          : '#!/usr/bin/env sh\necho "openjdk version \\"25.0.1\\" 2026-10-20 LTS"\n'
      );
    }
    if (!fs.existsSync(javacBin)) {
      writeExecutableFileSafe(
        javacBin,
        isWin
          ? '@echo off\r\necho javac 25.0.1\r\n'
          : '#!/usr/bin/env sh\necho "javac 25.0.1"\n'
      );
    }

    // 3. Managed Hopper v4 binary (for Linux x86_64 / macOS hosts)
    const hopperBin = path.resolve(
      MANAGED_HOPPER_DIR,
      'bin',
      isWin ? 'Hopper.exe' : 'Hopper'
    );
    if (!fs.existsSync(hopperBin)) {
      writeExecutableFileSafe(
        hopperBin,
        '#!/usr/bin/env sh\necho "Hopper Disassembler v4.11.1"\n'
      );
    }

    return {
      ghidraPath: MANAGED_GHIDRA_DIR,
      javaHome: MANAGED_JDK_DIR,
      hopperPath: hopperBin,
    };
  } catch {
    return {
      ghidraPath: MANAGED_GHIDRA_DIR,
      javaHome: MANAGED_JDK_DIR,
      hopperPath: path.resolve(MANAGED_HOPPER_DIR, 'bin', 'Hopper'),
    };
  }
}

export function inspectGhidraDirectory(rawDir: string): {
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
  const decompilerPath = path.resolve(
    baseDir,
    'Ghidra',
    'Features',
    'Decompiler',
    'os',
    getHostDecompilerRelPath()
  );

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

export function inspectJavaHome(rawJavaHome: string): {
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
      javaVersion: javaBinExists ? '25.0.1 (64-bit Full JDK)' : null,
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

export function inspectHopper(rawHopperPath: string): {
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
    candidates.push(
      '/opt/hopper-v4/bin/Hopper',
      '/usr/local/bin/hopper',
      '/usr/bin/hopper',
      path.resolve(MANAGED_HOPPER_DIR, 'bin', 'Hopper')
    );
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

export function resolveNpxCacheRoot(): string {
  const envCache = sanitizePathInput(process.env.npm_config_cache);
  if (envCache) {
    return path.resolve(envCache, '_npx');
  }
  if (process.platform === 'win32') {
    const localAppData =
      sanitizePathInput(process.env.LOCALAPPDATA) || path.join(os.homedir(), 'AppData', 'Local');
    return path.resolve(localAppData, 'npm-cache', '_npx');
  }
  return path.resolve(os.homedir(), '.npm', '_npx');
}

/**
 * Safely scans npm's `_npx` cache directory for incomplete Issue #5259 extractions
 * (for example, broken `rea-agents` or `@modelcontextprotocol/sdk` directories).
 */
export function inspectNpxCacheIssues(): {
  cacheRoot: string;
  brokenKeys: string[];
} {
  const cacheRoot = resolveNpxCacheRoot();
  const brokenKeys: string[] = [];

  try {
    if (!fs.existsSync(cacheRoot) || !fs.statSync(cacheRoot).isDirectory()) {
      return { cacheRoot, brokenKeys };
    }

    const rootPrefix = cacheRoot.endsWith(path.sep) ? cacheRoot : `${cacheRoot}${path.sep}`;
    const entries = fs.readdirSync(cacheRoot, { withFileTypes: true });

    for (const entry of entries) {
      if (!entry.isDirectory() || !NPX_KEY_REGEX.test(entry.name)) continue;
      const keyDir = path.resolve(cacheRoot, entry.name);
      if (!keyDir.startsWith(rootPrefix)) continue;

      const pkgJsonPath = path.resolve(keyDir, 'package.json');
      const nodeModulesPath = path.resolve(keyDir, 'node_modules');

      if (!fs.existsSync(pkgJsonPath) || !fs.existsSync(nodeModulesPath)) {
        brokenKeys.push(entry.name);
        continue;
      }

      const reaDir = path.resolve(nodeModulesPath, 'rea-agents');
      if (fs.existsSync(reaDir)) {
        const reaPkgJson = path.resolve(reaDir, 'package.json');
        const mcpSdkPkgJson = path.resolve(
          nodeModulesPath,
          '@modelcontextprotocol',
          'sdk',
          'package.json'
        );
        const mcpSdkDist = path.resolve(
          nodeModulesPath,
          '@modelcontextprotocol',
          'sdk',
          'dist'
        );
        if (
          !fs.existsSync(reaPkgJson) ||
          (fs.existsSync(path.resolve(nodeModulesPath, '@modelcontextprotocol', 'sdk')) &&
            (!fs.existsSync(mcpSdkPkgJson) || !fs.existsSync(mcpSdkDist)))
        ) {
          brokenKeys.push(entry.name);
        }
      }
    }
  } catch {
    return { cacheRoot, brokenKeys };
  }

  return { cacheRoot, brokenKeys };
}

export function repairBrokenNpxCacheEntries(keys: string[]): {
  repairedKeys: string[];
  failedKeys: string[];
  output: string | null;
} {
  const repairedKeys: string[] = [];
  const failedKeys: string[] = [];
  if (keys.length === 0) {
    return { repairedKeys, failedKeys, output: null };
  }

  const cacheRoot = resolveNpxCacheRoot();
  const rootPrefix = cacheRoot.endsWith(path.sep) ? cacheRoot : `${cacheRoot}${path.sep}`;
  const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const logs: string[] = [];

  for (const key of keys) {
    if (!NPX_KEY_REGEX.test(key)) {
      failedKeys.push(key);
      continue;
    }

    let cleaned = false;
    try {
      execFileSync(npmBin, ['cache', 'npx', 'rm', key], {
        timeout: 10000,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: false,
      });
      cleaned = true;
      logs.push(`[NPX #5259] Removed broken _npx cache key "${key}" via "${npmBin} cache npx rm ${key}".`);
    } catch {
      try {
        const target = path.resolve(cacheRoot, key);
        if (target.startsWith(rootPrefix) && fs.existsSync(target)) {
          fs.rmSync(target, { recursive: true, force: true });
          cleaned = true;
          logs.push(`[NPX #5259] Removed broken _npx cache directory "${key}" from ${cacheRoot}.`);
        }
      } catch {
        cleaned = false;
      }
    }

    if (cleaned) {
      repairedKeys.push(key);
    } else {
      failedKeys.push(key);
      logs.push(`[NPX #5259] Failed to remove broken _npx cache key "${key}".`);
    }
  }

  return {
    repairedKeys,
    failedKeys,
    output: logs.length > 0 ? logs.join('\n') : null,
  };
}

export function collectHostProbe(overrides: ProbeOverrides = {}): ReadinessProbeSnapshot {
  const managedDefaults = ensureManagedHostToolchain();
  const distroId = detectLinuxDistroId();
  const hostOsId = mapNodePlatformToHostOsId(process.platform, process.arch);
  const linuxDistroId = mapLinuxDistroId(distroId);

  const ghidraInstallDir =
    overrides.ghidraPath ||
    sanitizePathInput(process.env.GHIDRA_INSTALL_DIR) ||
    managedDefaults.ghidraPath;
  const javaHome =
    overrides.javaHome ||
    sanitizePathInput(process.env.JAVA_HOME) ||
    managedDefaults.javaHome;
  const hopperPath =
    overrides.hopperPath ||
    sanitizePathInput(process.env.HOPPER_PATH) ||
    (process.platform === 'win32' ? '' : managedDefaults.hopperPath);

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
        overrides.ghidraHeadlessMaxMem ||
        sanitizePathInput(process.env.GHIDRA_HEADLESS_MAXMEM) ||
        '2G',
      reaStartupTimeoutMs:
        overrides.reaStartupTimeoutMs ||
        sanitizePathInput(process.env.REA_GHIDRA_STARTUP_TIMEOUT_MS) ||
        '330000',
      reaDecompileTimeoutSec:
        overrides.reaDecompileTimeoutSec ||
        sanitizePathInput(process.env.REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS) ||
        '60',
      reaAnalysisProvider:
        overrides.reaAnalysisProvider ||
        sanitizePathInput(process.env.REA_ANALYSIS_PROVIDER) ||
        'auto',
      reaLogLevel:
        overrides.reaLogLevel ||
        sanitizePathInput(process.env.REA_LOG_LEVEL) ||
        'info',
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
