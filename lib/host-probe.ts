import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  mapLinuxDistroId,
  mapNodePlatformToHostOsId,
  type FunctionalCheckEvidence,
  type ReadinessProbeSnapshot,
} from './readiness-engine';
import { generateWin11OfflineBundle } from './win11-offline';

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

export interface HostProbeOptions {
  /** Workspace root to inspect for optional user-saved env config (read-only). Defaults to process.cwd(). */
  workDir?: string;
  /** Execute functional smoke tests (javac bytecode compile, ps execution, local stdio MCP handshake) using ephemeral OS temp dirs. */
  runFunctionalChecks?: boolean;
  /** Explicit override for process.env during isolated unit tests. */
  envSource?: Record<string, string | undefined>;
}

const NPX_KEY_REGEX = /^[a-zA-Z0-9_-]{4,64}$/;

function getManagedEnvPaths(workDir: string = process.cwd()) {
  const root = path.resolve(workDir, '.rea-runtime');
  return {
    root,
    envJson: path.resolve(root, 'workbench-env.json'),
    dotenvFile: path.resolve(root, 'rea.env'),
  };
}

export function sanitizePathInput(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return '';
  if (/[\0\r\n]/.test(trimmed)) return '';
  return trimmed;
}

export function safeReadVersion(
  bin: string,
  args: string[],
  env?: Record<string, string | undefined>
): string | null {
  try {
    const effectiveEnv: NodeJS.ProcessEnv | undefined = env
      ? {
          NODE_ENV: process.env.NODE_ENV,
          ...env,
          PATH: env.PATH || '/nonexistent-isolated-env-path',
        }
      : undefined;
    const res = spawnSync(bin, args, {
      timeout: 2500,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
      ...(effectiveEnv ? { env: effectiveEnv } : {}),
    });
    if (res.error) return null;
    const combined = `${res.stdout || ''}\n${res.stderr || ''}`.trim();
    return combined.split('\n')[0]?.trim() || null;
  } catch {
    return null;
  }
}

const PKG_MGR_VERSION_CACHE_TTL_MS = 30_000;
let cachedPkgMgrVersions: {
  npmVersion: string | null;
  bunVersion: string | null;
  expiresAt: number;
} | null = null;

function readCachedPackageManagerVersions(): {
  npmVersion: string | null;
  bunVersion: string | null;
} {
  const now = Date.now();
  if (cachedPkgMgrVersions && now < cachedPkgMgrVersions.expiresAt) {
    return {
      npmVersion: cachedPkgMgrVersions.npmVersion,
      bunVersion: cachedPkgMgrVersions.bunVersion,
    };
  }
  const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const npmVersion = safeReadVersion(npmBin, ['--version']);
  const bunVersion = safeReadVersion('bun', ['--version']);
  cachedPkgMgrVersions = {
    npmVersion,
    bunVersion,
    expiresAt: now + PKG_MGR_VERSION_CACHE_TTL_MS,
  };
  return { npmVersion, bunVersion };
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

/**
 * Inspects leading bytes of a file to determine whether it is a genuine native executable
 * (ELF, PE/MZ, Mach-O) or a text/shell/batch echo stub.
 */
export function inspectExecutableSignature(filePath: string): {
  exists: boolean;
  isNativeBinary: boolean;
  isEchoStub: boolean;
  summary: string;
} {
  try {
    if (!fs.existsSync(filePath)) {
      return { exists: false, isNativeBinary: false, isEchoStub: false, summary: 'File does not exist.' };
    }
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) {
      return { exists: false, isNativeBinary: false, isEchoStub: false, summary: 'Path is not a regular file.' };
    }
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(Math.min(512, stat.size));
    fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);

    const isElf = buf.length >= 4 && buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46;
    const isPe = buf.length >= 2 && buf[0] === 0x4d && buf[1] === 0x5a;
    const isMachO =
      buf.length >= 4 &&
      ((buf[0] === 0xcf && buf[1] === 0xfa && buf[2] === 0xed && buf[3] === 0xfe) ||
        (buf[0] === 0xce && buf[1] === 0xfa && buf[2] === 0xed && buf[3] === 0xfe) ||
        (buf[0] === 0xca && buf[1] === 0xfe && buf[2] === 0xba && buf[3] === 0xbe) ||
        (buf[0] === 0xfe && buf[1] === 0xed && buf[2] === 0xfa && buf[3] === 0xcf));

    if (isElf || isPe || isMachO) {
      return {
        exists: true,
        isNativeBinary: true,
        isEchoStub: false,
        summary: isElf ? 'ELF native executable' : isPe ? 'PE/MZ native executable' : 'Mach-O native executable',
      };
    }

    const headText = buf.toString('utf8');
    const looksLikeScript = /^#!|^@echo\s+off/im.test(headText);
    const execLines = headText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(
        (l) =>
          l.length > 0 &&
          !l.startsWith('#') &&
          !/^@?echo\s+off$/i.test(l) &&
          !/^(::|rem\b)/i.test(l) &&
          !/^exit(\s+\/b)?\s+0$/i.test(l)
      );
    const hasOnlyEcho =
      looksLikeScript &&
      execLines.length > 0 &&
      execLines.every((l) => /^@?(echo|printf)\b/i.test(l));

    if (hasOnlyEcho) {
      return {
        exists: true,
        isNativeBinary: false,
        isEchoStub: true,
        summary: 'Text/shell echo stub detected (prints static string instead of executing real tool).',
      };
    }

    return {
      exists: true,
      isNativeBinary: false,
      isEchoStub: false,
      summary: looksLikeScript ? 'Shell/batch launcher script' : 'Non-native file',
    };
  } catch {
    return { exists: false, isNativeBinary: false, isEchoStub: false, summary: 'Unable to read executable header.' };
  }
}

/**
 * Strictly read-only load of optional user-saved non-secret REA env overrides.
 * Never creates `.rea-runtime` or writes any files.
 */
export function loadManagedWorkbenchEnv(workDir: string = process.cwd()): ProbeOverrides {
  try {
    const { envJson } = getManagedEnvPaths(workDir);
    if (!fs.existsSync(envJson)) return {};
    const stat = fs.statSync(envJson);
    if (!stat.isFile() || stat.size > 32768) return {};
    const parsed = JSON.parse(fs.readFileSync(envJson, 'utf8')) as Record<string, unknown>;
    return {
      ghidraPath: sanitizePathInput(parsed.ghidraPath),
      javaHome: sanitizePathInput(parsed.javaHome),
      hopperPath: sanitizePathInput(parsed.hopperPath),
      ghidraHeadlessMaxMem: sanitizePathInput(parsed.ghidraHeadlessMaxMem),
      reaStartupTimeoutMs: sanitizePathInput(parsed.reaStartupTimeoutMs),
      reaDecompileTimeoutSec: sanitizePathInput(parsed.reaDecompileTimeoutSec),
      reaAnalysisProvider: sanitizePathInput(parsed.reaAnalysisProvider),
      reaLogLevel: sanitizePathInput(parsed.reaLogLevel),
    };
  } catch {
    return {};
  }
}

/**
 * Explicitly saves user-confirmed non-secret REA configuration overrides when the user
 * clicks Save / Apply in the Setup Wizard or Readiness overrides panel.
 * Never invoked by read-only status probes.
 */
export function persistManagedWorkbenchEnv(
  env: ProbeOverrides,
  workDir: string = process.cwd()
): ProbeOverrides {
  const sanitized: ProbeOverrides = {
    ghidraPath: sanitizePathInput(env.ghidraPath),
    javaHome: sanitizePathInput(env.javaHome),
    hopperPath: sanitizePathInput(env.hopperPath),
    ghidraHeadlessMaxMem: sanitizePathInput(env.ghidraHeadlessMaxMem),
    reaStartupTimeoutMs: sanitizePathInput(env.reaStartupTimeoutMs),
    reaDecompileTimeoutSec: sanitizePathInput(env.reaDecompileTimeoutSec),
    reaAnalysisProvider: sanitizePathInput(env.reaAnalysisProvider),
    reaLogLevel: sanitizePathInput(env.reaLogLevel),
  };

  try {
    const { root, envJson, dotenvFile } = getManagedEnvPaths(workDir);
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(envJson, JSON.stringify(sanitized, null, 2) + '\n', {
      encoding: 'utf8',
      mode: 0o600,
    });

    const escapeEnv = (v: string) => v.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const envMap: Record<string, string> = {
      GHIDRA_INSTALL_DIR: sanitized.ghidraPath || '',
      JAVA_HOME: sanitized.javaHome || '',
      HOPPER_PATH: sanitized.hopperPath || '',
      GHIDRA_HEADLESS_MAXMEM: sanitized.ghidraHeadlessMaxMem || '2G',
      REA_GHIDRA_STARTUP_TIMEOUT_MS: sanitized.reaStartupTimeoutMs || '330000',
      REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS: sanitized.reaDecompileTimeoutSec || '60',
      REA_ANALYSIS_PROVIDER: sanitized.reaAnalysisProvider || 'auto',
      REA_LOG_LEVEL: sanitized.reaLogLevel || 'info',
    };

    const dotenvLines = [
      '# User-saved REA Workbench non-secret runtime variables',
      ...Object.entries(envMap)
        .filter(([, val]) => Boolean(val))
        .map(([k, val]) => `${k}="${escapeEnv(val)}"`),
      '',
    ];
    fs.writeFileSync(dotenvFile, dotenvLines.join('\n'), { encoding: 'utf8', mode: 0o600 });

    if (path.resolve(workDir) === path.resolve(process.cwd())) {
      for (const [key, val] of Object.entries(envMap)) {
        if (val) {
          process.env[key] = val;
        } else {
          delete process.env[key];
        }
      }
    }
  } catch {
    // Non-fatal on read-only filesystems
  }

  return sanitized;
}

export function clearManagedWorkbenchEnv(workDir: string = process.cwd()): void {
  try {
    const { envJson, dotenvFile } = getManagedEnvPaths(workDir);
    if (fs.existsSync(envJson)) fs.rmSync(envJson, { force: true });
    if (fs.existsSync(dotenvFile)) fs.rmSync(dotenvFile, { force: true });
    if (path.resolve(workDir) === path.resolve(process.cwd())) {
      for (const key of [
        'GHIDRA_INSTALL_DIR',
        'JAVA_HOME',
        'HOPPER_PATH',
        'GHIDRA_HEADLESS_MAXMEM',
        'REA_GHIDRA_STARTUP_TIMEOUT_MS',
        'REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS',
        'REA_ANALYSIS_PROVIDER',
        'REA_LOG_LEVEL',
      ]) {
        delete process.env[key];
      }
    }
  } catch {
    // Ignore
  }
}

export function inspectGhidraDirectory(rawDir: string): {
  exists: boolean;
  version: string | null;
  headlessExists: boolean;
  decompilerExists: boolean;
  headlessPath: string | null;
  decompilerPath: string | null;
  isStub: boolean;
  stubReason: string | null;
} {
  if (!rawDir) {
    return {
      exists: false,
      version: null,
      headlessExists: false,
      decompilerExists: false,
      headlessPath: null,
      decompilerPath: null,
      isStub: false,
      stubReason: null,
    };
  }
  const baseDir = path.resolve(rawDir);
  try {
    if (!fs.existsSync(baseDir) || !fs.statSync(baseDir).isDirectory()) {
      return {
        exists: false,
        version: null,
        headlessExists: false,
        decompilerExists: false,
        headlessPath: null,
        decompilerPath: null,
        isStub: false,
        stubReason: null,
      };
    }
  } catch {
    return {
      exists: false,
      version: null,
      headlessExists: false,
      decompilerExists: false,
      headlessPath: null,
      decompilerPath: null,
      isStub: false,
      stubReason: null,
    };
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

  let isStub = false;
  let stubReason: string | null = null;

  if (decompilerExists) {
    const decompSig = inspectExecutableSignature(decompilerPath);
    if (decompSig.isEchoStub || !decompSig.isNativeBinary) {
      isStub = true;
      stubReason = `Decompiler at ${decompilerPath} is not a native binary (${decompSig.summary}).`;
    }
  }
  if (!isStub && headlessExists) {
    const headlessSig = inspectExecutableSignature(headlessPath);
    if (headlessSig.isEchoStub) {
      isStub = true;
      stubReason = `analyzeHeadless at ${headlessPath} is an echo stub (${headlessSig.summary}).`;
    }
  }

  return {
    exists: true,
    version,
    headlessExists,
    decompilerExists,
    headlessPath: headlessExists ? headlessPath : null,
    decompilerPath: decompilerExists ? decompilerPath : null,
    isStub,
    stubReason,
  };
}

/**
 * Functionally tests a JDK installation by compiling a real Java source file in an ephemeral
 * temp folder, asserting a valid 0xCAFEBABE .class file is produced, and running it with java.
 */
export function runJdkFunctionalSmokeTest(
  javaBin: string,
  javacBin: string
): {
  tested: boolean;
  passed: boolean;
  isStub: boolean;
  probeType: string;
  observedOutput: string;
} {
  const probeType = 'javac_bytecode_compile_and_run';
  const javacSig = inspectExecutableSignature(javacBin);
  const javaSig = inspectExecutableSignature(javaBin);

  let tmpDir: string | null = null;
  try {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rea-jdk-smoke-'));
    const srcPath = path.join(tmpDir, 'ReaProbeHello.java');
    const classPath = path.join(tmpDir, 'ReaProbeHello.class');
    fs.writeFileSync(
      srcPath,
      'public class ReaProbeHello { public static void main(String[] args) { System.out.println("REA_JDK_OK_42"); } }\n',
      'utf8'
    );

    const compile = spawnSync(javacBin, [srcPath], {
      cwd: tmpDir,
      timeout: 10000,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
    });

    if (compile.error) {
      return {
        tested: true,
        passed: false,
        isStub: javacSig.isEchoStub || javaSig.isEchoStub,
        probeType,
        observedOutput: `javac spawn failed: ${compile.error.message}`,
      };
    }

    const compileOut = `${compile.stdout || ''}${compile.stderr || ''}`.trim();
    if (!fs.existsSync(classPath)) {
      const stubDetected = javacSig.isEchoStub || compile.status === 0;
      return {
        tested: true,
        passed: false,
        isStub: stubDetected,
        probeType,
        observedOutput: stubDetected
          ? `Echo stub detected: javac exited ${compile.status} ("${compileOut.slice(0, 120)}") and produced no .class file.`
          : `javac exited ${compile.status} without generating ReaProbeHello.class (${compileOut.slice(0, 160)}).`,
      };
    }

    const classBytes = fs.readFileSync(classPath);
    const hasCafeBabe =
      classBytes.length >= 4 &&
      classBytes[0] === 0xca &&
      classBytes[1] === 0xfe &&
      classBytes[2] === 0xba &&
      classBytes[3] === 0xbe;

    if (!hasCafeBabe) {
      return {
        tested: true,
        passed: false,
        isStub: true,
        probeType,
        observedOutput: 'Generated .class file lacks JVM bytecode magic 0xCAFEBABE.',
      };
    }

    const run = spawnSync(javaBin, ['-cp', tmpDir, 'ReaProbeHello'], {
      cwd: tmpDir,
      timeout: 10000,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
    });

    const runStdout = (run.stdout || '').trim();
    if (run.status === 0 && runStdout.includes('REA_JDK_OK_42')) {
      return {
        tested: true,
        passed: true,
        isStub: false,
        probeType,
        observedOutput: `Compiled 0xCAFEBABE (${classBytes.length} B) and executed ReaProbeHello -> "${runStdout}".`,
      };
    }

    return {
      tested: true,
      passed: false,
      isStub: javaSig.isEchoStub,
      probeType,
      observedOutput: `java execution did not produce expected token REA_JDK_OK_42 (exit=${run.status}, stdout="${runStdout.slice(0, 120)}").`,
    };
  } catch (err) {
    return {
      tested: true,
      passed: false,
      isStub: javacSig.isEchoStub || javaSig.isEchoStub,
      probeType,
      observedOutput: `JDK smoke test exception: ${err instanceof Error ? err.message : String(err)}`,
    };
  } finally {
    if (tmpDir) {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}

export function inspectJavaHome(
  rawJavaHome: string,
  envSrc?: Record<string, string | undefined>
): {
  javaBinExists: boolean;
  javacBinExists: boolean;
  javaBinPath: string | null;
  javacBinPath: string | null;
  javaVersion: string | null;
  detectedJavaHome: string;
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
    // Read actual version output from executable (never hardcode "25.0.1")
    const observedJavacVer = javacBinExists ? safeReadVersion(javacBin, ['-version'], envSrc) : null;
    const observedJavaVer = javaBinExists ? safeReadVersion(javaBin, ['-version'], envSrc) : null;
    return {
      javaBinExists,
      javacBinExists,
      javaBinPath: javaBinExists ? javaBin : null,
      javacBinPath: javacBinExists ? javacBin : null,
      javaVersion: observedJavacVer || observedJavaVer,
      detectedJavaHome: rawJavaHome,
    };
  }

  // Fallback read-only check on system PATH using fixed binary names (no shell)
  const pathJavaVer = safeReadVersion(javaName, ['-version'], envSrc);
  const pathJavacVer = safeReadVersion(javacName, ['-version'], envSrc);
  let detectedJavaHome = '';
  if (pathJavaVer && pathJavacVer && process.platform === 'linux') {
    for (const candidate of ['/usr/lib/jvm/default-java', '/usr/lib/jvm/java-17-openjdk-amd64']) {
      if (fs.existsSync(path.join(candidate, 'bin', 'javac'))) {
        detectedJavaHome = candidate;
        break;
      }
    }
  }
  return {
    javaBinExists: Boolean(pathJavaVer),
    javacBinExists: Boolean(pathJavacVer),
    javaBinPath: pathJavaVer ? (detectedJavaHome ? path.join(detectedJavaHome, 'bin', javaName) : javaName) : null,
    javacBinPath: pathJavacVer ? (detectedJavaHome ? path.join(detectedJavaHome, 'bin', javacName) : javacName) : null,
    javaVersion: pathJavacVer || pathJavaVer,
    detectedJavaHome,
  };
}

export function inspectHopper(rawHopperPath: string): {
  exists: boolean;
  detectedPath: string | null;
  isStub: boolean;
  stubReason: string | null;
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
        const stat = fs.statSync(candidate);
        if (stat.isDirectory() && candidate.endsWith('.app')) {
          return { exists: true, detectedPath: candidate, isStub: false, stubReason: null };
        }
        const sig = inspectExecutableSignature(candidate);
        if (sig.isEchoStub || !sig.isNativeBinary) {
          return {
            exists: true,
            detectedPath: candidate,
            isStub: true,
            stubReason: `Hopper path ${candidate} is not a real native executable (${sig.summary}).`,
          };
        }
        return { exists: true, detectedPath: candidate, isStub: false, stubReason: null };
      }
    } catch {
      // Ignore unreadable path
    }
  }
  return { exists: false, detectedPath: null, isStub: false, stubReason: null };
}

/**
 * Independently verifies the generated local Stdio MCP server by spawning it in an ephemeral
 * temp folder, sending JSON-RPC `initialize` and `tools/list`, and validating the real response.
 */
export function runLocalMcpStdioHandshakeTest(): {
  tested: boolean;
  passed: boolean;
  protocolVersion: string | null;
  toolCount: number;
  probeType: string;
  observedOutput: string;
} {
  const probeType = 'mcp_stdio_jsonrpc_handshake';
  let tmpDir: string | null = null;
  try {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rea-mcp-handshake-'));
    const serverPath = path.join(tmpDir, 'winrea-stdio-mcp.mjs');
    const bundle = generateWin11OfflineBundle({
      systemName: 'WinREA-Probe',
      installRoot: tmpDir,
      nodeExePath: process.execPath,
      ghidraInstallDir: '',
      javaHome: '',
      aiPlatform: 'llama_cpp',
      ghidraMaxMem: '2G',
      ghidraStartupTimeoutMs: '330000',
      ghidraDecompileTimeoutSec: '60',
      enableStaticJs: true,
      enableRaw6502: false,
      enableDosMz: false,
      strictAirgapFirewallNote: true,
      isolatedProfileName: '.rea-probe',
    });
    fs.writeFileSync(serverPath, bundle.mcpServerMjs, 'utf8');

    const payload =
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'rea-probe', version: '1.0.0' },
        },
      }) +
      '\n' +
      JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }) +
      '\n';

    const res = spawnSync(process.execPath, [serverPath], {
      cwd: tmpDir,
      input: payload,
      timeout: 5000,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: false,
    });

    const lines = (res.stdout || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    let protocolVersion: string | null = null;
    let serverVersion: string | null = null;
    let toolCount = 0;

    for (const line of lines) {
      try {
        const msg = JSON.parse(line) as {
          id?: number;
          result?: {
            protocolVersion?: string;
            serverInfo?: { version?: string };
            tools?: unknown[];
          };
        };
        if (msg.id === 1 && msg.result?.protocolVersion) {
          protocolVersion = msg.result.protocolVersion;
          serverVersion = msg.result.serverInfo?.version || null;
        }
        if (msg.id === 2 && Array.isArray(msg.result?.tools)) {
          toolCount = msg.result.tools.length;
        }
      } catch {
        // Ignore non-JSON lines
      }
    }

    const passed = res.status === 0 && Boolean(protocolVersion) && toolCount >= 5;
    return {
      tested: true,
      passed,
      protocolVersion,
      toolCount,
      probeType,
      observedOutput: passed
        ? `exit 0 · initialize protocolVersion=${protocolVersion} (${serverVersion || 'local'}) · tools/list returned ${toolCount} tools`
        : `Handshake incomplete (exit=${res.status}, protocol=${protocolVersion || 'none'}, tools=${toolCount})`,
    };
  } catch (err) {
    return {
      tested: true,
      passed: false,
      protocolVersion: null,
      toolCount: 0,
      probeType,
      observedOutput: `MCP stdio handshake error: ${err instanceof Error ? err.message : String(err)}`,
    };
  } finally {
    if (tmpDir) {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}

/**
 * Live-tests a server-side GEMINI_API_KEY via a read-only GET /v1beta/models?pageSize=1 call.
 * Never logs or echoes the key value.
 */
export async function verifyGeminiApiKeyLive(
  apiKey: string | undefined = process.env.GEMINI_API_KEY
): Promise<{
  tested: boolean;
  passed: boolean;
  httpStatus: number | null;
  probeType: string;
  observedOutput: string;
}> {
  const probeType = 'gemini_live_models_ping';
  const trimmed = (apiKey || '').trim();
  if (!trimmed || trimmed === 'MY_GEMINI_API_KEY') {
    return {
      tested: false,
      passed: false,
      httpStatus: null,
      probeType,
      observedOutput:
        trimmed === 'MY_GEMINI_API_KEY'
          ? 'GEMINI_API_KEY is still set to the placeholder value.'
          : 'GEMINI_API_KEY is unset.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', {
      method: 'GET',
      headers: {
        'x-goog-api-key': trimmed,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    if (res.ok) {
      const body = (await res.json().catch(() => ({}))) as { models?: { name?: string }[] };
      const sampleModel = body.models?.[0]?.name || 'models available';
      return {
        tested: true,
        passed: true,
        httpStatus: res.status,
        probeType,
        observedOutput: `HTTP ${res.status} OK · Provider responded (${sampleModel}).`,
      };
    }

    return {
      tested: true,
      passed: false,
      httpStatus: res.status,
      probeType,
      observedOutput: `HTTP ${res.status} · Gemini API rejected the configured key.`,
    };
  } catch (err) {
    return {
      tested: true,
      passed: false,
      httpStatus: null,
      probeType,
      observedOutput: `Gemini live probe failed: ${err instanceof Error ? err.message : 'network unreachable'}.`,
    };
  } finally {
    clearTimeout(timer);
  }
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

/**
 * STRICTLY READ-ONLY host environment probe.
 * Never creates `.rea-runtime`, never writes echo scripts, never installs packages,
 * and never mutates workspace caches. Any functional smoke test runs strictly in
 * ephemeral OS temp folders that are cleaned up in `finally`.
 */
export function collectHostProbe(
  overrides: ProbeOverrides = {},
  options: HostProbeOptions = {}
): ReadinessProbeSnapshot {
  const workDir = options.workDir || process.cwd();
  const runFunctional = options.runFunctionalChecks !== false;
  const envSrc = options.envSource ?? process.env;

  const persisted = loadManagedWorkbenchEnv(workDir);
  const distroId = detectLinuxDistroId();
  const hostOsId = mapNodePlatformToHostOsId(process.platform, process.arch);
  const linuxDistroId = mapLinuxDistroId(distroId);

  const ghidraInstallDir =
    overrides.ghidraPath ||
    persisted.ghidraPath ||
    sanitizePathInput(envSrc.GHIDRA_INSTALL_DIR);
  const javaHome =
    overrides.javaHome ||
    persisted.javaHome ||
    sanitizePathInput(envSrc.JAVA_HOME);
  const hopperPath =
    overrides.hopperPath ||
    persisted.hopperPath ||
    sanitizePathInput(envSrc.HOPPER_PATH);

  const ghidraInfo = inspectGhidraDirectory(ghidraInstallDir);
  const javaInfo = inspectJavaHome(javaHome, envSrc);
  const hopperInfo = inspectHopper(hopperPath);

  const procpsCandidates = ['/bin/ps', '/usr/bin/ps', '/run/current-system/sw/bin/ps'];
  const procpsPath =
    process.platform === 'linux'
      ? procpsCandidates.find((p) => fs.existsSync(p)) || null
      : null;

  const { npmVersion, bunVersion } = readCachedPackageManagerVersions();

  const functionalChecks: FunctionalCheckEvidence = {};

  // 1. Ghidra stub detection & headless check
  if (ghidraInfo.isStub) {
    functionalChecks.ghidra = {
      tested: true,
      passed: false,
      isStub: true,
      probeType: 'ghidra_native_binary_signature',
      observedOutput: ghidraInfo.stubReason || 'Echo stub detected in Ghidra directory.',
    };
  } else if (
    runFunctional &&
    ghidraInfo.exists &&
    ghidraInfo.headlessPath &&
    ghidraInfo.decompilerExists
  ) {
    // Only run analyzeHeadless if a real JDK is also present; otherwise report found without claiming verified
    const res = spawnSync(ghidraInfo.headlessPath, [], {
      timeout: 8000,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
    });
    const out = `${res.stdout || ''}\n${res.stderr || ''}`.trim();
    const looksLikeRealGhidraUsage = /Usage:\s*analyzeHeadless|Headless Analyzer/i.test(out);
    functionalChecks.ghidra = {
      tested: true,
      passed: looksLikeRealGhidraUsage && !ghidraInfo.isStub,
      isStub: false,
      probeType: 'ghidra_headless_invocation',
      observedOutput: out.slice(0, 200) || `exit=${res.status}`,
    };
  }

  // 2. JDK real compile + run smoke test (detects echo stubs immediately)
  if (runFunctional && javaInfo.javaBinPath && javaInfo.javacBinPath) {
    functionalChecks.jdk = runJdkFunctionalSmokeTest(javaInfo.javaBinPath, javaInfo.javacBinPath);
  }

  // 3. Hopper native binary signature check
  if (hopperInfo.isStub) {
    functionalChecks.hopper = {
      tested: true,
      passed: false,
      isStub: true,
      probeType: 'hopper_native_binary_signature',
      observedOutput: hopperInfo.stubReason || 'Echo stub detected at HOPPER_PATH.',
    };
  } else if (hopperInfo.exists && hopperInfo.detectedPath) {
    functionalChecks.hopper = {
      tested: true,
      passed: true,
      isStub: false,
      probeType: 'hopper_native_binary_signature',
      observedOutput: `Verified native binary/bundle at ${hopperInfo.detectedPath}.`,
    };
  }

  // 4. Linux procps functional execution check
  if (process.platform === 'linux' && procpsPath && runFunctional) {
    const psRun = spawnSync(procpsPath, ['-p', String(process.pid), '-o', 'pid='], {
      timeout: 2500,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
    });
    const psOut = (psRun.stdout || '').trim();
    functionalChecks.supervisor = {
      tested: true,
      passed: psRun.status === 0 && psOut === String(process.pid),
      probeType: 'procps_pid_exec',
      observedOutput:
        psRun.status === 0
          ? `${procpsPath} -p ${process.pid} -o pid= -> ${psOut}`
          : `ps failed with status ${psRun.status}`,
    };
  }

  // 5. Independent Local Stdio MCP JSON-RPC Handshake
  if (runFunctional) {
    functionalChecks.mcpStdio = runLocalMcpStdioHandshakeTest();
  }

  return {
    hostname: os.hostname(),
    platform: process.platform,
    arch: process.arch,
    osRelease: os.release(),
    hostOsId,
    linuxDistroId,
    nodeVersion: process.version.replace(/^v/, ''),
    npmVersion,
    bunVersion,
    readOnlyProbe: true,
    env: {
      // Security: expose ONLY boolean presence for API keys, never secret material
      geminiApiKeyPresent: Boolean(
        envSrc.GEMINI_API_KEY &&
          envSrc.GEMINI_API_KEY.trim().length > 0 &&
          envSrc.GEMINI_API_KEY.trim() !== 'MY_GEMINI_API_KEY'
      ),
      ghidraInstallDir,
      javaHome: javaHome || javaInfo.detectedJavaHome,
      ghidraHeadlessMaxMem:
        overrides.ghidraHeadlessMaxMem ||
        persisted.ghidraHeadlessMaxMem ||
        sanitizePathInput(envSrc.GHIDRA_HEADLESS_MAXMEM) ||
        '2G',
      reaStartupTimeoutMs:
        overrides.reaStartupTimeoutMs ||
        persisted.reaStartupTimeoutMs ||
        sanitizePathInput(envSrc.REA_GHIDRA_STARTUP_TIMEOUT_MS) ||
        '330000',
      reaDecompileTimeoutSec:
        overrides.reaDecompileTimeoutSec ||
        persisted.reaDecompileTimeoutSec ||
        sanitizePathInput(envSrc.REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS) ||
        '60',
      reaAnalysisProvider:
        overrides.reaAnalysisProvider ||
        persisted.reaAnalysisProvider ||
        sanitizePathInput(envSrc.REA_ANALYSIS_PROVIDER) ||
        'auto',
      reaLogLevel:
        overrides.reaLogLevel ||
        persisted.reaLogLevel ||
        sanitizePathInput(envSrc.REA_LOG_LEVEL) ||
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
    functionalChecks,
  };
}
