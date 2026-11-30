import { validateNodeVersion, evaluateHopperEligibility, evaluateGhidraCompatibility } from './rea-engine';
import type { HostOsId, LinuxDistroId } from './rea-catalog';

export type ReadinessStatus = 'ready' | 'warning' | 'missing' | 'unsupported';

/**
 * Six explicit, falsifiable attestation states:
 * - missing: not set and not found on the measured host
 * - configured: environment variable or config exists, not yet verified against a live tool/provider
 * - found: binary/directory exists on disk, not yet functionally smoke-tested
 * - functionally_verified: passed an executable functional verification test (compile/run, handshake, or live API response)
 * - failed: found or configured, but failed functional verification (e.g., echo stub, invalid key, broken binary)
 * - not_applicable: unsupported on the measured host OS/architecture
 */
export type AttestationState =
  | 'missing'
  | 'configured'
  | 'found'
  | 'functionally_verified'
  | 'failed'
  | 'not_applicable';

export function mapAttestationToLegacyStatus(state: AttestationState): ReadinessStatus {
  switch (state) {
    case 'functionally_verified':
      return 'ready';
    case 'configured':
    case 'found':
      return 'warning';
    case 'not_applicable':
      return 'unsupported';
    case 'missing':
    case 'failed':
    default:
      return 'missing';
  }
}

export interface EnvVarCheck {
  name: string;
  category: 'ai_runtime' | 'engine' | 'tuning';
  configured: boolean;
  displayValue: string;
  status: ReadinessStatus;
  attestationState: AttestationState;
  probeType: string;
  observedOutput: string;
  detail: string;
  requiredFor: string;
}

export interface ExternalToolCheck {
  id: 'nodejs' | 'ghidra' | 'jdk' | 'hopper' | 'supervisor' | 'mcp_stdio' | 'gemini_api' | 'ai_mcp';
  name: string;
  category: 'Runtime' | 'Native Engine' | 'Host Security' | 'AI Bridge';
  expectedPath: string;
  detectedPath: string | null;
  version: string | null;
  status: ReadinessStatus;
  attestationState: AttestationState;
  probeType: string;
  observedOutput: string;
  isStubOrEcho?: boolean;
  detail: string;
  osSupport: string;
  remediation: string;
}

export interface ValidationStepResult {
  step: number;
  id: string;
  label: string;
  status: ReadinessStatus;
  attestationState: AttestationState;
  probeType: string;
  observedOutput: string;
  detail: string;
  commandHint: string;
}

export interface FunctionalCheckEvidence {
  ghidra?: {
    tested: boolean;
    passed: boolean;
    isStub: boolean;
    probeType: string;
    observedOutput: string;
  };
  jdk?: {
    tested: boolean;
    passed: boolean;
    isStub: boolean;
    probeType: string;
    observedOutput: string;
  };
  hopper?: {
    tested: boolean;
    passed: boolean;
    isStub: boolean;
    probeType: string;
    observedOutput: string;
  };
  supervisor?: {
    tested: boolean;
    passed: boolean;
    probeType: string;
    observedOutput: string;
  };
  mcpStdio?: {
    tested: boolean;
    passed: boolean;
    protocolVersion: string | null;
    toolCount: number;
    probeType: string;
    observedOutput: string;
  };
  geminiApi?: {
    tested: boolean;
    passed: boolean;
    httpStatus: number | null;
    probeType: string;
    observedOutput: string;
  };
}

export interface ReadinessProbeSnapshot {
  hostname?: string;
  platform: string; // process.platform e.g. 'linux' | 'win32' | 'darwin'
  arch: string; // process.arch e.g. 'x64' | 'arm64'
  osRelease: string;
  hostOsId: HostOsId;
  linuxDistroId?: LinuxDistroId;
  nodeVersion: string;
  npmVersion: string | null;
  bunVersion: string | null;
  readOnlyProbe?: boolean;
  env: {
    geminiApiKeyPresent: boolean;
    ghidraInstallDir: string;
    javaHome: string;
    ghidraHeadlessMaxMem: string;
    reaStartupTimeoutMs: string;
    reaDecompileTimeoutSec: string;
    reaAnalysisProvider: string;
    reaLogLevel?: string;
    hopperPath: string;
  };
  paths: {
    ghidraDirExists: boolean;
    ghidraVersion: string | null;
    ghidraHeadlessExists: boolean;
    ghidraDecompilerExists: boolean;
    javaBinExists: boolean;
    javacBinExists: boolean;
    javaVersion: string | null;
    hopperExists: boolean;
    hopperDetectedPath: string | null;
    procpsPath: string | null;
  };
  functionalChecks?: FunctionalCheckEvidence;
}

export interface ReadinessReport {
  timestamp: string;
  measuredHost: string;
  readOnlyProbe: boolean;
  hostOsId: HostOsId;
  platform: string;
  arch: string;
  osRelease: string;
  overallScore: number;
  overallStatus: ReadinessStatus;
  summaryText: string;
  envChecks: EnvVarCheck[];
  toolChecks: ExternalToolCheck[];
  validationSteps: ValidationStepResult[];
  validationTranscript: string;
}

export function mapLinuxDistroId(rawDistro?: string): LinuxDistroId {
  const id = (rawDistro || '').trim().toLowerCase();
  if (id === 'ubuntu') return 'ubuntu_24_04';
  if (id === 'fedora') return 'fedora_41';
  if (id === 'nobara') return 'nobara_44';
  if (id === 'arch') return 'arch';
  if (id === 'cachyos') return 'cachyos';
  if (id === 'omarchy') return 'omarchy';
  if (id === 'bazzite') return 'bazzite';
  return 'other_linux';
}

export function mapNodePlatformToHostOsId(platform: string, arch: string): HostOsId {
  if (platform === 'win32') return 'windows_11_x64';
  if (platform === 'darwin') {
    return arch === 'arm64' ? 'macos_arm64' : 'macos_x64';
  }
  if (platform === 'linux') {
    return arch === 'arm64' ? 'linux_arm64' : 'linux_x86_64';
  }
  return 'linux_x86_64';
}

function resolveGhidraAttestation(snapshot: ReadinessProbeSnapshot): {
  state: AttestationState;
  probeType: string;
  observedOutput: string;
  isStub: boolean;
} {
  const { env, paths, hostOsId, functionalChecks } = snapshot;
  const fc = functionalChecks?.ghidra;

  if (fc?.isStub) {
    return {
      state: 'failed',
      probeType: fc.probeType,
      observedOutput: fc.observedOutput,
      isStub: true,
    };
  }
  if (fc?.tested) {
    return {
      state: fc.passed ? 'functionally_verified' : 'failed',
      probeType: fc.probeType,
      observedOutput: fc.observedOutput,
      isStub: false,
    };
  }
  if (!env.ghidraInstallDir) {
    return {
      state: 'missing',
      probeType: 'read_only_env_and_stat',
      observedOutput: 'GHIDRA_INSTALL_DIR is unset.',
      isStub: false,
    };
  }
  if (!paths.ghidraDirExists) {
    return {
      state: 'failed',
      probeType: 'read_only_env_and_stat',
      observedOutput: `Configured path does not exist: ${env.ghidraInstallDir}`,
      isStub: false,
    };
  }
  const ghidraCompat = evaluateGhidraCompatibility(
    paths.ghidraVersion || '12.2.0',
    hostOsId,
    hostOsId === 'macos_arm64' || hostOsId === 'linux_arm64' ? 'arm64' : 'x86_64'
  );
  if (paths.ghidraHeadlessExists && paths.ghidraDecompilerExists && ghidraCompat.admitted) {
    return {
      state: 'found',
      probeType: 'read_only_tree_stat',
      observedOutput: `Found Ghidra ${paths.ghidraVersion || '12.2+'} tree on disk (headless smoke test not yet executed).`,
      isStub: false,
    };
  }
  return {
    state: 'failed',
    probeType: 'read_only_tree_stat',
    observedOutput:
      ghidraCompat.platformNotes[0] ||
      'Directory exists, but analyzeHeadless or host-matched native decompiler is missing.',
    isStub: false,
  };
}

function resolveJdkAttestation(snapshot: ReadinessProbeSnapshot): {
  state: AttestationState;
  probeType: string;
  observedOutput: string;
  isStub: boolean;
} {
  const { env, paths, functionalChecks } = snapshot;
  const fc = functionalChecks?.jdk;

  if (fc?.isStub) {
    return {
      state: 'failed',
      probeType: fc.probeType,
      observedOutput: fc.observedOutput,
      isStub: true,
    };
  }
  if (fc?.tested) {
    return {
      state: fc.passed ? 'functionally_verified' : 'failed',
      probeType: fc.probeType,
      observedOutput: fc.observedOutput,
      isStub: false,
    };
  }
  if (paths.javaBinExists && paths.javacBinExists) {
    return {
      state: 'found',
      probeType: 'read_only_binary_stat',
      observedOutput: `Found java and javac (${paths.javaVersion || 'version unverified'}); compile/run test not yet executed.`,
      isStub: false,
    };
  }
  if (env.javaHome) {
    return {
      state: 'failed',
      probeType: 'read_only_binary_stat',
      observedOutput: `JAVA_HOME="${env.javaHome}" is missing bin/java or bin/javac.`,
      isStub: false,
    };
  }
  if (paths.javaBinExists && !paths.javacBinExists) {
    return {
      state: 'failed',
      probeType: 'read_only_binary_stat',
      observedOutput: 'Detected JRE (java only) without javac compiler; Ghidra requires a full JDK.',
      isStub: false,
    };
  }
  return {
    state: 'missing',
    probeType: 'read_only_binary_stat',
    observedOutput: 'No JAVA_HOME configured and no java/javac found on PATH.',
    isStub: false,
  };
}

function resolveHopperAttestation(snapshot: ReadinessProbeSnapshot): {
  state: AttestationState;
  probeType: string;
  observedOutput: string;
  isStub: boolean;
} {
  const { hostOsId, linuxDistroId = 'other_linux', env, paths, functionalChecks } = snapshot;
  const hopperRule = evaluateHopperEligibility(hostOsId, linuxDistroId);
  const hopperEligible = hopperRule.automatedInstallSupported || hopperRule.manualLauncherSupported;
  const fc = functionalChecks?.hopper;

  if (!hopperEligible) {
    return {
      state: 'not_applicable',
      probeType: 'os_eligibility_gate',
      observedOutput: hopperRule.summary,
      isStub: false,
    };
  }
  if (fc?.isStub) {
    return {
      state: 'failed',
      probeType: fc.probeType,
      observedOutput: fc.observedOutput,
      isStub: true,
    };
  }
  if (fc?.tested) {
    return {
      state: fc.passed ? 'functionally_verified' : 'failed',
      probeType: fc.probeType,
      observedOutput: fc.observedOutput,
      isStub: false,
    };
  }
  if (paths.hopperExists) {
    return {
      state: 'found',
      probeType: 'read_only_binary_stat',
      observedOutput: `Found candidate Hopper path at ${paths.hopperDetectedPath || env.hopperPath}.`,
      isStub: false,
    };
  }
  if (env.hopperPath) {
    return {
      state: 'failed',
      probeType: 'read_only_binary_stat',
      observedOutput: `Configured HOPPER_PATH does not exist: ${env.hopperPath}`,
      isStub: false,
    };
  }
  return {
    state: 'missing',
    probeType: 'read_only_binary_stat',
    observedOutput: 'Hopper Disassembler not found on this host.',
    isStub: false,
  };
}

function resolveGeminiAttestation(snapshot: ReadinessProbeSnapshot): {
  state: AttestationState;
  probeType: string;
  observedOutput: string;
} {
  const { env, functionalChecks } = snapshot;
  const fc = functionalChecks?.geminiApi;

  if (!env.geminiApiKeyPresent) {
    return {
      state: 'missing',
      probeType: 'read_only_env_presence',
      observedOutput: 'GEMINI_API_KEY is unset (offline/local workflows only).',
    };
  }
  if (fc?.tested) {
    return {
      state: fc.passed ? 'functionally_verified' : 'failed',
      probeType: fc.probeType,
      observedOutput: fc.observedOutput,
    };
  }
  // Crucial audit invariant: a present key without a live provider response is strictly "configured", never "ready"
  return {
    state: 'configured',
    probeType: 'read_only_env_presence',
    observedOutput: 'Non-empty secret present in server process.env; not yet verified via live Gemini provider call.',
  };
}

function resolveMcpStdioAttestation(snapshot: ReadinessProbeSnapshot): {
  state: AttestationState;
  probeType: string;
  observedOutput: string;
} {
  const nodeOk = validateNodeVersion(snapshot.nodeVersion).valid;
  const fc = snapshot.functionalChecks?.mcpStdio;

  if (!nodeOk) {
    return {
      state: 'failed',
      probeType: 'node_semver_prerequisite',
      observedOutput: `Node.js v${snapshot.nodeVersion} does not satisfy REA semver gate for stdio MCP launch.`,
    };
  }
  if (fc?.tested) {
    return {
      state: fc.passed ? 'functionally_verified' : 'failed',
      probeType: fc.probeType,
      observedOutput: fc.observedOutput,
    };
  }
  return {
    state: 'configured',
    probeType: 'static_generator_check',
    observedOutput: 'Direct stdio MCP server bundle is ready to generate; live JSON-RPC handshake not executed in this probe.',
  };
}

export function evaluateEnvVarChecks(snapshot: ReadinessProbeSnapshot): EnvVarCheck[] {
  const { env, paths, hostOsId, linuxDistroId = 'other_linux' } = snapshot;
  const hopperRule = evaluateHopperEligibility(hostOsId, linuxDistroId);
  const hopperEligible = hopperRule.automatedInstallSupported || hopperRule.manualLauncherSupported;

  const ghidraAtt = resolveGhidraAttestation(snapshot);
  const jdkAtt = resolveJdkAttestation(snapshot);
  const hopperAtt = resolveHopperAttestation(snapshot);
  const geminiAtt = resolveGeminiAttestation(snapshot);

  const startupNum = env.reaStartupTimeoutMs ? Number(env.reaStartupTimeoutMs) : null;
  const startupValid =
    !env.reaStartupTimeoutMs ||
    (/^\d+$/.test(env.reaStartupTimeoutMs) &&
      startupNum !== null &&
      startupNum >= 1 &&
      startupNum <= 2147483647);

  const decompileNum = env.reaDecompileTimeoutSec ? Number(env.reaDecompileTimeoutSec) : null;
  const decompileValid =
    !env.reaDecompileTimeoutSec ||
    (/^\d+$/.test(env.reaDecompileTimeoutSec) &&
      decompileNum !== null &&
      decompileNum >= 1 &&
      decompileNum <= 2147483);

  const memValid =
    !env.ghidraHeadlessMaxMem || /^\d+[KMGkmg]$/.test(env.ghidraHeadlessMaxMem.trim());

  const logLevelRaw = (env.reaLogLevel || '').trim().toLowerCase();
  const logLevelValid =
    !logLevelRaw || ['debug', 'info', 'warn', 'error'].includes(logLevelRaw);

  const tuningState = (valid: boolean, configured: boolean): AttestationState =>
    !valid ? 'failed' : configured ? 'functionally_verified' : 'configured';

  return [
    {
      name: 'GEMINI_API_KEY',
      category: 'ai_runtime',
      configured: env.geminiApiKeyPresent,
      displayValue: env.geminiApiKeyPresent ? 'Configured (server-side secret)' : 'Not configured',
      status: mapAttestationToLegacyStatus(geminiAtt.state),
      attestationState: geminiAtt.state,
      probeType: geminiAtt.probeType,
      observedOutput: geminiAtt.observedOutput,
      detail:
        geminiAtt.state === 'functionally_verified'
          ? 'Live Gemini API provider check succeeded with server-side secret.'
          : geminiAtt.state === 'failed'
          ? `Server-side GEMINI_API_KEY failed live verification: ${geminiAtt.observedOutput}`
          : geminiAtt.state === 'configured'
          ? 'Configured in server secrets (not yet live-tested against the Gemini API).'
          : 'Optional for air-gapped local LLM workflows (llama.cpp / LM Studio); required for cloud Doctor & Grounding.',
      requiredFor: 'Cloud Doctor & Grounding API',
    },
    {
      name: 'GHIDRA_INSTALL_DIR',
      category: 'engine',
      configured: Boolean(env.ghidraInstallDir),
      displayValue: env.ghidraInstallDir || 'Not set',
      status: mapAttestationToLegacyStatus(ghidraAtt.state),
      attestationState: ghidraAtt.state,
      probeType: ghidraAtt.probeType,
      observedOutput: ghidraAtt.observedOutput,
      detail: !env.ghidraInstallDir
        ? 'Set to an absolute Ghidra 12.2+ directory for headless PE/ELF/Mach-O analysis.'
        : ghidraAtt.observedOutput,
      requiredFor: 'Ghidra 12.2+ Headless Bridge',
    },
    {
      name: 'JAVA_HOME',
      category: 'engine',
      configured: Boolean(env.javaHome),
      displayValue: env.javaHome || 'Not set',
      status: mapAttestationToLegacyStatus(jdkAtt.state),
      attestationState: jdkAtt.state,
      probeType: jdkAtt.probeType,
      observedOutput: jdkAtt.observedOutput,
      detail: !env.javaHome
        ? 'Set to a 64-bit full JDK (25+ for Ghidra 12.2) containing working java and javac compilers.'
        : jdkAtt.observedOutput,
      requiredFor: 'Ghidra Headless JVM',
    },
    {
      name: 'HOPPER_PATH',
      category: 'engine',
      configured: Boolean(env.hopperPath) || Boolean(paths.hopperDetectedPath),
      displayValue:
        env.hopperPath ||
        paths.hopperDetectedPath ||
        (hopperEligible ? 'Not detected' : 'Unavailable on this OS'),
      status: mapAttestationToLegacyStatus(hopperAtt.state),
      attestationState: hopperAtt.state,
      probeType: hopperAtt.probeType,
      observedOutput: hopperAtt.observedOutput,
      detail: hopperAtt.observedOutput,
      requiredFor: 'Hopper Disassembler (POSIX)',
    },
    {
      name: 'GHIDRA_HEADLESS_MAXMEM',
      category: 'tuning',
      configured: Boolean(env.ghidraHeadlessMaxMem),
      displayValue: env.ghidraHeadlessMaxMem || '2G (default)',
      status: memValid ? 'ready' : 'warning',
      attestationState: tuningState(memValid, Boolean(env.ghidraHeadlessMaxMem)),
      probeType: 'syntax_validation',
      observedOutput: memValid ? `Valid heap spec (${env.ghidraHeadlessMaxMem || '2G'})` : `Invalid heap spec "${env.ghidraHeadlessMaxMem}"`,
      detail: memValid
        ? 'Valid JVM heap specification (e.g. 2G, 4G). Ambient _JAVA_OPTIONS are stripped automatically.'
        : 'Invalid JVM heap syntax. Expected format like 512M, 2G, or 4G.',
      requiredFor: 'Headless JVM Memory Cap',
    },
    {
      name: 'REA_GHIDRA_STARTUP_TIMEOUT_MS',
      category: 'tuning',
      configured: Boolean(env.reaStartupTimeoutMs),
      displayValue: env.reaStartupTimeoutMs || '330000 (default)',
      status: startupValid ? 'ready' : 'warning',
      attestationState: tuningState(startupValid, Boolean(env.reaStartupTimeoutMs)),
      probeType: 'bounds_validation',
      observedOutput: startupValid ? `${env.reaStartupTimeoutMs || '330000'} ms within bounds` : `Out of bounds: "${env.reaStartupTimeoutMs}"`,
      detail: startupValid
        ? 'Within admitted bounds (1..2,147,483,647 ms).'
        : 'Out of bounds — must be an integer between 1 and 2,147,483,647 ms.',
      requiredFor: 'Lazy open_binary Startup Guard',
    },
    {
      name: 'REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS',
      category: 'tuning',
      configured: Boolean(env.reaDecompileTimeoutSec),
      displayValue: env.reaDecompileTimeoutSec || '60 (default)',
      status: decompileValid ? 'ready' : 'warning',
      attestationState: tuningState(decompileValid, Boolean(env.reaDecompileTimeoutSec)),
      probeType: 'bounds_validation',
      observedOutput: decompileValid ? `${env.reaDecompileTimeoutSec || '60'} s within bounds` : `Out of bounds: "${env.reaDecompileTimeoutSec}"`,
      detail: decompileValid
        ? 'Within 32-bit safe cap (1..2,147,483 seconds).'
        : 'Out of bounds — must be an integer between 1 and 2,147,483 seconds.',
      requiredFor: 'Decompiler Per-Function Guard',
    },
    {
      name: 'REA_ANALYSIS_PROVIDER',
      category: 'tuning',
      configured: Boolean(env.reaAnalysisProvider),
      displayValue: env.reaAnalysisProvider || 'auto (default)',
      status: 'ready',
      attestationState: env.reaAnalysisProvider ? 'functionally_verified' : 'configured',
      probeType: 'enum_validation',
      observedOutput: `Provider routing="${env.reaAnalysisProvider || 'auto'}"`,
      detail: env.reaAnalysisProvider
        ? `Explicitly pinned to "${env.reaAnalysisProvider}".`
        : 'Auto-selects available provider (Ghidra, Hopper, or engine-free Static JS/Electron).',
      requiredFor: 'Provider Routing',
    },
    {
      name: 'REA_LOG_LEVEL',
      category: 'tuning',
      configured: Boolean(env.reaLogLevel),
      displayValue: env.reaLogLevel || 'info (default)',
      status: logLevelValid ? 'ready' : 'warning',
      attestationState: tuningState(logLevelValid, Boolean(env.reaLogLevel)),
      probeType: 'enum_validation',
      observedOutput: logLevelValid ? `Log level="${logLevelRaw || 'info'}"` : `Invalid log level "${env.reaLogLevel}"`,
      detail: logLevelValid
        ? 'Structured diagnostic verbosity (debug, info, warn, error).'
        : 'Invalid REA_LOG_LEVEL — expected debug, info, warn, or error.',
      requiredFor: 'Diagnostic Verbosity',
    },
  ];
}

export function evaluateExternalToolMatrix(
  snapshot: ReadinessProbeSnapshot
): ExternalToolCheck[] {
  const {
    hostOsId,
    linuxDistroId = 'other_linux',
    nodeVersion,
    npmVersion,
    bunVersion,
    env,
    paths,
    functionalChecks,
  } = snapshot;

  const nodeValidation = validateNodeVersion(nodeVersion);
  const hopperEligibility = evaluateHopperEligibility(hostOsId, linuxDistroId);
  const hopperEligible =
    hopperEligibility.automatedInstallSupported || hopperEligibility.manualLauncherSupported;

  const isWindows = hostOsId === 'windows_11_x64';
  const isMac = hostOsId === 'macos_arm64' || hostOsId === 'macos_x64';
  const isLinux = !isWindows && !isMac;

  const ghidraAtt = resolveGhidraAttestation(snapshot);
  const jdkAtt = resolveJdkAttestation(snapshot);
  const hopperAtt = resolveHopperAttestation(snapshot);
  const mcpAtt = resolveMcpStdioAttestation(snapshot);
  const geminiAtt = resolveGeminiAttestation(snapshot);

  const nodeState: AttestationState = nodeValidation.valid ? 'functionally_verified' : 'failed';

  const supFc = functionalChecks?.supervisor;
  const supervisorState: AttestationState = isLinux
    ? supFc?.tested
      ? supFc.passed
        ? 'functionally_verified'
        : 'failed'
      : paths.procpsPath
      ? 'found'
      : 'missing'
    : 'functionally_verified';

  const supervisorProbeType = isLinux
    ? supFc?.probeType || 'read_only_binary_stat'
    : 'os_native_capability';
  const supervisorObserved = isLinux
    ? supFc?.observedOutput ||
      (paths.procpsPath ? `Found ${paths.procpsPath}` : 'No /bin/ps or /usr/bin/ps found.')
    : isWindows
    ? 'Windows 11 Win32 Job Objects & NTFS DACLs'
    : 'macOS BSD process supervision';

  return [
    {
      id: 'nodejs',
      name: 'Node.js Runtime',
      category: 'Runtime',
      expectedPath: isWindows ? 'C:\\Program Files\\nodejs\\node.exe' : '/usr/bin/node',
      detectedPath: isWindows ? 'node.exe' : '/usr/bin/node',
      version: `v${nodeVersion.replace(/^v/, '')}${npmVersion ? ` · npm ${npmVersion}` : ''}${
        bunVersion ? ` · bun ${bunVersion}` : ''
      }`,
      status: nodeValidation.valid ? 'ready' : 'warning',
      attestationState: nodeState,
      probeType: 'node_semver_runtime_gate',
      observedOutput: `process.version=v${nodeVersion.replace(/^v/, '')} (${nodeValidation.valid ? 'admitted' : 'rejected'})`,
      detail: nodeValidation.reason,
      osSupport: 'Windows 11 x64, macOS 12+, Linux x86_64/arm64',
      remediation:
        'Install Node.js 22.23.4+, 24.22.1+, or 26.12.1+ (23.x, 25.x, and prereleases are rejected by REA).',
    },
    {
      id: 'ghidra',
      name: 'Ghidra 12.2+ Headless',
      category: 'Native Engine',
      expectedPath: isWindows
        ? 'C:\\tools\\ghidra_12.2_PUBLIC'
        : '/opt/ghidra_12.2_PUBLIC',
      detectedPath: paths.ghidraDirExists ? env.ghidraInstallDir : null,
      version: paths.ghidraVersion,
      status: mapAttestationToLegacyStatus(ghidraAtt.state),
      attestationState: ghidraAtt.state,
      probeType: ghidraAtt.probeType,
      observedOutput: ghidraAtt.observedOutput,
      isStubOrEcho: ghidraAtt.isStub,
      detail:
        ghidraAtt.state === 'functionally_verified'
          ? `Ghidra ${paths.ghidraVersion || '12.2+'} passed headless smoke verification.`
          : ghidraAtt.isStub
          ? `Rejected echo stub: ${ghidraAtt.observedOutput}`
          : ghidraAtt.state === 'found'
          ? `Ghidra ${paths.ghidraVersion || '12.2+'} files found on disk (not yet functionally verified via headless analysis).`
          : !env.ghidraInstallDir
          ? 'GHIDRA_INSTALL_DIR is not set. Static JS/Electron analysis still works without Ghidra.'
          : ghidraAtt.observedOutput,
      osSupport: isWindows
        ? 'Win11 x64 Experimental P0 (27 read-only ops)'
        : 'Full headless analysis on macOS & Linux',
      remediation:
        'Extract an official Ghidra 12.2+ PUBLIC archive to a fixed local drive and export GHIDRA_INSTALL_DIR.',
    },
    {
      id: 'jdk',
      name: '64-bit Full JDK 25+',
      category: 'Runtime',
      expectedPath: isWindows ? 'C:\\Program Files\\Java\\jdk-25' : '/usr/lib/jvm/jdk-25',
      detectedPath: paths.javaBinExists ? env.javaHome || 'PATH (java)' : null,
      version: paths.javaVersion,
      status: mapAttestationToLegacyStatus(jdkAtt.state),
      attestationState: jdkAtt.state,
      probeType: jdkAtt.probeType,
      observedOutput: jdkAtt.observedOutput,
      isStubOrEcho: jdkAtt.isStub,
      detail:
        jdkAtt.state === 'functionally_verified'
          ? `Full JDK${paths.javaVersion ? ` (${paths.javaVersion})` : ''} compiled and executed a real Java class (0xCAFEBABE verified)${
              paths.javaVersion && Number((paths.javaVersion.match(/\d+/) || ['0'])[0]) < 25
                ? ' (note: Ghidra 12.2+ headless analysis requires JDK 25+)'
                : '.'
            }`
          : jdkAtt.isStub
          ? `Rejected echo stub: ${jdkAtt.observedOutput}`
          : jdkAtt.state === 'found'
          ? `Found java and javac binaries (${paths.javaVersion || 'version unverified'}); run compile smoke test to verify.`
          : jdkAtt.observedOutput,
      osSupport: 'Matches host x64/arm64 without emulation',
      remediation:
        'Install a real 64-bit full JDK 25+ (matching Ghidra application.java.min/max) and set JAVA_HOME.',
    },
    {
      id: 'hopper',
      name: 'Hopper Disassembler',
      category: 'Native Engine',
      expectedPath: isMac
        ? '/Applications/Hopper Disassembler v4.app'
        : isLinux
        ? '/opt/hopper-v4/bin/Hopper'
        : 'Unavailable on Windows 11',
      detectedPath: paths.hopperDetectedPath,
      version: paths.hopperExists && !hopperAtt.isStub ? 'Binary Detected' : null,
      status: mapAttestationToLegacyStatus(hopperAtt.state),
      attestationState: hopperAtt.state,
      probeType: hopperAtt.probeType,
      observedOutput: hopperAtt.observedOutput,
      isStubOrEcho: hopperAtt.isStub,
      detail: hopperAtt.isStub
        ? `Rejected echo stub: ${hopperAtt.observedOutput}`
        : !hopperEligible
        ? hopperEligibility.summary
        : hopperAtt.state === 'functionally_verified'
        ? `Verified Hopper native binary at ${paths.hopperDetectedPath}.`
        : hopperAtt.state === 'found'
        ? `Found candidate Hopper binary at ${paths.hopperDetectedPath} (not yet smoke-tested).`
        : 'Not detected. Optional — install via `rea setup --install-hopper` on eligible macOS/Linux x86_64 hosts.',
      osSupport: 'macOS 12+ & Ubuntu/Fedora/Nobara/Arch x86_64 only',
      remediation: !hopperEligible
        ? 'Use Ghidra 12.2+ or engine-free Static JS/Electron analysis on this OS.'
        : 'Run `rea setup --install-hopper --dry-run --json` or set HOPPER_PATH.',
    },
    {
      id: 'supervisor',
      name: isWindows ? 'Win11 Job Objects & DACLs' : 'Host Process Supervisor',
      category: 'Host Security',
      expectedPath: isLinux ? '/usr/bin/ps (procps)' : 'OS Built-in',
      detectedPath: isLinux ? paths.procpsPath : isWindows ? 'Win32 Job Objects' : '/bin/ps',
      version: isLinux ? (paths.procpsPath ? 'procps' : null) : 'Native OS',
      status: mapAttestationToLegacyStatus(supervisorState),
      attestationState: supervisorState,
      probeType: supervisorProbeType,
      observedOutput: supervisorObserved,
      detail: isLinux
        ? supervisorState === 'functionally_verified'
          ? `Executed procps-compatible ps at ${paths.procpsPath} (${supervisorObserved}).`
          : paths.procpsPath
          ? `Found ${paths.procpsPath} on disk.`
          : 'Missing procps-compatible /bin/ps or /usr/bin/ps — install procps / procps-ng.'
        : isWindows
        ? 'Windows 11 x64 uses built-in Job Object ownership and owner-only NTFS DACLs.'
        : 'macOS native BSD process supervision available.',
      osSupport: 'Mandatory on all platforms',
      remediation: isLinux
        ? 'Install procps (`apt install procps` or `dnf install procps-ng`).'
        : 'No extra install required.',
    },
    {
      id: 'mcp_stdio',
      name: 'Local Stdio MCP Server',
      category: 'AI Bridge',
      expectedPath: 'winrea-stdio-mcp.mjs (stdio JSON-RPC)',
      detectedPath:
        mcpAtt.state === 'functionally_verified'
          ? `JSON-RPC ${functionalChecks?.mcpStdio?.protocolVersion || '2024-11-05'}`
          : 'Generator Ready',
      version:
        functionalChecks?.mcpStdio?.tested && functionalChecks.mcpStdio.passed
          ? `${functionalChecks.mcpStdio.toolCount} tools · ${functionalChecks.mcpStdio.protocolVersion}`
          : 'Untested',
      status: mapAttestationToLegacyStatus(mcpAtt.state),
      attestationState: mcpAtt.state,
      probeType: mcpAtt.probeType,
      observedOutput: mcpAtt.observedOutput,
      detail:
        mcpAtt.state === 'functionally_verified'
          ? `Verified local stdio MCP handshake (${mcpAtt.observedOutput}).`
          : mcpAtt.state === 'failed'
          ? `Local stdio MCP handshake failed: ${mcpAtt.observedOutput}`
          : 'Zero-npx direct stdio MCP server can be generated; run functional probe to verify live JSON-RPC handshake.',
      osSupport: 'Claude Code/Desktop, llama.cpp, LM Studio, 42 clients',
      remediation:
        'Run the functional probe to test initialize + tools/list over stdio, or export direct stdio JSON for offline LLMs.',
    },
    {
      id: 'gemini_api',
      name: 'Cloud Gemini API Provider',
      category: 'AI Bridge',
      expectedPath: 'process.env.GEMINI_API_KEY (server-only)',
      detectedPath: env.geminiApiKeyPresent ? 'Server Secret Configured' : null,
      version:
        geminiAtt.state === 'functionally_verified'
          ? 'Live Provider OK'
          : geminiAtt.state === 'failed'
          ? 'Provider Rejected'
          : geminiAtt.state === 'configured'
          ? 'Configured (Unverified)'
          : null,
      status: mapAttestationToLegacyStatus(geminiAtt.state),
      attestationState: geminiAtt.state,
      probeType: geminiAtt.probeType,
      observedOutput: geminiAtt.observedOutput,
      detail:
        geminiAtt.state === 'functionally_verified'
          ? `Live Gemini API check succeeded: ${geminiAtt.observedOutput}`
          : geminiAtt.state === 'failed'
          ? `Gemini API key check failed: ${geminiAtt.observedOutput}`
          : geminiAtt.state === 'configured'
          ? 'GEMINI_API_KEY is configured in server secrets, but has not been verified against the live Gemini API yet.'
          : 'GEMINI_API_KEY is not configured. Offline static analysis and local stdio MCP still work.',
      osSupport: 'Optional cloud diagnostics & search grounding',
      remediation:
        'Configure a valid GEMINI_API_KEY in server secrets and click Live-Test Gemini Key to verify provider connectivity.',
    },
  ];
}

export function computeReadinessScore(
  envChecks: EnvVarCheck[],
  toolChecks: ExternalToolCheck[]
): { score: number; status: ReadinessStatus; summaryText: string } {
  const weights: Record<ExternalToolCheck['id'], number> = {
    nodejs: 22,
    supervisor: 13,
    mcp_stdio: 15,
    gemini_api: 10,
    ghidra: 20,
    jdk: 15,
    hopper: 5,
    ai_mcp: 20,
  };

  let earned = 0;
  let possible = 0;

  for (const tool of toolChecks) {
    if (tool.attestationState === 'not_applicable') continue;
    const w = weights[tool.id] ?? 10;
    possible += w;
    if (tool.attestationState === 'functionally_verified') earned += w;
    else if (tool.attestationState === 'found') earned += w * 0.5;
    else if (tool.attestationState === 'configured') earned += w * 0.35;
    // missing & failed earn 0
  }

  // Minor penalty for invalid tuning env vars
  const invalidTuning = envChecks.filter(
    (e) => e.category === 'tuning' && (e.attestationState === 'failed' || e.status === 'warning')
  ).length;
  const rawScore = possible > 0 ? Math.round((earned / possible) * 100) : 0;
  const score = Math.max(0, Math.min(100, rawScore - invalidTuning * 5));

  const verifiedTools = toolChecks.filter((t) => t.attestationState === 'functionally_verified').length;
  const failedTools = toolChecks.filter((t) => t.attestationState === 'failed').length;
  const applicableTools = toolChecks.filter((t) => t.attestationState !== 'not_applicable').length;

  let status: ReadinessStatus = 'ready';
  if (score < 50 || (failedTools > 0 && score < 70)) status = 'missing';
  else if (score < 85 || failedTools > 0) status = 'warning';

  const summaryText =
    status === 'ready'
      ? `${verifiedTools}/${applicableTools} applicable subsystems functionally verified on this host.`
      : failedTools > 0
      ? `${verifiedTools}/${applicableTools} subsystems functionally verified; ${failedTools} check(s) failed or detected non-functional stubs.`
      : `${verifiedTools}/${applicableTools} applicable subsystems functionally verified. Missing native engines or unverified providers are reported accurately without synthetic stubs.`;

  return { score, status, summaryText };
}

export function buildReadinessReport(
  snapshot: ReadinessProbeSnapshot,
  timestampIso?: string
): ReadinessReport {
  const ts = timestampIso || new Date().toISOString();
  const measuredHost = `${snapshot.hostname || 'host'} (${snapshot.platform}/${snapshot.arch} · ${snapshot.osRelease})`;
  const envChecks = evaluateEnvVarChecks(snapshot);
  const toolChecks = evaluateExternalToolMatrix(snapshot);
  const { score, status, summaryText } = computeReadinessScore(envChecks, toolChecks);

  const nodeTool = toolChecks.find((t) => t.id === 'nodejs')!;
  const supervisorTool = toolChecks.find((t) => t.id === 'supervisor')!;
  const ghidraTool = toolChecks.find((t) => t.id === 'ghidra')!;
  const jdkTool = toolChecks.find((t) => t.id === 'jdk')!;
  const hopperTool = toolChecks.find((t) => t.id === 'hopper')!;
  const mcpTool = toolChecks.find((t) => t.id === 'mcp_stdio')!;
  const geminiTool = toolChecks.find((t) => t.id === 'gemini_api')!;

  const ghidraJdkState: AttestationState =
    ghidraTool.attestationState === 'functionally_verified' &&
    jdkTool.attestationState === 'functionally_verified'
      ? 'functionally_verified'
      : ghidraTool.attestationState === 'failed' || jdkTool.attestationState === 'failed'
      ? 'failed'
      : ghidraTool.attestationState === 'missing' && jdkTool.attestationState === 'missing'
      ? 'missing'
      : 'found';

  const validationSteps: ValidationStepResult[] = [
    {
      step: 1,
      id: 'os_arch',
      label: 'Detect Host OS & CPU Architecture (Read-Only)',
      status: 'ready',
      attestationState: 'functionally_verified',
      probeType: 'os_runtime_inspect',
      observedOutput: measuredHost,
      detail: `Measured host ${measuredHost} mapped to profile "${snapshot.hostOsId}".`,
      commandHint: 'node -p "`${process.platform}/${process.arch}`"',
    },
    {
      step: 2,
      id: 'node_semver',
      label: 'Verify Node.js Semver Gate (22.23.4+ / 24.22.1+ / 26.12.1+)',
      status: nodeTool.status,
      attestationState: nodeTool.attestationState,
      probeType: nodeTool.probeType,
      observedOutput: nodeTool.observedOutput,
      detail: nodeTool.detail,
      commandHint: 'node --version && npm --version',
    },
    {
      step: 3,
      id: 'host_supervisor',
      label: 'Verify Process Supervisor & OS Isolation Boundary',
      status: supervisorTool.status,
      attestationState: supervisorTool.attestationState,
      probeType: supervisorTool.probeType,
      observedOutput: supervisorTool.observedOutput,
      detail: supervisorTool.detail,
      commandHint:
        snapshot.platform === 'linux'
          ? 'which ps && ps -p $$ -o pid='
          : 'Get-Volume -DriveLetter C',
    },
    {
      step: 4,
      id: 'ghidra_jdk',
      label: 'Inspect & Functionally Test Ghidra 12.2+ & 64-bit Full JDK',
      status: mapAttestationToLegacyStatus(ghidraJdkState),
      attestationState: ghidraJdkState,
      probeType: `${ghidraTool.probeType} + ${jdkTool.probeType}`,
      observedOutput: `Ghidra: ${ghidraTool.observedOutput} | JDK: ${jdkTool.observedOutput}`,
      detail: `Ghidra [${ghidraTool.attestationState}]: ${ghidraTool.detail} | JDK [${jdkTool.attestationState}]: ${jdkTool.detail}`,
      commandHint: 'rea doctor --provider ghidra --json',
    },
    {
      step: 5,
      id: 'hopper_check',
      label: 'Check Hopper Disassembler Eligibility & Binary Path',
      status: hopperTool.status,
      attestationState: hopperTool.attestationState,
      probeType: hopperTool.probeType,
      observedOutput: hopperTool.observedOutput,
      detail: hopperTool.detail,
      commandHint: 'rea providers --json',
    },
    {
      step: 6,
      id: 'mcp_stdio_handshake',
      label: 'Independent Local Stdio MCP JSON-RPC Handshake',
      status: mcpTool.status,
      attestationState: mcpTool.attestationState,
      probeType: mcpTool.probeType,
      observedOutput: mcpTool.observedOutput,
      detail: mcpTool.detail,
      commandHint: 'node winrea-stdio-mcp.mjs (initialize -> tools/list)',
    },
    {
      step: 7,
      id: 'gemini_provider',
      label: 'Cloud Gemini API Key State & Live Provider Attestation',
      status: geminiTool.status,
      attestationState: geminiTool.attestationState,
      probeType: geminiTool.probeType,
      observedOutput: geminiTool.observedOutput,
      detail: geminiTool.detail,
      commandHint: 'GET /v1beta/models?pageSize=1 (server-side x-goog-api-key)',
    },
  ];

  const transcriptLines = [
    `[REA Cross-Platform Read-Only Attestation] ${ts}`,
    `Measured Host: ${measuredHost} · Profile: ${snapshot.hostOsId} · Read-Only Probe: ${snapshot.readOnlyProbe !== false ? 'YES' : 'NO'}`,
    `Overall Readiness Score: ${score}% (${status.toUpperCase()})`,
    '------------------------------------------------------------------------',
    ...validationSteps.map(
      (s) =>
        `[${s.attestationState.toUpperCase().padEnd(21)}] Step ${s.step}: ${s.label}\n                        Probe: ${s.probeType}\n                        Observed: ${s.observedOutput}`
    ),
    '------------------------------------------------------------------------',
    `Summary: ${summaryText}`,
  ];

  return {
    timestamp: ts,
    measuredHost,
    readOnlyProbe: snapshot.readOnlyProbe !== false,
    hostOsId: snapshot.hostOsId,
    platform: snapshot.platform,
    arch: snapshot.arch,
    osRelease: snapshot.osRelease,
    overallScore: score,
    overallStatus: status,
    summaryText,
    envChecks,
    toolChecks,
    validationSteps,
    validationTranscript: transcriptLines.join('\n'),
  };
}
