import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  applyOrthGateProjection,
  auditSplitContamination,
  computeCharTrigramJaccard,
  computeDoubleQuantizationOverhead,
  computeQwen38HeterogeneousLoraParams,
  computeQwen38MemoryBudget,
  computeWeightBenchScore,
  DETTMERS_NF4_CODEBOOK,
  QWEN35_08B_VERIFIED_CHECKPOINTS,
  QWEN38_27B_ARCHITECTURE,
  RSI_CANDIDATE_RULES,
  RSI_DEV_SAMPLES,
  RSI_VALIDATION_SAMPLES,
  runBoundedRsiSelection,
  runDeterministicLoraNf4Bench,
  runFwspDeterministicBaselines,
  SCIENTIFIC_CLAIM_LADDER,
} from './weight-space-lab';

test('7-tier scientific claim ladder is ordered and includes exact Dettmers NF4 codebook with 0.0', () => {
  assert.equal(SCIENTIFIC_CLAIM_LADDER.length, 7);
  assert.equal(DETTMERS_NF4_CODEBOOK.length, 16);
  assert.equal(DETTMERS_NF4_CODEBOOK[0], -1.0);
  assert.equal(DETTMERS_NF4_CODEBOOK[7], 0.0);
  assert.equal(DETTMERS_NF4_CODEBOOK[15], 1.0);
  const dq = computeDoubleQuantizationOverhead(64, 256);
  assert.ok(
    dq.doubleQuantConstantsBitsPerParam < 0.14 && dq.doubleQuantConstantsBitsPerParam > 0.12
  );
  assert.equal(dq.singleQuantConstantsBitsPerParam, 0.5);
});

test('deterministic LoRA + NF4 simulation computes exact B*A merge and labels NF4_SIMULATION', () => {
  const W0 = [
    [0.5, -0.25, 0.1, 0.75],
    [-0.4, 0.8, -0.6, 0.2],
    [0.15, -0.9, 0.35, -0.1],
    [0.65, 0.0, -0.45, 0.55],
  ];
  const B = [
    [0.2, -0.1],
    [0.1, 0.3],
    [-0.2, 0.15],
    [0.05, -0.25],
  ];
  const A = [
    [0.4, -0.2, 0.1, 0.3],
    [-0.1, 0.5, -0.3, 0.2],
  ];
  const res = runDeterministicLoraNf4Bench({ W0, B, A, alpha: 4, blockSize: 16 });
  assert.equal(res.epistemicTag, 'NF4_SIMULATION');
  assert.equal(res.claimTier, 'weight_modification');
  assert.ok(res.frobeniusNormDeltaW > 0);
  assert.ok(res.nf4QuantizationMse >= 0 && res.nf4QuantizationMse < 0.05);
  assert.ok(res.nf4SignalToNoiseDb > 10);
});

test('FWSP O1-O4 deterministic baselines & OrthGate orthogonal projection preserve subspace (Q^T d ≈ 0)', () => {
  const results = runFwspDeterministicBaselines();
  assert.equal(results.length, 4);
  for (const r of results) {
    assert.ok(r.residualKeepProjectionNorm < 1e-9, `OrthGate residual too large for ${r.operatorId}`);
    assert.equal(r.protectedSubspacePreserved, true);
  }
  const { projectedDelta, residualKeepProjectionNorm } = applyOrthGateProjection(
    [1, 2, 3],
    [[1, 0, 0]]
  );
  assert.ok(Math.abs(projectedDelta[0]) < 1e-12);
  assert.ok(Math.abs(projectedDelta[1] - 2) < 1e-12);
  assert.ok(residualKeepProjectionNorm < 1e-12);
});

test('WeightBench composite score penalizes collateral damage and Qwen3.5-0.8B checkpoints are pinned', () => {
  const cleanScore = computeWeightBenchScore({
    positiveGain: 0.9,
    collateralDamage: 0.0,
    editFraction: 0.01,
    evalCallsUsed: 20,
    evalBudget: 100,
  });
  const damagedScore = computeWeightBenchScore({
    positiveGain: 0.9,
    collateralDamage: 0.4,
    editFraction: 0.01,
    evalCallsUsed: 20,
    evalBudget: 100,
  });
  assert.ok(cleanScore > damagedScore);
  assert.equal(QWEN35_08B_VERIFIED_CHECKPOINTS.baseRepo, 'Qwen/Qwen3.5-0.8B');
  assert.equal(
    QWEN35_08B_VERIFIED_CHECKPOINTS.editedRepo,
    'RikiyaT/Qwen3.5-0.8B-weight-space-programming'
  );
});

test('Qwen3.8-27B verified 64-layer hybrid architecture (48 DeltaNet + 16 Full) & 14-component memory profiler', () => {
  assert.equal(QWEN38_27B_ARCHITECTURE.totalLayers, 64);
  assert.equal(QWEN38_27B_ARCHITECTURE.linearAttentionLayers, 48);
  assert.equal(QWEN38_27B_ARCHITECTURE.fullAttentionLayers, 16);
  assert.equal(QWEN38_27B_ARCHITECTURE.kvHeads, 4);
  assert.equal(QWEN38_27B_ARCHITECTURE.headDim, 256);
  assert.equal(QWEN38_27B_ARCHITECTURE.maxPositionEmbeddings, 262_144);

  const loraR16 = computeQwen38HeterogeneousLoraParams(16);
  assert.ok(loraR16 > 50_000_000);

  const memInf = computeQwen38MemoryBudget({
    profile: 'inference',
    quantBits: 4,
    contextLength: 8192,
    batchSize: 1,
    loraRank: 16,
    includeVisionStack: false,
    pagedOptimizerOffloadPct: 0,
    gradientCheckpointing: true,
  });
  const memTrain = computeQwen38MemoryBudget({
    profile: 'training',
    quantBits: 4,
    contextLength: 8192,
    batchSize: 1,
    loraRank: 16,
    includeVisionStack: false,
    pagedOptimizerOffloadPct: 0,
    gradientCheckpointing: true,
  });
  assert.equal(memInf.components.length, 14);
  assert.ok(memTrain.totalEstimatedGpuGb > memInf.totalEstimatedGpuGb);
  assert.equal(memInf.epistemicTag, 'ANALYTICAL_VRAM_BUDGET_ESTIMATE');
});

test('M2.5D bounded static-rule RSI enforces split contamination checks and passes isolated Final Test subprocess', () => {
  const contam = auditSplitContamination(RSI_DEV_SAMPLES, RSI_VALIDATION_SAMPLES);
  assert.equal(contam.clean, true);
  assert.equal(computeCharTrigramJaccard('abcdef', 'abcdef'), 1);

  const rsi = runBoundedRsiSelection(0.05);
  assert.equal(rsi.contaminationReport.clean, true);
  assert.ok(rsi.selectedCandidateId);
  const selected = RSI_CANDIDATE_RULES.find((c) => c.id === rsi.selectedCandidateId);
  assert.ok(selected);
  assert.ok(
    rsi.candidateEvaluations.some((c) => c.decision.startsWith('REJECTED')),
    'At least one candidate should be rejected for regression or insufficient gain'
  );

  const proc = spawnSync(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['tsx', 'scripts/rsi-final-evaluator.ts', '--candidate-json', JSON.stringify(selected)],
    {
      cwd: process.cwd(),
      encoding: 'utf8',
      shell: false,
      timeout: 30_000,
    }
  );
  assert.equal(proc.status, 0, `Isolated evaluator failed: ${proc.stderr}`);
  const parsed = JSON.parse(proc.stdout) as {
    schema: string;
    ok: boolean;
    contaminationClean: boolean;
    baselineRegressions: number;
    improved: boolean;
  };
  assert.equal(parsed.schema, 'rea.rsi_isolated_final_eval.v1');
  assert.equal(parsed.ok, true);
  assert.equal(parsed.contaminationClean, true);
  assert.equal(parsed.baselineRegressions, 0);
  assert.equal(parsed.improved, true);
});
