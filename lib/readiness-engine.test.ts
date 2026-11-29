import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReadinessReport,
  mapLinuxDistroId,
  mapNodePlatformToHostOsId,
  type ReadinessProbeSnapshot,
} from './readiness-engine';

function makeBaseSnapshot(overrides: Partial<ReadinessProbeSnapshot> = {}): ReadinessProbeSnapshot {
  return {
    hostname: 'win11-test-host',
    platform: 'win32',
    arch: 'x64',
    osRelease: '10.0.26100',
    hostOsId: 'windows_11_x64',
    nodeVersion: '22.23.4',
    npmVersion: '10.9.2',
    bunVersion: null,
    readOnlyProbe: true,
    env: {
      geminiApiKeyPresent: true,
      ghidraInstallDir: 'C:\\tools\\ghidra_12.2_PUBLIC',
      javaHome: 'C:\\Program Files\\Java\\jdk-25',
      ghidraHeadlessMaxMem: '2G',
      reaStartupTimeoutMs: '330000',
      reaDecompileTimeoutSec: '60',
      reaAnalysisProvider: 'ghidra',
      hopperPath: '',
    },
    paths: {
      ghidraDirExists: true,
      ghidraVersion: '12.2.1',
      ghidraHeadlessExists: true,
      ghidraDecompilerExists: true,
      javaBinExists: true,
      javacBinExists: true,
      javaVersion: '25.0.1',
      hopperExists: false,
      hopperDetectedPath: null,
      procpsPath: null,
    },
    functionalChecks: {
      ghidra: {
        tested: true,
        passed: true,
        isStub: false,
        probeType: 'native_binary_signature',
        observedOutput: 'PE/MZ native decompiler verified',
      },
      jdk: {
        tested: true,
        passed: true,
        isStub: false,
        probeType: 'javac_bytecode_smoke_test',
        observedOutput: 'Compiled Probe.java -> Probe.class (0xCAFEBABE) and executed OK',
      },
      supervisor: {
        tested: true,
        passed: true,
        probeType: 'win32_process_guard',
        observedOutput: 'Windows JobObject/taskkill available',
      },
      mcpStdio: {
        tested: true,
        passed: true,
        protocolVersion: '2024-11-05',
        toolCount: 5,
        probeType: 'jsonrpc_stdio_handshake',
        observedOutput: 'initialize (2024-11-05) + tools/list (5 tools)',
      },
      geminiApi: {
        tested: true,
        passed: true,
        httpStatus: 200,
        probeType: 'live_provider_models_get',
        observedOutput: 'HTTP 200 OK',
      },
    },
    ...overrides,
  };
}

test('mapNodePlatformToHostOsId and mapLinuxDistroId map OS and distros accurately', () => {
  assert.equal(mapNodePlatformToHostOsId('win32', 'x64'), 'windows_11_x64');
  assert.equal(mapNodePlatformToHostOsId('darwin', 'arm64'), 'macos_arm64');
  assert.equal(mapNodePlatformToHostOsId('darwin', 'x64'), 'macos_x64');
  assert.equal(mapNodePlatformToHostOsId('linux', 'arm64'), 'linux_arm64');
  assert.equal(mapNodePlatformToHostOsId('linux', 'x64'), 'linux_x86_64');
  assert.equal(mapLinuxDistroId('bazzite'), 'bazzite');
  assert.equal(mapLinuxDistroId('fedora'), 'fedora_41');
  assert.equal(mapLinuxDistroId('ubuntu'), 'ubuntu_24_04');
});

test('buildReadinessReport scores 100% ready only when all applicable tools are functionally_verified (Hopper not_applicable on Win11)', () => {
  const report = buildReadinessReport(makeBaseSnapshot(), '2026-11-28T22:00:00.000Z');
  assert.equal(report.overallScore, 100);
  assert.equal(report.overallStatus, 'ready');
  assert.equal(report.measuredHost, 'win11-test-host (win32/x64 · 10.0.26100)');
  assert.equal(report.readOnlyProbe, true);

  const hopper = report.toolChecks.find((t) => t.id === 'hopper');
  assert.equal(hopper?.status, 'unsupported');
  assert.equal(hopper?.attestationState, 'not_applicable');

  const mcp = report.toolChecks.find((t) => t.id === 'mcp_stdio');
  assert.equal(mcp?.attestationState, 'functionally_verified');

  const geminiTool = report.toolChecks.find((t) => t.id === 'gemini_api');
  assert.equal(geminiTool?.attestationState, 'functionally_verified');

  const geminiEnv = report.envChecks.find((e) => e.name === 'GEMINI_API_KEY');
  assert.equal(geminiEnv?.configured, true);
  assert.equal(geminiEnv?.attestationState, 'functionally_verified');
  assert.match(geminiEnv?.displayValue || '', /server-side/i);
  assert.equal(report.validationSteps.length, 7);
  assert.match(report.validationTranscript, /100% \(READY\)/);
});

test('buildReadinessReport never attests non-empty GEMINI_API_KEY as ready without a live provider check, and marks rejected key as failed', () => {
  const unverifiedSnap = makeBaseSnapshot({
    functionalChecks: {
      ...makeBaseSnapshot().functionalChecks,
      geminiApi: undefined,
    },
  });
  const unverifiedReport = buildReadinessReport(unverifiedSnap, '2026-11-28T22:00:00.000Z');
  const geminiUnverified = unverifiedReport.toolChecks.find((t) => t.id === 'gemini_api');
  assert.equal(geminiUnverified?.attestationState, 'configured');
  assert.notEqual(geminiUnverified?.status, 'ready');
  assert.ok(unverifiedReport.overallScore < 100);

  const failedSnap = makeBaseSnapshot({
    functionalChecks: {
      ...makeBaseSnapshot().functionalChecks,
      geminiApi: {
        tested: true,
        passed: false,
        httpStatus: 400,
        probeType: 'live_provider_models_get',
        observedOutput: 'HTTP 400 API_KEY_INVALID',
      },
    },
  });
  const failedReport = buildReadinessReport(failedSnap, '2026-11-28T22:00:00.000Z');
  const geminiFailed = failedReport.toolChecks.find((t) => t.id === 'gemini_api');
  assert.equal(geminiFailed?.attestationState, 'failed');
  assert.equal(geminiFailed?.status, 'missing');
  assert.ok(failedReport.overallScore < 100);
});

test('buildReadinessReport flags missing Ghidra/JDK, echo stubs as failed, and invalid timeouts cleanly', () => {
  const snap = makeBaseSnapshot({
    platform: 'linux',
    hostOsId: 'linux_x86_64',
    linuxDistroId: 'ubuntu_24_04',
    nodeVersion: '24.22.1',
    env: {
      geminiApiKeyPresent: false,
      ghidraInstallDir: '',
      javaHome: '/tmp/fake-jdk',
      ghidraHeadlessMaxMem: 'BAD_MEM',
      reaStartupTimeoutMs: '0',
      reaDecompileTimeoutSec: '9999999',
      reaAnalysisProvider: '',
      hopperPath: '',
    },
    paths: {
      ghidraDirExists: false,
      ghidraVersion: null,
      ghidraHeadlessExists: false,
      ghidraDecompilerExists: false,
      javaBinExists: true,
      javacBinExists: true,
      javaVersion: '25.0.1',
      hopperExists: false,
      hopperDetectedPath: null,
      procpsPath: '/usr/bin/ps',
    },
    functionalChecks: {
      jdk: {
        tested: true,
        passed: false,
        isStub: true,
        probeType: 'javac_bytecode_smoke_test',
        observedOutput: 'javac exited 0 without producing .class bytecode',
      },
      supervisor: {
        tested: true,
        passed: true,
        probeType: 'posix_ps_smoke_test',
        observedOutput: '/usr/bin/ps executed OK',
      },
      mcpStdio: {
        tested: true,
        passed: true,
        protocolVersion: '2024-11-05',
        toolCount: 5,
        probeType: 'jsonrpc_stdio_handshake',
        observedOutput: '5 tools listed',
      },
    },
  });

  const report = buildReadinessReport(snap, '2026-11-28T22:00:00.000Z');
  assert.ok(report.overallScore < 60);
  assert.equal(report.toolChecks.find((t) => t.id === 'ghidra')?.attestationState, 'missing');
  assert.equal(report.toolChecks.find((t) => t.id === 'jdk')?.attestationState, 'failed');
  assert.equal(report.toolChecks.find((t) => t.id === 'jdk')?.isStubOrEcho, true);
  assert.equal(report.toolChecks.find((t) => t.id === 'supervisor')?.attestationState, 'functionally_verified');
  assert.equal(
    report.envChecks.find((e) => e.name === 'REA_GHIDRA_STARTUP_TIMEOUT_MS')?.status,
    'warning'
  );
  assert.equal(
    report.envChecks.find((e) => e.name === 'REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS')?.status,
    'warning'
  );
  assert.equal(
    report.envChecks.find((e) => e.name === 'GHIDRA_HEADLESS_MAXMEM')?.status,
    'warning'
  );
});
