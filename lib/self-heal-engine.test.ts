import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoCorrectEnvConfig,
  buildSelfHealReport,
  generateHostAutoUpdaterScript,
  sanitizeWorkbenchPath,
} from './self-heal-engine';
import { buildReadinessReport } from './readiness-engine';

test('sanitizeWorkbenchPath strips quotes, newlines, and caps overly long input', () => {
  assert.equal(sanitizeWorkbenchPath('  "/opt/ghidra_12.2_PUBLIC"\r\n '), '/opt/ghidra_12.2_PUBLIC');
  assert.equal(sanitizeWorkbenchPath("'C:\\tools\\jdk-25'"), 'C:\\tools\\jdk-25');
  assert.equal(sanitizeWorkbenchPath('a'.repeat(600)).length, 512);
});

test('autoCorrectEnvConfig repairs invalid heap, out-of-bounds timeouts, Windows Hopper path, and bad provider', () => {
  const result = autoCorrectEnvConfig({
    targetOs: 'windows_11_x64',
    ghidraPath: '"C:\\tools\\ghidra_12.2_PUBLIC"',
    javaHome: ' C:\\Program Files\\Java\\jdk-25 ',
    hopperPath: '/opt/hopper-v4/bin/Hopper',
    ghidraHeadlessMaxMem: '4096MB',
    reaStartupTimeoutMs: '999999999999',
    reaDecompileTimeoutSec: '0',
    reaAnalysisProvider: 'unknown_engine',
  });

  assert.equal(result.normalized.ghidraPath, 'C:\\tools\\ghidra_12.2_PUBLIC');
  assert.equal(result.normalized.hopperPath, '');
  assert.equal(result.normalized.ghidraHeadlessMaxMem, '2G');
  assert.equal(result.normalized.reaStartupTimeoutMs, '330000');
  assert.equal(result.normalized.reaDecompileTimeoutSec, '60');
  assert.equal(result.normalized.reaAnalysisProvider, 'auto');
  assert.ok(result.corrections.length >= 5);
});

test('buildSelfHealReport detects runtime/dependency issues and scores 100% when clean', () => {
  const cleanReadiness = buildReadinessReport(
    {
      platform: 'win32',
      arch: 'x64',
      osRelease: '10.0.22631',
      hostOsId: 'windows_11_x64',
      nodeVersion: '24.22.1',
      npmVersion: '10.9.9',
      bunVersion: '1.4.4',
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
