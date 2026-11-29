import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  collectHostProbe,
  inspectExecutableSignature,
  runJdkFunctionalSmokeTest,
  runLocalMcpStdioHandshakeTest,
} from './host-probe';
import { buildReadinessReport } from './readiness-engine';
import { createEchoToolchainFixture } from './test-fixtures';

test('Clean empty workspace probe is strictly read-only, never creates .rea-runtime, and reports missing tools honestly', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rea-clean-probe-'));
  try {
    const runtimeDir = path.join(tmpDir, '.rea-runtime');
    assert.equal(fs.existsSync(runtimeDir), false);

    const snapshot = collectHostProbe(
      {},
      {
        workDir: tmpDir,
        runFunctionalChecks: false,
        envSource: {
          PATH: '/nonexistent-dir-for-clean-probe-test',
          GEMINI_API_KEY: 'invalid-unverified-key-value',
        },
      }
    );

    // Must never write .rea-runtime or any files into workspace
    assert.equal(fs.existsSync(runtimeDir), false);
    assert.equal(fs.readdirSync(tmpDir).length, 0);
    assert.equal(snapshot.readOnlyProbe, true);

    const report = buildReadinessReport(snapshot);
    assert.ok(report.overallScore < 100, `Expected < 100% on empty host, got ${report.overallScore}%`);
    assert.notEqual(report.overallStatus, 'ready');
    assert.equal(report.toolChecks.find((t) => t.id === 'ghidra')?.attestationState, 'missing');
    assert.equal(report.toolChecks.find((t) => t.id === 'jdk')?.attestationState, 'missing');
    // Non-empty GEMINI_API_KEY without live verification MUST be configured, never ready
    assert.equal(report.toolChecks.find((t) => t.id === 'gemini_api')?.attestationState, 'configured');
    assert.notEqual(report.toolChecks.find((t) => t.id === 'gemini_api')?.status, 'ready');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Echo-only toolchain stubs (Ghidra, javac, Hopper) are detected and rejected as failed instead of ready', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rea-echo-stub-'));
  const fixture = createEchoToolchainFixture(tmpDir);
  try {
    const javaBin = path.join(
      fixture.javaHome,
      'bin',
      process.platform === 'win32' ? 'java.exe' : 'java'
    );
    const javacBin = path.join(
      fixture.javaHome,
      'bin',
      process.platform === 'win32' ? 'javac.exe' : 'javac'
    );
    const sig = inspectExecutableSignature(javacBin);
    assert.equal(sig.exists, true);
    assert.equal(sig.isEchoStub, true);
    assert.equal(sig.isNativeBinary, false);

    const jdkSmoke = runJdkFunctionalSmokeTest(javaBin, javacBin);
    assert.equal(jdkSmoke.tested, true);
    assert.equal(jdkSmoke.passed, false);
    assert.equal(jdkSmoke.isStub, true);

    const snapshot = collectHostProbe(
      {
        ghidraPath: fixture.ghidraDir,
        javaHome: fixture.javaHome,
        hopperPath: fixture.hopperPath,
      },
      {
        workDir: tmpDir,
        runFunctionalChecks: true,
        envSource: {
          PATH: process.env.PATH || '',
        },
      }
    );

    const report = buildReadinessReport(snapshot);
    const ghidraTool = report.toolChecks.find((t) => t.id === 'ghidra');
    const jdkTool = report.toolChecks.find((t) => t.id === 'jdk');
    const hopperTool = report.toolChecks.find((t) => t.id === 'hopper');

    assert.equal(ghidraTool?.attestationState, 'failed');
    assert.equal(ghidraTool?.isStubOrEcho, true);
    assert.equal(jdkTool?.attestationState, 'failed');
    assert.equal(jdkTool?.isStubOrEcho, true);

    if (hopperTool?.attestationState !== 'not_applicable') {
      assert.equal(hopperTool?.attestationState, 'failed');
      assert.equal(hopperTool?.isStubOrEcho, true);
    }
    assert.ok(report.overallScore < 100);
  } finally {
    fixture.cleanup();
  }
});

test('Local stdio MCP server passes real JSON-RPC initialize + tools/list handshake independently of Gemini API', () => {
  const result = runLocalMcpStdioHandshakeTest();
  assert.equal(result.tested, true);
  assert.equal(result.passed, true, `MCP stdio handshake failed: ${result.observedOutput}`);
  assert.equal(result.protocolVersion, '2024-11-05');
  assert.ok(result.toolCount >= 5, `Expected >= 5 MCP tools, got ${result.toolCount}`);
});
