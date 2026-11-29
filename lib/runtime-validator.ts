import { validateNodeVersion } from './rea-engine';
import type { HostOsId } from './rea-catalog';
import { mapAttestationToLegacyStatus, type AttestationState } from './readiness-engine';

export type RuntimeEnvTier = 'mandatory' | 'recommended' | 'security';
export type RuntimeEnvStatus = 'valid' | 'warning' | 'missing' | 'unsupported';
export type RuntimeEnvSource = 'process.env' | 'default' | 'unset';

export interface RuntimeEnvCheckItem {
  key: string;
  label: string;
  tier: RuntimeEnvTier;
  status: RuntimeEnvStatus;
  attestationState: AttestationState;
  probeType: string;
  observedOutput: string;
  source: RuntimeEnvSource;
  presentInProcessEnv: boolean;
  displayValue: string;
  diskVerified: boolean | null;
  detail: string;
  fixHint: string;
}

export interface RuntimeEnvScanInput {
  hostname?: string;
  platform: string;
  arch: string;
  hostOsId: HostOsId;
  nodeVersion: string;
  uptimeSeconds: number;
  processEnv: {
    GHIDRA_INSTALL_DIR?: string;
    JAVA_HOME?: string;
    HOPPER_PATH?: string;
    GHIDRA_HEADLESS_MAXMEM?: string;
    REA_GHIDRA_STARTUP_TIMEOUT_MS?: string;
    REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS?: string;
    REA_ANALYSIS_PROVIDER?: string;
    REA_LOG_LEVEL?: string;
    GEMINI_API_KEY_PRESENT: boolean;
    HAS_JAVA_OPTIONS_CONFLICT: boolean;
    HAS_JAVA_TOOL_OPTIONS_CONFLICT: boolean;
  };
  diskChecks: {
    ghidraDirExists: boolean;
    ghidraHeadlessExists: boolean;
    ghidraDecompilerExists: boolean;
    ghidraVersion: string | null;
    ghidraIsStub?: boolean;
    ghidraObserved?: string;
    javaBinExists: boolean;
    javacBinExists: boolean;
    javaVersion: string | null;
    jdkFunctionalPassed?: boolean | null;
    jdkIsStub?: boolean;
    jdkObserved?: string;
    hopperExists: boolean;
    hopperDetectedPath: string | null;
    hopperIsStub?: boolean;
    hopperObserved?: string;
    geminiLiveVerified?: boolean | null;
    geminiObserved?: string;
  };
}

export interface RuntimeValidationReport {
  timestamp: string;
  measuredHost: string;
  readOnlyProbe: boolean;
  platform: string;
  arch: string;
  hostOsId: HostOsId;
  nodeVersion: string;
  uptimeSeconds: number;
  overallStatus: 'ready' | 'degraded' | 'missing_mandatory';
  readinessPercent: number;
  mandatoryPassed: number;
  mandatoryTotal: number;
  totalPassed: number;
  totalApplicable: number;
  ambientConflicts: string[];
  entries: RuntimeEnvCheckItem[];
}

const VALID_PROVIDERS = new Set(['auto', 'ghidra', 'hopper', 'static']);
const VALID_LOG_LEVELS = new Set(['debug', 'info', 'warn', 'error']);

function attestationToRuntimeStatus(state: AttestationState): RuntimeEnvStatus {
  const legacy = mapAttestationToLegacyStatus(state);
  if (legacy === 'ready') return 'valid';
  if (legacy === 'warning') return 'warning';
  if (legacy === 'unsupported') return 'unsupported';
  return 'missing';
}

export function evaluateRuntimeEnvScan(
  input: RuntimeEnvScanInput,
  timestampIso: string = new Date().toISOString()
): RuntimeValidationReport {
  const isWin = input.platform === 'win32';
  const nodeGate = validateNodeVersion(input.nodeVersion);
  const env = input.processEnv;
  const disk = input.diskChecks;
  const measuredHost = `${input.hostname || 'host'} (${input.platform}/${input.arch})`;

  const entries: RuntimeEnvCheckItem[] = [];

  // 1. Mandatory: GHIDRA_INSTALL_DIR
  const ghidraVal = (env.GHIDRA_INSTALL_DIR || '').trim();
  const ghidraDiskOk =
    Boolean(ghidraVal) &&
    disk.ghidraDirExists &&
    disk.ghidraHeadlessExists &&
    disk.ghidraDecompilerExists &&
    !disk.ghidraIsStub;

  const ghidraState: AttestationState = disk.ghidraIsStub
    ? 'failed'
    : ghidraDiskOk
    ? 'found'
    : ghidraVal
    ? 'failed'
    : 'missing';

  entries.push({
    key: 'GHIDRA_INSTALL_DIR',
    label: 'Ghidra 12.2+ Headless Directory',
    tier: 'mandatory',
    status: ghidraDiskOk ? 'valid' : ghidraVal ? 'missing' : 'missing',
    attestationState: ghidraState,
    probeType: disk.ghidraIsStub ? 'ghidra_native_binary_signature' : 'read_only_tree_stat',
    observedOutput:
      disk.ghidraObserved ||
      (ghidraDiskOk
        ? `Found Ghidra ${disk.ghidraVersion || '12.2+'} with analyzeHeadless and native decompiler.`
        : ghidraVal
        ? `Path "${ghidraVal}" is missing analyzeHeadless or native decompiler binary.`
        : 'GHIDRA_INSTALL_DIR is unset in process.env.'),
    source: ghidraVal ? 'process.env' : 'unset',
    presentInProcessEnv: Boolean(ghidraVal),
    displayValue: ghidraVal || 'Not set in process.env',
    diskVerified: Boolean(ghidraVal) ? ghidraDiskOk : false,
    detail: disk.ghidraIsStub
      ? `Rejected non-native echo stub at ${ghidraVal}.`
      : ghidraDiskOk
      ? `Found Ghidra ${disk.ghidraVersion || '12.2+'} with analyzeHeadless and native decompiler binary.`
      : ghidraVal
      ? 'Path is set in process.env but missing Ghidra 12.2+ analyzeHeadless or host-matched native decompiler binary.'
      : 'Mandatory for headless PE/ELF/Mach-O decompilation. Not currently present in process.env.',
    fixHint: 'Install official Ghidra 12.2+ PUBLIC and export GHIDRA_INSTALL_DIR to its installation root.',
  });

  // 2. Mandatory: JAVA_HOME
  const javaVal = (env.JAVA_HOME || '').trim();
  const jdkTested = typeof disk.jdkFunctionalPassed === 'boolean';
  const javaVerified =
    Boolean(javaVal) &&
    disk.javaBinExists &&
    disk.javacBinExists &&
    !disk.jdkIsStub &&
    (!jdkTested || disk.jdkFunctionalPassed === true);

  const javaState: AttestationState = disk.jdkIsStub
    ? 'failed'
    : jdkTested
    ? disk.jdkFunctionalPassed
      ? 'functionally_verified'
      : 'failed'
    : Boolean(javaVal) && disk.javaBinExists && disk.javacBinExists
    ? 'found'
    : javaVal
    ? 'failed'
    : 'missing';

  entries.push({
    key: 'JAVA_HOME',
    label: '64-bit Full JDK 25+ Home',
    tier: 'mandatory',
    status: javaVerified ? 'valid' : 'missing',
    attestationState: javaState,
    probeType: jdkTested ? 'javac_bytecode_compile_and_run' : 'read_only_binary_stat',
    observedOutput:
      disk.jdkObserved ||
      (javaVerified
        ? `Verified JDK (${disk.javaVersion || 'java + javac'}).`
        : javaVal
        ? `JAVA_HOME="${javaVal}" missing functional java/javac binaries.`
        : 'JAVA_HOME is unset in process.env.'),
    source: javaVal ? 'process.env' : 'unset',
    presentInProcessEnv: Boolean(javaVal),
    displayValue: javaVal || 'Not set in process.env',
    diskVerified: Boolean(javaVal) ? javaVerified : false,
    detail: disk.jdkIsStub
      ? `Rejected echo stub: ${disk.jdkObserved || 'javac did not compile real JVM bytecode'}.`
      : javaState === 'functionally_verified'
      ? `Functionally verified 64-bit Full JDK (compiled 0xCAFEBABE .class and ran successfully${
          disk.javaVersion ? `, ${disk.javaVersion}` : ''
        }).`
      : javaState === 'found'
      ? `Found java + javac binaries (${disk.javaVersion || 'version unverified'}); compile smoke test pending.`
      : javaVal
      ? 'JAVA_HOME is set in process.env, but a working java/javac JDK toolchain was not verified.'
      : 'Mandatory for launching Ghidra 12.2+ headless JVM. Not currently present in process.env.',
    fixHint: 'Install a real 64-bit Full JDK 25+ and export JAVA_HOME to its root directory.',
  });

  // 3. Mandatory: Node.js Runtime Gate
  const nodeState: AttestationState = nodeGate.valid ? 'functionally_verified' : 'failed';
  entries.push({
    key: 'NODE_RUNTIME',
    label: 'Node.js LTS Semver Gate',
    tier: 'mandatory',
    status: nodeGate.valid ? 'valid' : 'missing',
    attestationState: nodeState,
    probeType: 'node_semver_runtime_gate',
    observedOutput: `process.version=v${input.nodeVersion} (${nodeGate.valid ? 'admitted' : 'rejected'})`,
    source: 'process.env',
    presentInProcessEnv: true,
    displayValue: `v${input.nodeVersion} (${input.platform}/${input.arch})`,
    diskVerified: nodeGate.valid,
    detail: nodeGate.reason,
    fixHint: 'Use Node.js 22.23.4+, 24.22.1+, or 26.12.1+ LTS.',
  });

  // 4. Security / AI Key presence (never exposes secret value; never claims verified before live ping)
  const geminiState: AttestationState = !env.GEMINI_API_KEY_PRESENT
    ? 'missing'
    : disk.geminiLiveVerified === true
    ? 'functionally_verified'
    : disk.geminiLiveVerified === false
    ? 'failed'
    : 'configured';

  entries.push({
    key: 'GEMINI_API_KEY',
    label: 'Server-Side AI Diagnostics Key',
    tier: 'security',
    status: attestationToRuntimeStatus(geminiState),
    attestationState: geminiState,
    probeType:
      typeof disk.geminiLiveVerified === 'boolean'
        ? 'gemini_live_models_ping'
        : 'read_only_env_presence',
    observedOutput:
      disk.geminiObserved ||
      (env.GEMINI_API_KEY_PRESENT
        ? 'Configured in server process.env (not yet verified against live Gemini API).'
        : 'GEMINI_API_KEY is unset (offline/local workflows only).'),
    source: env.GEMINI_API_KEY_PRESENT ? 'process.env' : 'unset',
    presentInProcessEnv: env.GEMINI_API_KEY_PRESENT,
    displayValue: env.GEMINI_API_KEY_PRESENT
      ? geminiState === 'functionally_verified'
        ? 'Verified live (masked server secret)'
        : geminiState === 'failed'
        ? 'Rejected by provider (masked server secret)'
        : 'Configured — unverified (masked server secret)'
      : 'Not set (offline-only mode)',
    diskVerified: null,
    detail:
      geminiState === 'functionally_verified'
        ? 'Server-side secret verified against Gemini API; key never leaves server.'
        : geminiState === 'failed'
        ? 'Server-side GEMINI_API_KEY was rejected during live provider check.'
        : env.GEMINI_API_KEY_PRESENT
        ? 'Present in server process.env (masked), but unverified until Live-Test Gemini Key succeeds.'
        : 'Optional for air-gapped local MCP usage; required for server-side cloud AI Doctor & Search Grounding.',
    fixHint: 'Provision a valid GEMINI_API_KEY in server secrets and run Live-Test in AI Readiness.',
  });

  // 5. Recommended: HOPPER_PATH (POSIX only)
  const hopperVal = (env.HOPPER_PATH || '').trim();
  if (isWin) {
    entries.push({
      key: 'HOPPER_PATH',
      label: 'Hopper Disassembler Launcher',
      tier: 'recommended',
      status: 'unsupported',
      attestationState: 'not_applicable',
      probeType: 'os_eligibility_gate',
      observedOutput: 'Hopper Disassembler is not available on Windows 11.',
      source: 'unset',
      presentInProcessEnv: false,
      displayValue: 'N/A on Windows 11',
      diskVerified: null,
      detail: 'Hopper Disassembler is supported only on macOS 12+ and Linux x86_64 hosts.',
      fixHint: 'Use Ghidra 12.2+ or static JS/Electron analysis on Windows 11.',
    });
  } else {
    const hopperDiskOk = Boolean(hopperVal) && disk.hopperExists && !disk.hopperIsStub;
    const hopperState: AttestationState = disk.hopperIsStub
      ? 'failed'
      : hopperDiskOk
      ? 'found'
      : hopperVal
      ? 'failed'
      : 'missing';
    entries.push({
      key: 'HOPPER_PATH',
      label: 'Hopper Disassembler Launcher',
      tier: 'recommended',
      status: hopperDiskOk ? 'valid' : 'missing',
      attestationState: hopperState,
      probeType: disk.hopperIsStub ? 'hopper_native_binary_signature' : 'read_only_binary_stat',
      observedOutput:
        disk.hopperObserved ||
        (hopperDiskOk
          ? `Found Hopper binary at ${disk.hopperDetectedPath || hopperVal}.`
          : hopperVal
          ? `HOPPER_PATH="${hopperVal}" not found on disk.`
          : 'HOPPER_PATH is unset in process.env.'),
      source: hopperVal ? 'process.env' : 'unset',
      presentInProcessEnv: Boolean(hopperVal),
      displayValue: hopperVal || 'Not set in process.env',
      diskVerified: Boolean(hopperVal) ? hopperDiskOk : false,
      detail: disk.hopperIsStub
        ? `Rejected non-native echo stub at ${hopperVal}.`
        : hopperDiskOk
        ? `Found native Hopper executable on disk (${disk.hopperDetectedPath || hopperVal}).`
        : hopperVal
        ? 'HOPPER_PATH is set in process.env, but a valid native executable was not found at that location.'
        : 'Optional native disassembler path not set in process.env.',
      fixHint: 'Install Hopper Disassembler on an eligible macOS/Linux x86_64 host and set HOPPER_PATH.',
    });
  }

  // 6. Recommended: GHIDRA_HEADLESS_MAXMEM
  const maxMemVal = (env.GHIDRA_HEADLESS_MAXMEM || '').trim();
  const maxMemValid = !maxMemVal || /^\d+[KMGkmg]$/.test(maxMemVal);
  entries.push({
    key: 'GHIDRA_HEADLESS_MAXMEM',
    label: 'Headless JVM Heap Cap',
    tier: 'recommended',
    status: maxMemValid ? 'valid' : 'warning',
    attestationState: !maxMemValid ? 'failed' : maxMemVal ? 'functionally_verified' : 'configured',
    probeType: 'syntax_validation',
    observedOutput: maxMemValid ? `Valid heap spec (${maxMemVal || '2G'})` : `Invalid heap spec "${maxMemVal}"`,
    source: maxMemVal ? 'process.env' : 'default',
    presentInProcessEnv: Boolean(maxMemVal),
    displayValue: maxMemVal || '2G (default)',
    diskVerified: null,
    detail: maxMemValid
      ? 'Valid JVM heap specification (e.g. 2G, 4G, 4096M).'
      : 'Malformed heap cap; must match <digits><K|M|G> (for example 2G or 4G).',
    fixHint: 'Set GHIDRA_HEADLESS_MAXMEM to a value like 2G or 4G.',
  });

  // 7. Recommended: REA_GHIDRA_STARTUP_TIMEOUT_MS
  const startupVal = (env.REA_GHIDRA_STARTUP_TIMEOUT_MS || '').trim();
  const startupNum = Number(startupVal || '330000');
  const startupValid =
    Number.isInteger(startupNum) && startupNum >= 1 && startupNum <= 2147483647;
  entries.push({
    key: 'REA_GHIDRA_STARTUP_TIMEOUT_MS',
    label: 'Ghidra Startup Timeout (ms)',
    tier: 'recommended',
    status: startupValid ? 'valid' : 'warning',
    attestationState: !startupValid ? 'failed' : startupVal ? 'functionally_verified' : 'configured',
    probeType: 'bounds_validation',
    observedOutput: startupValid ? `${startupVal || '330000'} ms within bounds` : `Out of bounds: "${startupVal}"`,
    source: startupVal ? 'process.env' : 'default',
    presentInProcessEnv: Boolean(startupVal),
    displayValue: startupVal || '330000 (default)',
    diskVerified: null,
    detail: startupValid
      ? 'Within admitted 32-bit bounds (1..2,147,483,647 ms).'
      : 'Out of admitted bounds; must be an integer between 1 and 2147483647.',
    fixHint: 'Use 330000 (5.5 min) or higher for large binaries.',
  });

  // 8. Recommended: REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS
  const decompileVal = (env.REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS || '').trim();
  const decompileNum = Number(decompileVal || '60');
  const decompileValid =
    Number.isInteger(decompileNum) && decompileNum >= 1 && decompileNum <= 2147483;
  entries.push({
    key: 'REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS',
    label: 'Per-Function Decompile Cap (s)',
    tier: 'recommended',
    status: decompileValid ? 'valid' : 'warning',
    attestationState: !decompileValid ? 'failed' : decompileVal ? 'functionally_verified' : 'configured',
    probeType: 'bounds_validation',
    observedOutput: decompileValid ? `${decompileVal || '60'} s within bounds` : `Out of bounds: "${decompileVal}"`,
    source: decompileVal ? 'process.env' : 'default',
    presentInProcessEnv: Boolean(decompileVal),
    displayValue: decompileVal || '60 (default)',
    diskVerified: null,
    detail: decompileValid
      ? 'Within safe 32-bit seconds cap (1..2,147,483 s).'
      : 'Invalid per-function decompile timeout.',
    fixHint: 'Use 60 seconds (or 120 for complex functions).',
  });

  // 9. Recommended: REA_ANALYSIS_PROVIDER
  const providerVal = (env.REA_ANALYSIS_PROVIDER || '').trim().toLowerCase();
  const providerValid = !providerVal || VALID_PROVIDERS.has(providerVal);
  entries.push({
    key: 'REA_ANALYSIS_PROVIDER',
    label: 'Analysis Engine Routing',
    tier: 'recommended',
    status: providerValid ? 'valid' : 'warning',
    attestationState: !providerValid ? 'failed' : providerVal ? 'functionally_verified' : 'configured',
    probeType: 'enum_validation',
    observedOutput: providerValid ? `Provider routing="${providerVal || 'auto'}"` : `Unrecognized provider "${providerVal}"`,
    source: providerVal ? 'process.env' : 'default',
    presentInProcessEnv: Boolean(providerVal),
    displayValue: providerVal || 'auto (default)',
    diskVerified: null,
    detail: providerValid
      ? 'Admitted routing policy (auto | ghidra | hopper | static).'
      : `Unrecognized provider "${providerVal}".`,
    fixHint: 'Set REA_ANALYSIS_PROVIDER to auto, ghidra, hopper, or static.',
  });

  // 10. Recommended: REA_LOG_LEVEL
  const logLevelVal = (env.REA_LOG_LEVEL || '').trim().toLowerCase();
  const logLevelValid = !logLevelVal || VALID_LOG_LEVELS.has(logLevelVal);
  entries.push({
    key: 'REA_LOG_LEVEL',
    label: 'Diagnostic Log Verbosity',
    tier: 'recommended',
    status: logLevelValid ? 'valid' : 'warning',
    attestationState: !logLevelValid ? 'failed' : logLevelVal ? 'functionally_verified' : 'configured',
    probeType: 'enum_validation',
    observedOutput: logLevelValid ? `Log level="${logLevelVal || 'info'}"` : `Unrecognized log level "${logLevelVal}"`,
    source: logLevelVal ? 'process.env' : 'default',
    presentInProcessEnv: Boolean(logLevelVal),
    displayValue: logLevelVal || 'info (default)',
    diskVerified: null,
    detail: logLevelValid
      ? 'Structured logging verbosity (debug | info | warn | error).'
      : `Unrecognized log level "${logLevelVal}".`,
    fixHint: 'Set REA_LOG_LEVEL to info, debug, warn, or error.',
  });

  const ambientConflicts: string[] = [];
  if (env.HAS_JAVA_OPTIONS_CONFLICT) {
    ambientConflicts.push('_JAVA_OPTIONS');
  }
  if (env.HAS_JAVA_TOOL_OPTIONS_CONFLICT) {
    ambientConflicts.push('JAVA_TOOL_OPTIONS');
  }

  const mandatoryItems = entries.filter((e) => e.tier === 'mandatory');
  const mandatoryPassed = mandatoryItems.filter((e) => e.status === 'valid').length;
  const mandatoryTotal = mandatoryItems.length;

  const applicable = entries.filter((e) => e.status !== 'unsupported');
  const totalPassed = applicable.filter((e) => e.status === 'valid').length;
  const totalApplicable = applicable.length;

  let scoreSum = 0;
  for (const item of applicable) {
    if (item.attestationState === 'functionally_verified') scoreSum += 1;
    else if (item.attestationState === 'found') scoreSum += 0.65;
    else if (item.attestationState === 'configured') scoreSum += 0.45;
  }
  const conflictPenalty = ambientConflicts.length > 0 ? 5 : 0;
  const readinessPercent =
    totalApplicable > 0
      ? Math.max(0, Math.round((scoreSum / totalApplicable) * 100) - conflictPenalty)
      : 100;

  const overallStatus: RuntimeValidationReport['overallStatus'] =
    mandatoryPassed < mandatoryTotal
      ? 'missing_mandatory'
      : totalPassed === totalApplicable && ambientConflicts.length === 0
      ? 'ready'
      : 'degraded';

  return {
    timestamp: timestampIso,
    measuredHost,
    readOnlyProbe: true,
    platform: input.platform,
    arch: input.arch,
    hostOsId: input.hostOsId,
    nodeVersion: input.nodeVersion,
    uptimeSeconds: Math.max(0, Math.round(input.uptimeSeconds)),
    overallStatus,
    readinessPercent,
    mandatoryPassed,
    mandatoryTotal,
    totalPassed,
    totalApplicable,
    ambientConflicts,
    entries,
  };
}
