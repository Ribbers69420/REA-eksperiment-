import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateRuntimeEnvScan } from './runtime-validator';

test('evaluateRuntimeEnvScan reports ready 100% only when mandatory paths and functional checks pass', () => {
  const report = evaluateRuntimeEnvScan(
    {
      hostname: 'linux-verify-host',
      platform: 'linux',
      arch: 'x64',
      hostOsId: 'linux_x86_64',
      nodeVersion: '22.23.5',
      uptimeSeconds: 120,
      processEnv: {
        GHIDRA_INSTALL_DIR: '/opt/ghidra_12.2_PUBLIC',
        JAVA_HOME: '/usr/lib/jvm/jdk-25',
        HOPPER_PATH: '/opt/hopper-v4/bin/Hopper',
        GHIDRA_HEADLESS_MAXMEM: '4G',
        REA_GHIDRA_STARTUP_TIMEOUT_MS: '330000',
        REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS: '60',
        REA_ANALYSIS_PROVIDER: 'auto',
        REA_LOG_LEVEL: 'info',
        GEMINI_API_KEY_PRESENT: true,
        HAS_JAVA_OPTIONS_CONFLICT: false,
        HAS_JAVA_TOOL_OPTIONS_CONFLICT: false,
      },
      diskChecks: {
        ghidraDirExists: true,
        ghidraHeadlessExists: true,
        ghidraDecompilerExists: true,
        ghidraVersion: '12.2.1',
        ghidraIsStub: false,
        javaBinExists: true,
        javacBinExists: true,
        javaVersion: '25.0.1',
        jdkFunctionalPassed: true,
        jdkIsStub: false,
        hopperExists: true,
        hopperDetectedPath: '/opt/hopper-v4/bin/Hopper',
        hopperIsStub: false,
        geminiLiveVerified: true,
      },
    },
    '2026-11-28T20:00:00.000Z'
  );

  assert.equal(report.measuredHost, 'linux-verify-host (linux/x64)');
  assert.equal(report.readOnlyProbe, true);
  assert.equal(report.overallStatus, 'ready');
  assert.equal(report.readinessPercent, 93);
  assert.equal(report.mandatoryPassed, 3);
  assert.equal(report.mandatoryTotal, 3);
  assert.equal(report.ambientConflicts.length, 0);
  const geminiEntry = report.entries.find((e) => e.key === 'GEMINI_API_KEY');
  assert.equal(geminiEntry?.attestationState, 'functionally_verified');
  assert.equal(geminiEntry?.displayValue, 'Verified live (masked server secret)');
});

test('evaluateRuntimeEnvScan keeps GEMINI_API_KEY at configured (unverified) when not live-tested and rejects echo stubs as failed', () => {
  const report = evaluateRuntimeEnvScan(
    {
      hostname: 'stub-test-host',
      platform: 'linux',
      arch: 'x64',
      hostOsId: 'linux_x86_64',
      nodeVersion: '22.23.5',
      uptimeSeconds: 12,
      processEnv: {
        GHIDRA_INSTALL_DIR: '/tmp/echo/ghidra',
        JAVA_HOME: '/tmp/echo/jdk',
        HOPPER_PATH: '/tmp/echo/hopper',
        GEMINI_API_KEY_PRESENT: true,
        HAS_JAVA_OPTIONS_CONFLICT: false,
        HAS_JAVA_TOOL_OPTIONS_CONFLICT: false,
      },
      diskChecks: {
        ghidraDirExists: true,
        ghidraHeadlessExists: true,
        ghidraDecompilerExists: true,
        ghidraVersion: '12.2.1',
        ghidraIsStub: true,
        javaBinExists: true,
        javacBinExists: true,
        javaVersion: '25.0.1',
        jdkFunctionalPassed: false,
        jdkIsStub: true,
        hopperExists: true,
        hopperDetectedPath: '/tmp/echo/hopper',
        hopperIsStub: true,
        geminiLiveVerified: null,
      },
    },
    '2026-11-28T20:00:00.000Z'
  );

  assert.equal(report.overallStatus, 'missing_mandatory');
  assert.equal(report.entries.find((e) => e.key === 'GHIDRA_INSTALL_DIR')?.attestationState, 'failed');
  assert.equal(report.entries.find((e) => e.key === 'JAVA_HOME')?.attestationState, 'failed');
  assert.equal(report.entries.find((e) => e.key === 'HOPPER_PATH')?.attestationState, 'failed');
  assert.equal(report.entries.find((e) => e.key === 'GEMINI_API_KEY')?.attestationState, 'configured');
});

test('evaluateRuntimeEnvScan flags missing_mandatory and ambient JVM option conflicts', () => {
  const report = evaluateRuntimeEnvScan(
    {
      platform: 'win32',
      arch: 'x64',
      hostOsId: 'windows_11_x64',
      nodeVersion: '24.22.1',
      uptimeSeconds: 45,
      processEnv: {
        GHIDRA_INSTALL_DIR: '',
        JAVA_HOME: 'C:\\missing\\jdk',
        GHIDRA_HEADLESS_MAXMEM: 'BAD_MEM',
        GEMINI_API_KEY_PRESENT: false,
        HAS_JAVA_OPTIONS_CONFLICT: true,
        HAS_JAVA_TOOL_OPTIONS_CONFLICT: false,
      },
      diskChecks: {
        ghidraDirExists: false,
        ghidraHeadlessExists: false,
        ghidraDecompilerExists: false,
        ghidraVersion: null,
        javaBinExists: false,
        javacBinExists: false,
        javaVersion: null,
        hopperExists: false,
        hopperDetectedPath: null,
      },
    },
    '2026-11-28T20:00:00.000Z'
  );

  assert.equal(report.overallStatus, 'missing_mandatory');
  assert.equal(report.mandatoryPassed, 1);
  assert.equal(report.mandatoryTotal, 3);
  assert.deepEqual(report.ambientConflicts, ['_JAVA_OPTIONS']);
  assert.equal(report.entries.find((e) => e.key === 'GHIDRA_INSTALL_DIR')?.attestationState, 'missing');
  assert.equal(report.entries.find((e) => e.key === 'JAVA_HOME')?.attestationState, 'failed');
  assert.equal(report.entries.find((e) => e.key === 'HOPPER_PATH')?.attestationState, 'not_applicable');
  assert.equal(report.entries.find((e) => e.key === 'GHIDRA_HEADLESS_MAXMEM')?.status, 'warning');
});
