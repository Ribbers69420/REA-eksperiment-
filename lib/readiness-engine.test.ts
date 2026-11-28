import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReadinessReport,
  mapLinuxDistroId,
  mapNodePlatformToHostOsId,
  type ReadinessProbeSnapshot,
} from './readiness-engine.ts';

function makeBaseSnapshot(overrides: Partial<ReadinessProbeSnapshot> = {}): ReadinessProbeSnapshot {
  return {
    platform: 'win32',
    arch: 'x64',
    osRelease: '10.0.26100',
    hostOsId: 'windows_11_x64',
    nodeVersion: '22.23.4',
    npmVersion: '10.9.2',
    bunVersion: null,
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

test('buildReadinessReport scores 100% ready on fully configured Windows 11 x64 host while marking Hopper unsupported', () => {
  const report = buildReadinessReport(makeBaseSnapshot(), '2026-11-28T22:00:00.000Z');
  assert.equal(report.overallScore, 100);
  assert.equal(report.overallStatus, 'ready');
  const hopper = report.toolChecks.find((t) => t.id === 'hopper');
  assert.equal(hopper?.status, 'unsupported');
  const geminiEnv = report.envChecks.find((e) => e.name === 'GEMINI_API_KEY');
  assert.equal(geminiEnv?.configured, true);
  assert.match(geminiEnv?.displayValue || '', /server-side/i);
  assert.equal(report.validationSteps.length, 6);
  assert.match(report.validationTranscript, /100% \(READY\)/);
});

test('buildReadinessReport flags missing Ghidra/JDK and invalid timeouts cleanly', () => {
  const snap = makeBaseSnapshot({
    platform: 'linux',
    hostOsId: 'linux_x86_64',
    linuxDistroId: 'ubuntu_24_04',
    nodeVersion: '24.22.1',
    env: {
      geminiApiKeyPresent: false,
      ghidraInstallDir: '',
      javaHome: '',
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
      javaBinExists: false,
      javacBinExists: false,
      javaVersion: null,
      hopperExists: false,
      hopperDetectedPath: null,
      procpsPath: '/usr/bin/ps',
    },
  });

  const report = buildReadinessReport(snap, '2026-11-28T22:00:00.000Z');
  assert.ok(report.overallScore < 60);
  assert.equal(report.toolChecks.find((t) => t.id === 'ghidra')?.status, 'missing');
  assert.equal(report.toolChecks.find((t) => t.id === 'jdk')?.status, 'missing');
  assert.equal(report.toolChecks.find((t) => t.id === 'supervisor')?.status, 'ready');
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
