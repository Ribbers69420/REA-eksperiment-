import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  collectHostProbe,
  runJdkFunctionalSmokeTest,
  runLocalMcpStdioHandshakeTest,
} from '../lib/host-probe';
import { buildReadinessReport } from '../lib/readiness-engine';
import { inspectBinaryHeaderBytes } from '../lib/rea-static-analyzer';
import { computeFileSha256AndHeader, sha256Bytes } from '../lib/sha256';
import { createEchoToolchainFixture } from '../lib/test-fixtures';

interface VerificationItem {
  id: string;
  label: string;
  status: 'passed' | 'failed' | 'skipped';
  reason: string;
  command?: string;
  inputSha256?: string;
  outputSha256?: string;
  details?: Record<string, unknown>;
}

async function main() {
  const startedAt = new Date().toISOString();
  const workDir = process.cwd();
  const items: VerificationItem[] = [];

  // 1. Locked test suite (`npm test`)
  const npmTestRes = spawnSync('npm', ['test'], {
    cwd: workDir,
    encoding: 'utf8',
    shell: false,
    timeout: 60_000,
  });
  const npmTestOut = `${npmTestRes.stdout || ''}\n${npmTestRes.stderr || ''}`.trim();
  const npmTestOutHash = crypto.createHash('sha256').update(npmTestOut, 'utf8').digest('hex');
  items.push({
    id: 'unit_test_suite',
    label: 'Locked TypeScript Unit & Regression Suite (npm test)',
    status: npmTestRes.status === 0 ? 'passed' : 'failed',
    command: 'npm test',
    reason:
      npmTestRes.status === 0
        ? 'All unit and regression tests exited 0.'
        : `Exited with status ${npmTestRes.status}.`,
    outputSha256: npmTestOutHash,
  });

  // 2. Clean-host read-only probe check (zero .rea-runtime creation)
  const cleanDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rea-verify-clean-'));
  try {
    const cleanSnapshot = collectHostProbe(
      {},
      {
        workDir: cleanDir,
        runFunctionalChecks: false,
        envSource: {
          PATH: '/nonexistent-verify-path',
          GEMINI_API_KEY: 'invalid-unverified-key',
        },
      }
    );
    const cleanReport = buildReadinessReport(cleanSnapshot);
    const runtimeCreated = fs.existsSync(path.join(cleanDir, '.rea-runtime'));
    const ghidraState = cleanReport.toolChecks.find((t) => t.id === 'ghidra')?.attestationState;
    const geminiState = cleanReport.toolChecks.find((t) => t.id === 'gemini_api')?.attestationState;
    const passed =
      !runtimeCreated &&
      cleanReport.overallScore < 100 &&
      ghidraState === 'missing' &&
      geminiState === 'configured';
    items.push({
      id: 'clean_host_read_only_probe',
      label: 'Clean-Host Read-Only Probe & Honest Missing/Unverified Reporting',
      status: passed ? 'passed' : 'failed',
      reason: passed
        ? `No .rea-runtime created; score=${cleanReport.overallScore}%, ghidra=${ghidraState}, gemini_api=${geminiState}.`
        : `Unexpected clean-host probe state: runtimeCreated=${runtimeCreated}, score=${cleanReport.overallScore}%, ghidra=${ghidraState}, gemini_api=${geminiState}.`,
      outputSha256: crypto
        .createHash('sha256')
        .update(JSON.stringify(cleanReport), 'utf8')
        .digest('hex'),
    });
  } finally {
    fs.rmSync(cleanDir, { recursive: true, force: true });
  }

  // 3. Echo-stub rejection check (temporary isolated fixture)
  const stubDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rea-verify-stub-'));
  const fixture = createEchoToolchainFixture(stubDir);
  try {
    const javaBin = path.join(fixture.javaHome, 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
    const javacBin = path.join(fixture.javaHome, 'bin', process.platform === 'win32' ? 'javac.exe' : 'javac');
    const jdkSmoke = runJdkFunctionalSmokeTest(javaBin, javacBin);
    const stubSnapshot = collectHostProbe(
      {
        ghidraPath: fixture.ghidraDir,
        javaHome: fixture.javaHome,
        hopperPath: fixture.hopperPath,
      },
      { workDir: stubDir, runFunctionalChecks: true, envSource: { PATH: process.env.PATH || '' } }
    );
    const stubReport = buildReadinessReport(stubSnapshot);
    const ghidraState = stubReport.toolChecks.find((t) => t.id === 'ghidra')?.attestationState;
    const jdkState = stubReport.toolChecks.find((t) => t.id === 'jdk')?.attestationState;
    const passed = !jdkSmoke.passed && jdkSmoke.isStub && ghidraState === 'failed' && jdkState === 'failed';
    items.push({
      id: 'echo_stub_rejection',
      label: 'Echo-Stub Toolchain Rejection (Ghidra & javac bytecode smoke test)',
      status: passed ? 'passed' : 'failed',
      reason: passed
        ? `Echo stubs rejected cleanly: ghidra=${ghidraState}, jdk=${jdkState}, jdkSmoke=${jdkSmoke.observedOutput}.`
        : `Echo stub was not rejected: ghidra=${ghidraState}, jdk=${jdkState}.`,
    });
  } finally {
    fixture.cleanup();
  }

  // 4. Independent SHA-256 cross-check (4,097 B + 70,000 B buffers vs Node crypto)
  const buf4097A = new Uint8Array(4097); // all 0x00, last byte 0x00
  const buf4097B = new Uint8Array(4097);
  buf4097B[4096] = 0x01; // all 0x00, last byte 0x01

  const node4097A = crypto.createHash('sha256').update(buf4097A).digest('hex');
  const node4097B = crypto.createHash('sha256').update(buf4097B).digest('hex');
  const ts4097A = sha256Bytes(buf4097A);
  const ts4097B = sha256Bytes(buf4097B);

  const buf70kA = new Uint8Array(70_000);
  buf70kA.set([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00], 0);
  buf70kA[68_000] = 0x11;
  const buf70kB = new Uint8Array(buf70kA);
  buf70kB[68_000] = 0x22;

  const node70kA = crypto.createHash('sha256').update(buf70kA).digest('hex');
  const node70kB = crypto.createHash('sha256').update(buf70kB).digest('hex');
  const stream70kA = await computeFileSha256AndHeader(new Blob([buf70kA]), 65_536);
  const stream70kB = await computeFileSha256AndHeader(new Blob([buf70kB]), 65_536);
  const insp70kA = inspectBinaryHeaderBytes({
    fileName: 'verify-70k-a.elf',
    bytes: stream70kA.headerBytes,
    originalFileSizeBytes: stream70kA.originalFileSizeBytes,
    fullFileSha256: stream70kA.sha256,
  });

  const shaPassed =
    ts4097A === node4097A &&
    ts4097B === node4097B &&
    ts4097A !== ts4097B &&
    stream70kA.sha256 === node70kA &&
    stream70kB.sha256 === node70kB &&
    stream70kA.sha256 !== stream70kB.sha256 &&
    insp70kA.originalFileSizeBytes === 70_000 &&
    insp70kA.inspectedBytesCount === 65_536 &&
    insp70kA.isPartialWindowInspected === true;

  items.push({
    id: 'sha256_cross_verification',
    label: 'Full-File FIPS 180-4 SHA-256 Cross-Verification (4,097 B & 70,000 B vs Node crypto)',
    status: shaPassed ? 'passed' : 'failed',
    reason: shaPassed
      ? 'Pure-TS streaming SHA-256 matches Node crypto.createHash("sha256") bit-for-bit.'
      : 'Mismatch between browser/pure-TS SHA-256 and Node crypto.',
    inputSha256: node4097A,
    outputSha256: node70kA,
    details: {
      buf4097A_sha256: ts4097A,
      buf4097B_sha256: ts4097B,
      buf70kA_sha256: stream70kA.sha256,
      buf70kB_sha256: stream70kB.sha256,
    },
  });

  // 5. Independent local stdio MCP handshake
  const mcpRes = runLocalMcpStdioHandshakeTest();
  items.push({
    id: 'local_mcp_stdio_handshake',
    label: 'Generated Local Stdio MCP Server Handshake (initialize + tools/list)',
    status: mcpRes.passed ? 'passed' : 'failed',
    reason: mcpRes.observedOutput,
    details: {
      protocolVersion: mcpRes.protocolVersion,
      toolCount: mcpRes.toolCount,
    },
  });

  // 6. Real host readiness snapshot (never mark missing host tools as passed!)
  const realHostSnapshot = collectHostProbe({}, { workDir, runFunctionalChecks: true });
  const realHostReport = buildReadinessReport(realHostSnapshot);
  const workspaceRuntimeExists = fs.existsSync(path.join(workDir, '.rea-runtime'));

  items.push({
    id: 'workspace_no_rea_runtime_created',
    label: 'Workspace Cleanliness (.rea-runtime absent after read-only probe)',
    status: !workspaceRuntimeExists ? 'passed' : 'failed',
    reason: !workspaceRuntimeExists
      ? '.rea-runtime was not created during read-only probing.'
      : '.rea-runtime unexpectedly exists in workspace root.',
  });

  for (const toolId of ['ghidra', 'jdk', 'hopper'] as const) {
    const tool = realHostReport.toolChecks.find((t) => t.id === toolId);
    if (!tool) continue;
    const isVerified = tool.attestationState === 'functionally_verified';
    items.push({
      id: `host_tool_${toolId}`,
      label: `Measured Host Tool: ${tool.name}`,
      status: isVerified ? 'passed' : 'skipped',
      reason: isVerified
        ? `${tool.attestationState}: ${tool.observedOutput}`
        : `Not installed/verified on measured host (${os.hostname()}, ${process.platform}/${process.arch}) — attestationState=${tool.attestationState}.`,
    });
  }

  // Explicitly record untested Windows EXE / installer / rollback items as skipped (never passed)
  items.push({
    id: 'windows_exe_installer_rollback',
    label: 'Windows 11 Portable EXE, NSIS Installer & Rollback Verification',
    status: 'skipped',
    reason: `Deferred until Milestone 2 and cannot be executed on ${process.platform}/${process.arch} host.`,
  });

  const summary = {
    passed: items.filter((i) => i.status === 'passed').length,
    failed: items.filter((i) => i.status === 'failed').length,
    skipped: items.filter((i) => i.status === 'skipped').length,
    total: items.length,
  };

  const report = {
    schema: 'rea.milestone1_verification_log.v1',
    startedAt,
    completedAt: new Date().toISOString(),
    measuredHost: {
      hostname: os.hostname(),
      platform: process.platform,
      arch: process.arch,
      osRelease: os.release(),
      nodeVersion: process.version,
    },
    hostReadinessScore: realHostReport.overallScore,
    hostReadinessStatus: realHostReport.overallStatus,
    summary,
    items,
  };

  const reportPath = path.join(workDir, 'verification-report.json');
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify({ reportPath, summary, hostReadinessScore: report.hostReadinessScore }, null, 2));

  if (summary.failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
