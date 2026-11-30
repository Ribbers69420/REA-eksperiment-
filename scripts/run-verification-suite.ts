import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  collectHostProbe,
  runJdkFunctionalSmokeTest,
  runLocalMcpStdioHandshakeTest,
} from '../lib/host-probe';
import { buildReadinessReport } from '../lib/readiness-engine';
import { inspectBinaryHeaderBytes } from '../lib/rea-static-analyzer';
import { computeFileSha256AndHeader, sha256Bytes } from '../lib/sha256';
import {
  computeBufferSha256WithRecord,
  computeBlobSha256WithRecord,
  verify4097ByteBaselineConsistency,
} from '../lib/crypto';
import { buildCorpusReconciliationManifest } from '../lib/rea-corpus-reconciliation';
import {
  applyTransactionalReleaseUpdate,
  generateReleaseSigningKeyPair,
  signReleaseManifest,
  type SignedReleaseManifest,
} from '../lib/exe-rollback-engine';
import { RSI_CANDIDATE_RULES, runBoundedRsiSelection } from '../lib/rsi-inspector';
import { createEchoToolchainFixture } from '../lib/test-fixtures';

interface PersistedArtifactRef {
  id: string;
  relativePath: string;
  sha256: string;
  byteLength: number;
  contentType: string;
}

interface VerificationItem {
  id: string;
  label: string;
  status: 'passed' | 'failed' | 'skipped';
  reason: string;
  command?: string;
  exitCode?: number;
  durationMs?: number;
  inputSha256?: string;
  outputSha256?: string;
  outputArtifactPath?: string;
  details?: Record<string, unknown>;
}

function getGitMetadata(workDir: string): { gitCommitSha: string; gitDirty: boolean } {
  let gitCommitSha = 'unknown';
  let gitDirty = false;
  try {
    gitCommitSha = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: workDir,
      encoding: 'utf8',
      timeout: 3000,
      stdio: ['ignore', 'pipe', 'ignore'],
      shell: false,
    }).trim();
    const porcelain = execFileSync('git', ['status', '--porcelain'], {
      cwd: workDir,
      encoding: 'utf8',
      timeout: 3000,
      stdio: ['ignore', 'pipe', 'ignore'],
      shell: false,
    }).trim();
    gitDirty = porcelain.length > 0;
  } catch {
    // Non-git export fallback
  }
  return { gitCommitSha, gitDirty };
}

function getLockfileSha256(workDir: string): string | null {
  const lockPath = path.join(workDir, 'package-lock.json');
  if (!fs.existsSync(lockPath)) return null;
  return crypto.createHash('sha256').update(fs.readFileSync(lockPath)).digest('hex');
}

function persistArtifact(
  workDir: string,
  artifactDir: string,
  persistedArtifacts: PersistedArtifactRef[],
  id: string,
  fileName: string,
  content: string,
  contentType: string
): PersistedArtifactRef {
  fs.mkdirSync(artifactDir, { recursive: true });
  const fullPath = path.join(artifactDir, fileName);
  const bytes = Buffer.from(content, 'utf8');
  fs.writeFileSync(fullPath, bytes);
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  const relativePath = path.relative(workDir, fullPath).split(path.sep).join('/');
  const ref: PersistedArtifactRef = {
    id,
    relativePath,
    sha256,
    byteLength: bytes.byteLength,
    contentType,
  };
  persistedArtifacts.push(ref);
  return ref;
}

async function main() {
  const startedAt = new Date().toISOString();
  const runId = `run-${startedAt.replace(/[:.]/g, '-')}-${crypto.randomBytes(3).toString('hex')}`;
  const workDir = process.cwd();
  const artifactDir = path.join(workDir, '.rea-artifacts', runId);
  const persistedArtifacts: PersistedArtifactRef[] = [];
  const items: VerificationItem[] = [];

  const { gitCommitSha, gitDirty } = getGitMetadata(workDir);
  const lockfileSha256 = getLockfileSha256(workDir);

  // 1. Locked test suite (`npm test`)
  const t1 = Date.now();
  const npmTestRes = spawnSync('npm', ['test'], {
    cwd: workDir,
    encoding: 'utf8',
    shell: false,
    timeout: 90_000,
  });
  const npmTestOut = `${npmTestRes.stdout || ''}\n${npmTestRes.stderr || ''}`.trim();
  const npmTestArt = persistArtifact(
    workDir,
    artifactDir,
    persistedArtifacts,
    'unit_test_suite_log',
    'unit-test-suite.log',
    `${npmTestOut}\n`,
    'text/plain'
  );
  items.push({
    id: 'unit_test_suite',
    label: 'Locked TypeScript Unit & Regression Suite (npm test)',
    status: npmTestRes.status === 0 ? 'passed' : 'failed',
    command: 'npm test',
    exitCode: npmTestRes.status ?? -1,
    durationMs: Date.now() - t1,
    reason:
      npmTestRes.status === 0
        ? 'All Milestone 1 & Milestone 2 unit and regression tests exited 0.'
        : `Exited with status ${npmTestRes.status}.`,
    outputSha256: npmTestArt.sha256,
    outputArtifactPath: npmTestArt.relativePath,
  });

  // 2. Clean-host read-only probe check (zero .rea-runtime creation)
  const t2 = Date.now();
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
    const cleanArt = persistArtifact(
      workDir,
      artifactDir,
      persistedArtifacts,
      'clean_host_probe_json',
      'clean-host-probe.json',
      `${JSON.stringify(cleanReport, null, 2)}\n`,
      'application/json'
    );
    items.push({
      id: 'clean_host_read_only_probe',
      label: 'Clean-Host Read-Only Probe & Honest Missing/Unverified Reporting',
      status: passed ? 'passed' : 'failed',
      durationMs: Date.now() - t2,
      reason: passed
        ? `No .rea-runtime created; score=${cleanReport.overallScore}%, ghidra=${ghidraState}, gemini_api=${geminiState}.`
        : `Unexpected clean-host probe state: runtimeCreated=${runtimeCreated}, score=${cleanReport.overallScore}%, ghidra=${ghidraState}, gemini_api=${geminiState}.`,
      outputSha256: cleanArt.sha256,
      outputArtifactPath: cleanArt.relativePath,
    });
  } finally {
    fs.rmSync(cleanDir, { recursive: true, force: true });
  }

  // 3. Echo-stub rejection check (temporary isolated fixture)
  const t3 = Date.now();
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
      durationMs: Date.now() - t3,
      reason: passed
        ? `Echo stubs rejected cleanly: ghidra=${ghidraState}, jdk=${jdkState}, jdkSmoke=${jdkSmoke.observedOutput}.`
        : `Echo stub was not rejected: ghidra=${ghidraState}, jdk=${jdkState}.`,
    });
  } finally {
    fixture.cleanup();
  }

  // 4. Independent SHA-256 & Web Crypto cross-check (4,097 B + 70,000 B + non-zero byteOffset vs Node crypto)
  const t4 = Date.now();
  const baseline4097 = await verify4097ByteBaselineConsistency();
  const buf4097A = new Uint8Array(4097);
  const buf4097B = new Uint8Array(4097);
  buf4097B[4096] = 0x01;

  const node4097A = crypto.createHash('sha256').update(buf4097A).digest('hex');
  const node4097B = crypto.createHash('sha256').update(buf4097B).digest('hex');
  const ts4097A = sha256Bytes(buf4097A);
  const ts4097B = sha256Bytes(buf4097B);
  const wc4097A = await computeBufferSha256WithRecord(buf4097A);
  const wc4097B = await computeBufferSha256WithRecord(buf4097B);

  const buf70kA = new Uint8Array(70_000);
  buf70kA.set([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00], 0);
  buf70kA[68_000] = 0x11;
  const buf70kB = new Uint8Array(buf70kA);
  buf70kB[68_000] = 0x22;

  const node70kA = crypto.createHash('sha256').update(buf70kA).digest('hex');
  const node70kB = crypto.createHash('sha256').update(buf70kB).digest('hex');
  const stream70kA = await computeFileSha256AndHeader(new Blob([buf70kA]), 65_536);
  const stream70kB = await computeFileSha256AndHeader(new Blob([buf70kB]), 65_536);
  const blobRec70kA = await computeBlobSha256WithRecord(new Blob([buf70kA]), 65_536);
  const insp70kA = inspectBinaryHeaderBytes({
    fileName: 'verify-70k-a.elf',
    bytes: stream70kA.headerBytes,
    originalFileSizeBytes: stream70kA.originalFileSizeBytes,
    fullFileSha256: stream70kA.sha256,
  });

  const shaPassed =
    baseline4097.verified === true &&
    ts4097A === node4097A &&
    ts4097B === node4097B &&
    wc4097A.observedDigest === node4097A &&
    wc4097B.observedDigest === node4097B &&
    ts4097A !== ts4097B &&
    stream70kA.sha256 === node70kA &&
    stream70kB.sha256 === node70kB &&
    blobRec70kA.record.observedDigest === node70kA &&
    stream70kA.sha256 !== stream70kB.sha256 &&
    insp70kA.originalFileSizeBytes === 70_000 &&
    insp70kA.inspectedBytesCount === 65_536 &&
    insp70kA.isPartialWindowInspected === true;

  const shaArt = persistArtifact(
    workDir,
    artifactDir,
    persistedArtifacts,
    'sha256_webcrypto_cross_check',
    'sha256-webcrypto-parity.json',
    `${JSON.stringify(
      {
        buf4097A: { node: node4097A, pureTs: ts4097A, webCrypto: wc4097A.observedDigest, engine: wc4097A.executedEngine },
        buf4097B: { node: node4097B, pureTs: ts4097B, webCrypto: wc4097B.observedDigest, engine: wc4097B.executedEngine },
        buf70kA: { node: node70kA, streaming: stream70kA.sha256, blobRecord: blobRec70kA.record },
        buf70kB: { node: node70kB, streaming: stream70kB.sha256 },
      },
      null,
      2
    )}\n`,
    'application/json'
  );

  items.push({
    id: 'sha256_cross_verification',
    label: 'Full-File FIPS 180-4 SHA-256 & Web Crypto Parity (4,097 B & 70,000 B vs Node crypto)',
    status: shaPassed ? 'passed' : 'failed',
    durationMs: Date.now() - t4,
    reason: shaPassed
      ? `Web Crypto (${wc4097A.executedEngine}) and streaming pure-TS SHA-256 match Node crypto bit-for-bit.`
      : 'Mismatch between Web Crypto, pure-TS SHA-256, and Node crypto.',
    inputSha256: node4097A,
    outputSha256: shaArt.sha256,
    outputArtifactPath: shaArt.relativePath,
    details: {
      buf4097A_sha256: ts4097A,
      buf4097B_sha256: ts4097B,
      buf70kA_sha256: stream70kA.sha256,
      buf70kB_sha256: stream70kB.sha256,
    },
  });

  // 5. Reconciled REA corpus integrity (M2.3)
  const t5 = Date.now();
  const corpus = buildCorpusReconciliationManifest();
  const corpusPassed =
    corpus.counts.upstreamTagGuides === 129 &&
    corpus.counts.extendedCatalogGuides === 156 &&
    corpus.counts.sharedGuides === 125 &&
    corpus.counts.upstreamTagOnlyGuides === 4 &&
    corpus.counts.extendedOnlyGuides === 31 &&
    corpus.counts.guideUnionTotal === 160 &&
    corpus.counts.managedSkills === 9 &&
    corpus.provenance.commitSha === '8bb01b514ac766c0c3ecc8f362bd38186eaec9c2';
  const corpusArt = persistArtifact(
    workDir,
    artifactDir,
    persistedArtifacts,
    'rea_corpus_reconciliation_manifest',
    'rea-corpus-reconciliation.json',
    `${JSON.stringify(
      {
        schema: corpus.schema,
        provenance: corpus.provenance,
        counts: corpus.counts,
        upstreamOnlyPaths: corpus.upstreamOnlyPaths,
        manifestSha256: corpus.manifestSha256,
      },
      null,
      2
    )}\n`,
    'application/json'
  );
  items.push({
    id: 'reconciled_corpus_integrity',
    label: 'Programmatically Reconciled REA Corpus (129 Tag vs 156 Extended + 9 Skills)',
    status: corpusPassed ? 'passed' : 'failed',
    durationMs: Date.now() - t5,
    reason: corpusPassed
      ? `Verified 129 upstream vs 156 extended = 125 shared + 4 tag-only + 31 extended (160 union) pinned to commit ${corpus.provenance.commitSha.slice(0, 12)}.`
      : `Corpus count mismatch: ${JSON.stringify(corpus.counts)}.`,
    outputSha256: corpusArt.sha256,
    outputArtifactPath: corpusArt.relativePath,
  });

  // 6. Ed25519 Signed Transactional Release & Rollback (M2.4B — Linux Filesystem Simulation)
  const t6 = Date.now();
  const rbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rea-verify-rollback-'));
  try {
    const keys = generateReleaseSigningKeyPair();
    const userStoreDir = path.join(rbDir, 'artifact-store');
    fs.mkdirSync(userStoreDir, { recursive: true });
    const sentinelFile = path.join(userStoreDir, 'evidence-sentinel.bin');
    const sentinelBytes = Buffer.from('REA-USER-EVIDENCE-SENTINEL-DO-NOT-MUTATE', 'utf8');
    fs.writeFileSync(sentinelFile, sentinelBytes);
    const sentinelBefore = crypto.createHash('sha256').update(sentinelBytes).digest('hex');

    const makeManifest = (version: string, seq: number, files: Record<string, string>): SignedReleaseManifest => ({
      schema: 'rea.signed_release_manifest.v1',
      releaseVersion: version,
      releaseSequence: seq,
      targetPlatform: 'win32-x64',
      minCompatibleSchemaVersion: 1,
      createdAt: new Date().toISOString(),
      files: Object.entries(files).map(([relativePath, content]) => {
        const buf = Buffer.from(content, 'utf8');
        return {
          relativePath,
          sha256: crypto.createHash('sha256').update(buf).digest('hex'),
          byteLength: buf.byteLength,
        };
      }),
    });

    const rel1Files = { 'app/main.js': 'console.log("v1");' };
    const env1 = signReleaseManifest(makeManifest('2.0.1', 1, rel1Files), keys.privateKeyPem, keys.keyId);
    const res1 = applyTransactionalReleaseUpdate({
      workspaceRoot: rbDir,
      pinnedPublicKeyPem: keys.publicKeyPem,
      envelope: env1,
      stagedFiles: rel1Files,
      expectedPlatform: 'win32-x64',
      healthProbe: () => ({ healthy: true, detail: 'v1 healthy' }),
    });

    const rel2Files = { 'app/main.js': 'console.log("v2-broken");' };
    const env2 = signReleaseManifest(makeManifest('2.0.2', 2, rel2Files), keys.privateKeyPem, keys.keyId);
    const res2 = applyTransactionalReleaseUpdate({
      workspaceRoot: rbDir,
      pinnedPublicKeyPem: keys.publicKeyPem,
      envelope: env2,
      stagedFiles: rel2Files,
      expectedPlatform: 'win32-x64',
      healthProbe: () => ({ healthy: false, detail: 'Simulated post-update health probe failure' }),
    });

    const sentinelAfter = crypto.createHash('sha256').update(fs.readFileSync(sentinelFile)).digest('hex');
    const rbPassed =
      res1.finalState === 'COMMITTED' &&
      res2.finalState === 'ROLLED_BACK' &&
      res2.activeReleaseVersion === '2.0.1' &&
      res2.userArchivePreservedBitForBit === true &&
      sentinelBefore === sentinelAfter &&
      res2.executionContext === (process.platform === 'win32' ? 'windows_native_host' : 'linux_filesystem_simulation');

    const rbArt = persistArtifact(
      workDir,
      artifactDir,
      persistedArtifacts,
      'ed25519_rollback_journal',
      'ed25519-rollback-simulation.json',
      `${JSON.stringify(
        {
          executionContext: res2.executionContext,
          release1: res1,
          release2Rollback: res2,
          userArtifactStorePreserved: sentinelBefore === sentinelAfter,
        },
        null,
        2
      )}\n`,
      'application/json'
    );
    items.push({
      id: 'ed25519_rollback_linux_simulation',
      label: 'Ed25519 Signed Transactional Release & Rollback (Linux Filesystem Simulation)',
      status: rbPassed ? 'passed' : 'failed',
      durationMs: Date.now() - t6,
      reason: rbPassed
        ? `Ed25519 verified v1 COMMITTED, broken v2 ROLLED_BACK to 2.0.1 with user artifact-store preserved (${res2.executionContext}).`
        : `Unexpected rollback state: res1=${res1.finalState}, res2=${res2.finalState}, active=${res2.activeReleaseVersion}.`,
      outputSha256: rbArt.sha256,
      outputArtifactPath: rbArt.relativePath,
    });
  } finally {
    fs.rmSync(rbDir, { recursive: true, force: true });
  }

  // 7. Isolated Subprocess RSI Final Holdout Evaluation (M2.5D)
  const t7 = Date.now();
  const rsiSelection = runBoundedRsiSelection(0.05);
  const candidateForFinal =
    RSI_CANDIDATE_RULES.find((c) => c.id === rsiSelection.selectedCandidateId) ?? RSI_CANDIDATE_RULES[0];
  const rsiRes = spawnSync(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['tsx', 'scripts/rsi-final-evaluator.ts', '--candidate-json', JSON.stringify(candidateForFinal)],
    {
      cwd: workDir,
      encoding: 'utf8',
      shell: false,
      timeout: 30_000,
    }
  );
  let rsiPassed = false;
  let rsiSummary = `Exited with status ${rsiRes.status}`;
  let rsiArtRef: PersistedArtifactRef | null = null;
  if (rsiRes.status === 0 && rsiRes.stdout) {
    try {
      const parsed = JSON.parse(rsiRes.stdout) as {
        schema: string;
        ok: boolean;
        contaminationClean: boolean;
        baselineFinalF1: number;
        candidateFinalF1: number;
        deltaF1: number;
        baselineRegressions: number;
        improved: boolean;
      };
      rsiPassed =
        parsed.schema === 'rea.rsi_isolated_final_eval.v1' &&
        parsed.ok === true &&
        parsed.contaminationClean === true &&
        parsed.baselineRegressions === 0 &&
        parsed.improved === true;
      rsiSummary = `Isolated subprocess evaluated Evaluator-Only Final Test: baselineF1=${parsed.baselineFinalF1}, candidateF1=${parsed.candidateFinalF1}, delta=+${parsed.deltaF1}, regressions=${parsed.baselineRegressions}, improved=${parsed.improved}.`;
      rsiArtRef = persistArtifact(
        workDir,
        artifactDir,
        persistedArtifacts,
        'rsi_isolated_final_eval',
        'rsi-isolated-final-evaluation.json',
        `${rsiRes.stdout.trim()}\n`,
        'application/json'
      );
    } catch (err) {
      rsiSummary = `Could not parse RSI subprocess JSON: ${err instanceof Error ? err.message : 'parse error'}`;
    }
  }
  items.push({
    id: 'rsi_isolated_subprocess_eval',
    label: 'Isolated Subprocess Static-Rule RSI Final Holdout Evaluation (M2.5D)',
    status: rsiPassed ? 'passed' : 'failed',
    command: 'npx tsx scripts/rsi-final-evaluator.ts --candidate-json <selected>',
    exitCode: rsiRes.status ?? -1,
    durationMs: Date.now() - t7,
    reason: rsiSummary,
    outputSha256: rsiArtRef?.sha256,
    outputArtifactPath: rsiArtRef?.relativePath,
  });

  // 8. Independent local stdio MCP handshake
  const t8 = Date.now();
  const mcpRes = runLocalMcpStdioHandshakeTest();
  items.push({
    id: 'local_mcp_stdio_handshake',
    label: 'Generated Local Stdio MCP Server Handshake (initialize + tools/list)',
    status: mcpRes.passed ? 'passed' : 'failed',
    durationMs: Date.now() - t8,
    reason: mcpRes.observedOutput,
    details: {
      protocolVersion: mcpRes.protocolVersion,
      toolCount: mcpRes.toolCount,
    },
  });

  // 9. Real host readiness snapshot (never mark missing host tools as passed!)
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

  // Explicitly record untested Windows 11 native EXE / NTFS rollback & GPU experiments as skipped (never passed)
  items.push({
    id: 'windows_exe_installer_rollback',
    label: 'Windows 11 Native Portable EXE, NSIS Installer & NTFS Atomic Rollback',
    status: 'skipped',
    reason: `Cannot be natively executed on ${process.platform}/${process.arch} host; Linux filesystem rollback simulation is verified separately above.`,
  });

  items.push({
    id: 'gpu_qwen_checkpoint_execution',
    label: 'Live GPU Inference & LoRA Training (Qwen3.5-0.8B / Qwen3.8-27B)',
    status: 'skipped',
    reason: `No dedicated CUDA/ROCm GPU runtime attached on ${process.platform}/${process.arch} container; deterministic CPU matrix/NF4/FWSP math and 14-component VRAM profiling are verified separately.`,
  });

  const summary = {
    passed: items.filter((i) => i.status === 'passed').length,
    failed: items.filter((i) => i.status === 'failed').length,
    skipped: items.filter((i) => i.status === 'skipped').length,
    total: items.length,
  };

  const report = {
    schema: 'rea.milestone2_verification_log.v2',
    runId,
    gitCommitSha,
    gitDirty,
    lockfileSha256,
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
    persistedArtifacts,
    items,
  };

  const reportPath = path.join(workDir, 'verification-report.json');
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(
    JSON.stringify(
      {
        reportPath,
        runId,
        gitCommitSha,
        persistedArtifactsCount: persistedArtifacts.length,
        summary,
        hostReadinessScore: report.hostReadinessScore,
      },
      null,
      2
    )
  );

  if (summary.failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
