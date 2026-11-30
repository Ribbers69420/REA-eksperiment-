import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FROZEN_GREEDY_DECODING_CONTRACT,
  QWEN35_08B_VERIFIED_CHECKPOINTS,
  QWEN35_PUBLISHED_CONTROL_MATRIX,
  RSI_BASELINE_RULE,
  RSI_CANDIDATE_RULES,
  RSI_DEV_SAMPLES,
  RSI_VALIDATION_SAMPLES,
  auditSplitContamination,
  computeCharTrigramJaccard,
  computeWeightBenchScore,
  evaluateRuleOnSamples,
  getFrozenHoldoutRsiInspectorState,
  runBoundedRsiSelection,
} from './rsi-inspector';

test('Frozen-Holdout RSI Inspector state maintains immutable baseline and clean dev/validation split isolation', () => {
  const state = getFrozenHoldoutRsiInspectorState();
  assert.equal(state.schema, 'rea.frozen_holdout_rsi_state.v1');
  assert.deepEqual(state.decodingContract, FROZEN_GREEDY_DECODING_CONTRACT);
  assert.equal(state.qwen35Checkpoints.baseRepo, 'Qwen/Qwen3.5-0.8B');
  assert.equal(state.qwen35Checkpoints.modifiedBf16Values, 130_188);
  assert.equal(state.qwen38TargetModel.modelId, 'Qwen/Qwen3.8-27B');
  assert.equal(state.qwen38TargetModel.linearAttentionLayers, 48);
  assert.equal(state.qwen38TargetModel.fullAttentionLayers, 16);

  assert.equal(state.frozenBaselineRule.id, RSI_BASELINE_RULE.id);
  assert.equal(state.frozenBaselineSha256.length, 64);
  assert.equal(state.splitDigests.devSha256.length, 64);
  assert.equal(state.splitDigests.validationSha256.length, 64);
  assert.notEqual(state.splitDigests.devSha256, state.splitDigests.validationSha256);

  assert.equal(state.contaminationReport.clean, true);
  assert.equal(state.contaminationReport.exactSha256OverlapCount, 0);
  assert.equal(state.contaminationReport.familyOverlapCount, 0);
  assert.equal(state.contaminationReport.nearDuplicateOverlapCount, 0);
});

test('Bounded RSI selection rejects overbroad and zero-gain rules while accepting positive non-regressing candidate', () => {
  const summary = runBoundedRsiSelection(0.05);
  assert.equal(summary.selectedCandidateId, 'rule_cand_structured_v1');
  assert.equal(summary.finalTestEvaluatedByIsolatedProcess, false);
  assert.equal(summary.finalTestF1, null);

  const overbroad = summary.candidateEvaluations.find((c) => c.candidateId === 'rule_cand_overbroad');
  const noop = summary.candidateEvaluations.find((c) => c.candidateId === 'rule_cand_noop');
  const structured = summary.candidateEvaluations.find((c) => c.candidateId === 'rule_cand_structured_v1');

  assert.equal(overbroad?.decision, 'REJECTED_REGRESSION');
  assert.equal(noop?.decision, 'REJECTED_INSUFFICIENT_IMPROVEMENT');
  assert.equal(structured?.decision, 'ACCEPTED_FOR_FINAL_TEST');
  assert.equal(structured?.baselineRegressionCount, 0);
  assert.ok((structured?.validationF1 ?? 0) > summary.baselineValidationF1);
});

test('auditSplitContamination detects exact, family, and near-duplicate leakage across splits', () => {
  const cleanReport = auditSplitContamination(RSI_DEV_SAMPLES, RSI_VALIDATION_SAMPLES);
  assert.equal(cleanReport.clean, true);

  const contaminatedSample = {
    ...RSI_DEV_SAMPLES[0],
    id: 'leaked_01',
    split: 'validation' as const,
  };
  const leakedReport = auditSplitContamination(RSI_DEV_SAMPLES, [contaminatedSample]);
  assert.equal(leakedReport.clean, false);
  assert.ok(leakedReport.exactSha256OverlapCount >= 1);
  assert.ok(leakedReport.familyOverlapCount >= 1);
  assert.equal(computeCharTrigramJaccard('eval(atob("abc"))', 'eval(atob("abc"))'), 1);
});

test('Qwen3.5-0.8B control matrix and WeightBench score penalize collateral damage accurately', () => {
  assert.equal(QWEN35_PUBLISHED_CONTROL_MATRIX.length, 4);
  const wspArm = QWEN35_PUBLISHED_CONTROL_MATRIX.find((a) => a.id === 'qwen35_p50c_wsp')!;
  const loraArm = QWEN35_PUBLISHED_CONTROL_MATRIX.find((a) => a.id === 'qwen35_lora_control')!;
  assert.ok(wspArm.weightBenchScore > loraArm.weightBenchScore);

  const evalRes = evaluateRuleOnSamples(RSI_CANDIDATE_RULES[2], RSI_VALIDATION_SAMPLES);
  assert.equal(evalRes.f1, 1);
  assert.equal(
    computeWeightBenchScore({
      positiveGain: 0,
      collateralDamage: 0,
      editFraction: 0,
      evalCallsUsed: 10,
      evalBudget: 100,
    }),
    0
  );
});
