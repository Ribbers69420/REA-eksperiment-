import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  autoCorrectEnvConfig,
  buildSelfHealReport,
  generateHostAutoUpdaterScript,
  sanitizeWorkbenchPath,
} from './self-heal-engine';
import { buildReadinessReport } from './readiness-engine';
import { formatWorkbenchEnvExports } from './workbench-env-store';

test('sanitizeWorkbenchPath strips quotes, newlines, and caps overly long input', () => {
  assert.equal(sanitizeWorkbenchPath('  "/opt/ghidra_12.2_PUBLIC"\r\n '), '/opt/ghidra_12.2_PUBLIC');
  assert.equal(sanitizeWorkbenchPath("'C:\\tools\\jdk-25'"), 'C:\\tools\\jdk-25');
  assert.equal(sanitizeWorkbenchPath('a'.repeat(600)).length, 512);
});

test('autoCorrectEnvConfig repairs invalid heap, out-of-bounds timeouts, Windows Hopper path, bad provider, and log level', () => {
  const result = autoCorrectEnvConfig({
    targetOs: 'windows_11_x64',
    ghidraPath: '"C:\\tools\\ghidra_12.2_PUBLIC"',
    javaHome: ' C:\\Program Files\\Java\\jdk-25 ',
    hopperPath: '/opt/hopper-v4/bin/Hopper',
    ghidraHeadlessMaxMem: '4096MB',
    reaStartupTimeoutMs: '999999999999',
    reaDecompileTimeoutSec: '0',
    reaAnalysisProvider: 'unknown_engine',
    reaLogLevel: 'verbose_bad',
  });

  assert.equal(result.normalized.ghidraPath, 'C:\\tools\\ghidra_12.2_PUBLIC');
  assert.equal(result.normalized.hopperPath, '');
  assert.equal(result.normalized.ghidraHeadlessMaxMem, '2G');
  assert.equal(result.normalized.reaStartupTimeoutMs, '330000');
  assert.equal(result.normalized.reaDecompileTimeoutSec, '60');
  assert.equal(result.normalized.reaAnalysisProvider, 'auto');
  assert.equal(result.normalized.reaLogLevel, 'info');
  assert.ok(result.corrections.length >= 6);

  const exported = formatWorkbenchEnvExports(result.normalized);
  assert.match(exported.dotenv, /GHIDRA_INSTALL_DIR=/);
  assert.match(exported.dotenv, /REA_LOG_LEVEL="info"/);
  assert.match(exported.powershell, /\$env:GHIDRA_HEADLESS_MAXMEM = '2G'/);
  assert.match(exported.posix, /export REA_ANALYSIS_PROVIDER='auto'/);
  assert.match(exported.mcpJson, /"REA_GHIDRA_STARTUP_TIMEOUT_MS": "330000"/);
});

test('buildSelfHealReport detects runtime/dependency issues and scores 100% when clean', () => {
  const cleanReadiness = buildReadinessReport(
    {
      hostname: 'win11-clean',
      platform: 'win32',
      arch: 'x64',
      osRelease: '10.0.22631',
      hostOsId: 'windows_11_x64',
      nodeVersion: '24.22.1',
      npmVersion: '10.9.9',
      bunVersion: '1.4.4',
      readOnlyProbe: true,
      env: {
        geminiApiKeyPresent: true,
        ghidraInstallDir: 'C:\\tools\\ghidra_12.2_PUBLIC',
        javaHome: 'C:\\Program Files\\Java\\jdk-25',
        ghidraHeadlessMaxMem: '4G',
        reaStartupTimeoutMs: '330000',
        reaDecompileTimeoutSec: '60',
        reaAnalysisProvider: 'auto',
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
        ghidra: { tested: true, passed: true, isStub: false, probeType: 'native_binary_signature', observedOutput: 'OK' },
        jdk: { tested: true, passed: true, isStub: false, probeType: 'javac_bytecode_smoke_test', observedOutput: 'OK' },
        supervisor: { tested: true, passed: true, probeType: 'win32_process_guard', observedOutput: 'OK' },
        mcpStdio: { tested: true, passed: true, protocolVersion: '2024-11-05', toolCount: 5, probeType: 'jsonrpc_stdio_handshake', observedOutput: 'OK' },
        geminiApi: { tested: true, passed: true, httpStatus: 200, probeType: 'live_provider_models_get', observedOutput: 'OK' },
      },
    },
    '2026-11-28T15:00:00.000Z'
  );

  const healthyReport = buildSelfHealReport({
    action: 'auto_heal_all',
    readiness: cleanReadiness,
    hygiene: {
      hasAllowedDevOrigins: true,
      usesDeprecatedPcfSoftShadow: false,
      packageDependencies: [
        {
          name: 'next',
          declaredRange: '^15.4.9',
          installedVersion: '15.5.29',
          section: 'dependencies',
          status: 'installed',
        },
        {
          name: 'three',
          declaredRange: '^0.187.0',
          installedVersion: '0.187.0',
          section: 'dependencies',
          status: 'installed',
        },
      ],
      packageManager: 'bun',
      installAttempted: false,
      installSucceeded: null,
      installOutput: null,
    },
    envConfigInput: {
      targetOs: 'windows_11_x64',
      ghidraPath: 'C:\\tools\\ghidra_12.2_PUBLIC',
      javaHome: 'C:\\Program Files\\Java\\jdk-25',
      ghidraHeadlessMaxMem: '4G',
    },
    timestampIso: '2026-11-28T15:00:00.000Z',
  });

  assert.equal(healthyReport.healthScore, 100);
  assert.equal(healthyReport.overallStatus, 'ready');
  assert.equal(healthyReport.detectedCount, 0);
  assert.equal(healthyReport.dependenciesMissing, 0);

  const script = generateHostAutoUpdaterScript(healthyReport.normalizedEnvConfig, ['9a4f1b2c8e7d3a10']);
  assert.match(script, /execFileSync\(bin, args, \{ stdio: 'inherit', shell: false \}\)/);
  assert.match(script, /const TARGET_REA_PKG = 'rea-agents@6\.10\.1';/);
  assert.match(script, /9a4f1b2c8e7d3a10/);
  assert.match(script, /GHIDRA_INSTALL_DIR/);

  const brokenNpxReport = buildSelfHealReport({
    action: 'scan',
    readiness: cleanReadiness,
    hygiene: {
      hasAllowedDevOrigins: true,
      usesDeprecatedPcfSoftShadow: false,
      packageDependencies: [],
      packageManager: 'npm',
      installAttempted: false,
      installSucceeded: null,
      installOutput: null,
      brokenNpxCacheKeys: ['9a4f1b2c8e7d3a10'],
    },
    envConfigInput: { targetOs: 'windows_11_x64' },
    timestampIso: '2026-11-28T15:00:00.000Z',
  });
  assert.equal(brokenNpxReport.detectedCount, 1);
  assert.ok(
    brokenNpxReport.issues.some(
      (i) => i.id === 'npx_incomplete_cache_5259' && i.status === 'detected' && i.detectedSymptom.includes('9a4f1b2c8e7d3a10')
    )
  );
  assert.match(brokenNpxReport.autoUpdaterScript, /9a4f1b2c8e7d3a10/);
});

test('host-probe opt-in env persistence round-trips in an isolated temp workspace without creating stub binaries', async () => {
  const {
    clearManagedWorkbenchEnv,
    collectHostProbe,
    loadManagedWorkbenchEnv,
    persistManagedWorkbenchEnv,
  } = await import('./host-probe');

  const tmpWorkDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rea-selfheal-env-test-'));
  try {
    // Clean read-only probe must NOT create .rea-runtime
    const initialProbe = collectHostProbe({}, { workDir: tmpWorkDir, envSource: {}, runFunctionalChecks: false });
    assert.equal(fs.existsSync(path.join(tmpWorkDir, '.rea-runtime')), false);
    assert.equal(initialProbe.paths.ghidraDirExists, false);

    // Explicit opt-in persistence writes only config JSON/env (never fake binaries)
    persistManagedWorkbenchEnv(
      {
        ghidraHeadlessMaxMem: '4G',
        reaStartupTimeoutMs: '400000',
        reaDecompileTimeoutSec: '90',
        reaAnalysisProvider: 'ghidra',
        reaLogLevel: 'debug',
      },
      tmpWorkDir
    );

    const loaded = loadManagedWorkbenchEnv(tmpWorkDir);
    assert.equal(loaded.ghidraHeadlessMaxMem, '4G');
    assert.equal(loaded.reaLogLevel, 'debug');
    assert.equal(loaded.reaAnalysisProvider, 'ghidra');

    const probe = collectHostProbe({}, { workDir: tmpWorkDir, envSource: {}, runFunctionalChecks: false });
    assert.equal(probe.env.ghidraHeadlessMaxMem, '4G');
    assert.equal(probe.env.reaLogLevel, 'debug');
    assert.equal(probe.paths.ghidraDirExists, false);
    assert.equal(probe.paths.javaBinExists, false);

    clearManagedWorkbenchEnv(tmpWorkDir);
    assert.deepEqual(loadManagedWorkbenchEnv(tmpWorkDir), {});
  } finally {
    fs.rmSync(tmpWorkDir, { recursive: true, force: true });
  }
});
