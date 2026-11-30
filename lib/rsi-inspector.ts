/**
 * Frozen-Holdout Inspector Rule & Qwen Frozen-Decoding RSI Engine (lib/rsi-inspector.ts).
 *
 * Encapsulates:
 * 1. The 7-Tier Scientific Claim Ladder (Tier 1 Weight Modification -> Tier 7 Recursive Improvement).
 * 2. Qwen3.5-0.8B & Qwen3.8-27B Frozen Decoding Contract and WeightBench (S_WB) Control Matrix.
 * 3. Frozen-Holdout Inspector Rule RSI data structures, immutable frozen baseline state,
 *    3-way split contamination auditor (exact SHA-256, family-aware, and character 3-gram Jaccard),
 *    and bounded static-rule candidate selector with pre-compiled regex caching.
 *
 * Final Test samples are NEVER stored in this module; they reside exclusively in the isolated
 * subprocess evaluator (`scripts/rsi-final-evaluator.ts`) to prevent test-set leakage.
 */

import { sha256Utf8 } from './sha256';

// ============================================================================
// 1. 7-Tier Scientific Claim Ladder
// ============================================================================

export type ScientificClaimTier =
  | 'weight_modification'
  | 'behavioral_modification'
  | 'task_improvement'
  | 'generalization'
  | 'capability_retention'
  | 'mechanistic_understanding'
  | 'recursive_improvement';

export const SCIENTIFIC_CLAIM_LADDER: {
  tier: number;
  id: ScientificClaimTier;
  label: string;
  requiredEvidence: string;
}[] = [
  {
    tier: 1,
    id: 'weight_modification',
    label: 'Tier 1: Weight Modification',
    requiredEvidence: 'Verified tensor diff / SHA-256 delta confirming targeted parameters changed.',
  },
  {
    tier: 2,
    id: 'behavioral_modification',
    label: 'Tier 2: Behavioral Modification',
    requiredEvidence: 'Measured output distribution, token-length, or termination change under frozen decoding.',
  },
  {
    tier: 3,
    id: 'task_improvement',
    label: 'Tier 3: Task Improvement',
    requiredEvidence: 'Statistically tracked target-task accuracy gain over unmodified baseline.',
  },
  {
    tier: 4,
    id: 'generalization',
    label: 'Tier 4: Generalization',
    requiredEvidence: 'Transfer to unseen prompt wording, difficulty regimes, or held-out task variants.',
  },
  {
    tier: 5,
    id: 'capability_retention',
    label: 'Tier 5: Capability Retention',
    requiredEvidence: 'Bounded off-target collateral damage D_col across non-target benchmarks (WeightBench S_WB).',
  },
  {
    tier: 6,
    id: 'mechanistic_understanding',
    label: 'Tier 6: Mechanistic Understanding',
    requiredEvidence: 'Outperforms matched-budget random search, shuffled-delta permutation, and deterministic FWSP controls.',
  },
  {
    tier: 7,
    id: 'recursive_improvement',
    label: 'Tier 7: Recursive Improvement',
    requiredEvidence: 'Repeated rounds achieve verified positive improvement on evaluator-isolated final test spot-checks (no cherry-picking).',
  },
];

// ============================================================================
// 2. Qwen Frozen-Decoding Contract & WeightBench Control Matrix
// ============================================================================

export interface DecodingContract {
  readonly temperature: number;
  readonly topP: number;
  readonly thinkingMode: 'enabled' | 'disabled';
  readonly maxTokenBudget: number;
  readonly seed: number;
}

export const FROZEN_GREEDY_DECODING_CONTRACT: DecodingContract = Object.freeze({
  temperature: 0.0,
  topP: 1.0,
  thinkingMode: 'disabled',
  maxTokenBudget: 2048,
  seed: 42,
});

export interface WeightBenchCompositeInput {
  /** Normalized positive target task gain S^+ in [0, 1]. */
  positiveGain: number;
  /** Off-target collateral damage D_col >= 0 (e.g. drop on control tasks). */
  collateralDamage: number;
  /** Fraction of weights edited u_edit in [0, 1]. */
  editFraction: number;
  /** Evaluation budget consumed E. */
  evalCallsUsed: number;
  /** Evaluation budget limit E_budget. */
  evalBudget: number;
  alpha?: number;
  kappa?: number;
  beta?: number;
}

/**
 * WeightBench composite score from Marasini, Khadka & Rahimi (arXiv:2611.18553v1):
 * S_WB = S^+ * exp(-alpha * D_col) * (1 - kappa * u_edit) * (1 - beta * E / E_budget).
 */
export function computeWeightBenchScore(input: WeightBenchCompositeInput): number {
  const alpha = input.alpha ?? 2.0;
  const kappa = input.kappa ?? 0.5;
  const beta = input.beta ?? 0.2;
  const budgetRatio = input.evalBudget > 0 ? Math.min(1, input.evalCallsUsed / input.evalBudget) : 1;
  const score =
    Math.max(0, input.positiveGain) *
    Math.exp(-alpha * Math.max(0, input.collateralDamage)) *
    Math.max(0, 1 - kappa * Math.max(0, Math.min(1, input.editFraction))) *
    Math.max(0, 1 - beta * budgetRatio);
  return Number(score.toFixed(6));
}

export interface Qwen35BaselineComparisonEntry {
  id: string;
  armLabel: string;
  armKind:
    | 'base_model'
    | 'wsp_edited_checkpoint'
    | 'lora_finetuned_control'
    | 'matched_budget_random_control'
    | 'shuffled_delta_control';
  checkpointRepo: string;
  checkpointRevision: string;
  provenanceSource: string;
  claimTierSupported: ScientificClaimTier;
  decodingContract: DecodingContract;
  targetTaskAccuracyPct: number;
  offTargetRetentionPct: number;
  collateralDamageDcol: number;
  truncatedResponsesPct: number;
  weightsModifiedCount: number;
  weightBenchScore: number;
  notes: string;
}

export const QWEN35_08B_VERIFIED_CHECKPOINTS = Object.freeze({
  baseRepo: 'Qwen/Qwen3.5-0.8B',
  baseRevision: '2fc06364715b967f1860aea9cf38778875588b17',
  editedRepo: 'RikiyaT/Qwen3.5-0.8B-weight-space-programming',
  editedRevision: 'd1671a178705bcab7644806d23c535517f35723b',
  editedTensors: ['model.layers.15.mlp.down_proj.weight', 'model.layers.19.mlp.down_proj.weight'] as const,
  modifiedBf16Values: 130_188,
});

export const QWEN35_PUBLISHED_CONTROL_MATRIX: Qwen35BaselineComparisonEntry[] = [
  {
    id: 'qwen35_base_frozen',
    armLabel: 'Base Qwen3.5-0.8B (Unmodified)',
    armKind: 'base_model',
    checkpointRepo: QWEN35_08B_VERIFIED_CHECKPOINTS.baseRepo,
    checkpointRevision: QWEN35_08B_VERIFIED_CHECKPOINTS.baseRevision,
    provenanceSource: 'Published Reference (Yang et al., arXiv:2611.27089v1 §3.1)',
    claimTierSupported: 'behavioral_modification',
    decodingContract: FROZEN_GREEDY_DECODING_CONTRACT,
    targetTaskAccuracyPct: 48.0,
    offTargetRetentionPct: 94.0,
    collateralDamageDcol: 0.0,
    truncatedResponsesPct: 0.0,
    weightsModifiedCount: 0,
    weightBenchScore: computeWeightBenchScore({
      positiveGain: 0.0,
      collateralDamage: 0.0,
      editFraction: 0.0,
      evalCallsUsed: 1,
      evalBudget: 100,
    }),
    notes: 'Reference unmodified baseline under deterministic greedy decoding.',
  },
  {
    id: 'qwen35_p50c_wsp',
    armLabel: 'RikiyaT WSP Edited (p50c · 2 MLP Tensors)',
    armKind: 'wsp_edited_checkpoint',
    checkpointRepo: QWEN35_08B_VERIFIED_CHECKPOINTS.editedRepo,
    checkpointRevision: QWEN35_08B_VERIFIED_CHECKPOINTS.editedRevision,
    provenanceSource: 'Published Reference (Takehi et al. / Yang et al., arXiv:2611.27089v1)',
    claimTierSupported: 'capability_retention',
    decodingContract: FROZEN_GREEDY_DECODING_CONTRACT,
    targetTaskAccuracyPct: 76.0,
    offTargetRetentionPct: 92.0,
    collateralDamageDcol: 0.02,
    truncatedResponsesPct: 0.0,
    weightsModifiedCount: 130_188,
    weightBenchScore: computeWeightBenchScore({
      positiveGain: 0.28,
      collateralDamage: 0.02,
      editFraction: 130_188 / 800_000_000,
      evalCallsUsed: 50,
      evalBudget: 100,
    }),
    notes: 'Modifies exactly 130,188 BF16 values across layers.15 and layers.19 mlp.down_proj while preserving 92-94% off-target distance tasks.',
  },
  {
    id: 'qwen35_lora_control',
    armLabel: 'LoRA Fine-Tuned Control (Template Intrusion Risk)',
    armKind: 'lora_finetuned_control',
    checkpointRepo: QWEN35_08B_VERIFIED_CHECKPOINTS.baseRepo,
    checkpointRevision: QWEN35_08B_VERIFIED_CHECKPOINTS.baseRevision,
    provenanceSource: 'Published Control (Yang et al., arXiv:2611.27089v1)',
    claimTierSupported: 'task_improvement',
    decodingContract: FROZEN_GREEDY_DECODING_CONTRACT,
    targetTaskAccuracyPct: 84.0,
    offTargetRetentionPct: 2.0,
    collateralDamageDcol: 0.92,
    truncatedResponsesPct: 0.0,
    weightsModifiedCount: 4_194_304,
    weightBenchScore: computeWeightBenchScore({
      positiveGain: 0.36,
      collateralDamage: 0.92,
      editFraction: 4_194_304 / 800_000_000,
      evalCallsUsed: 50,
      evalBudget: 100,
    }),
    notes: 'Demonstrates high target accuracy but severe off-target collateral collapse (94% -> 0-2%) due to template intrusion, penalized heavily by S_WB.',
  },
  {
    id: 'qwen35_random_control',
    armLabel: 'Matched-Budget Random Search Control (Self-WSP Check)',
    armKind: 'matched_budget_random_control',
    checkpointRepo: QWEN35_08B_VERIFIED_CHECKPOINTS.baseRepo,
    checkpointRevision: QWEN35_08B_VERIFIED_CHECKPOINTS.baseRevision,
    provenanceSource: 'Control Mandate (Ling et al., arXiv:2611.28833v1)',
    claimTierSupported: 'behavioral_modification',
    decodingContract: FROZEN_GREEDY_DECODING_CONTRACT,
    targetTaskAccuracyPct: 32.8,
    offTargetRetentionPct: 91.5,
    collateralDamageDcol: 0.025,
    truncatedResponsesPct: 0.0,
    weightsModifiedCount: 130_188,
    weightBenchScore: computeWeightBenchScore({
      positiveGain: 0.0,
      collateralDamage: 0.025,
      editFraction: 130_188 / 800_000_000,
      evalCallsUsed: 50,
      evalBudget: 100,
    }),
    notes: 'Required null control: Ling et al. showed random search matched Self-WSP (32.8% vs 31.9%) on shuffled GSM8K. Candidate edits MUST beat this control to claim Tier 6.',
  },
];

// ============================================================================
// 3. Frozen-Holdout Inspector Rule RSI Data Structures & Contamination Auditor
// ============================================================================

export interface RsiSampleCase {
  id: string;
  family: string;
  split: 'dev' | 'validation' | 'final_test';
  codeSnippet: string;
  expectedSuspicious: boolean;
}

export interface RsiRuleCandidate {
  id: string;
  name: string;
  description: string;
  patterns: string[];
  minMatches: number;
}

export interface ContaminationCheckReport {
  exactSha256OverlapCount: number;
  familyOverlapCount: number;
  nearDuplicateOverlapCount: number;
  nearDuplicateThreshold: number;
  clean: boolean;
  details: string[];
}

export interface RsiCandidateEvaluation {
  candidateId: string;
  candidateName: string;
  devF1: number;
  validationF1: number;
  validationPrecision: number;
  validationRecall: number;
  baselineRegressionCount: number;
  durationMs: number;
  decision:
    | 'ACCEPTED_FOR_FINAL_TEST'
    | 'REJECTED_REGRESSION'
    | 'REJECTED_INSUFFICIENT_IMPROVEMENT'
    | 'REJECTED_INVALID_RULE';
  reason: string;
}

export interface RsiExperimentSummary {
  schema: 'rea.rsi_bounded_experiment.v1';
  claimTierAttempted: 'task_improvement';
  preRegisteredPositiveDeltaThreshold: number;
  contaminationReport: ContaminationCheckReport;
  baselineValidationF1: number;
  candidateEvaluations: RsiCandidateEvaluation[];
  selectedCandidateId: string | null;
  /** Final test score is populated ONLY by the isolated external evaluator process (`scripts/rsi-final-evaluator.ts`). */
  finalTestEvaluatedByIsolatedProcess: boolean;
  finalTestF1: number | null;
  finalTestBaselineF1: number | null;
  finalTestImproved: boolean | null;
  splitDigests: {
    devSha256: string;
    validationSha256: string;
  };
}

export interface FrozenHoldoutRsiState {
  schema: 'rea.frozen_holdout_rsi_state.v1';
  decodingContract: DecodingContract;
  qwen35Checkpoints: typeof QWEN35_08B_VERIFIED_CHECKPOINTS;
  qwen38TargetModel: {
    modelId: 'Qwen/Qwen3.8-27B';
    verifiedConfigRevision: '37561816';
    linearAttentionLayers: 48;
    fullAttentionLayers: 16;
  };
  frozenBaselineRule: RsiRuleCandidate;
  frozenBaselineSha256: string;
  devSplit: readonly RsiSampleCase[];
  validationHoldoutSplit: readonly RsiSampleCase[];
  splitDigests: {
    devSha256: string;
    validationSha256: string;
    qwenControlMatrixSha256: string;
  };
  contaminationReport: ContaminationCheckReport;
  experimentSummary: RsiExperimentSummary;
}

/**
 * Character 3-gram Jaccard similarity for near-duplicate contamination screening across splits.
 */
export function computeCharTrigramJaccard(a: string, b: string): number {
  const normA = a.toLowerCase().replace(/\s+/g, ' ').trim();
  const normB = b.toLowerCase().replace(/\s+/g, ' ').trim();
  const grams = (s: string): Set<string> => {
    const out = new Set<string>();
    if (s.length < 3) {
      out.add(s);
      return out;
    }
    for (let i = 0; i <= s.length - 3; i++) {
      out.add(s.slice(i, i + 3));
    }
    return out;
  };
  const setA = grams(normA);
  const setB = grams(normB);
  let inter = 0;
  for (const g of setA) {
    if (setB.has(g)) inter++;
  }
  const union = setA.size + setB.size - inter;
  return union === 0 ? 1 : inter / union;
}

/**
 * Verifies zero exact SHA-256 overlap, zero family overlap, and zero near-duplicate overlap
 * between Dev, Validation, and (when audited by the evaluator) Final Test sets.
 */
export function auditSplitContamination(
  leftSamples: readonly RsiSampleCase[],
  rightSamples: readonly RsiSampleCase[],
  nearDuplicateThreshold = 0.72
): ContaminationCheckReport {
  let exactOverlap = 0;
  let familyOverlap = 0;
  let nearDupOverlap = 0;
  const details: string[] = [];

  const leftHashes = new Set(leftSamples.map((s) => sha256Utf8(s.codeSnippet)));
  const leftFamilies = new Set(leftSamples.map((s) => s.family));

  for (const r of rightSamples) {
    const h = sha256Utf8(r.codeSnippet);
    if (leftHashes.has(h)) {
      exactOverlap++;
      details.push(`Exact SHA-256 duplicate detected on sample ${r.id}.`);
    }
    if (leftFamilies.has(r.family)) {
      familyOverlap++;
      details.push(`Family leakage detected: family "${r.family}" appears across splits (${r.id}).`);
    }
    for (const l of leftSamples) {
      const sim = computeCharTrigramJaccard(l.codeSnippet, r.codeSnippet);
      if (sim >= nearDuplicateThreshold) {
        nearDupOverlap++;
        details.push(
          `Near-duplicate leakage (${(sim * 100).toFixed(1)}% trigram Jaccard): ${l.id} <-> ${r.id}.`
        );
      }
    }
  }

  return {
    exactSha256OverlapCount: exactOverlap,
    familyOverlapCount: familyOverlap,
    nearDuplicateOverlapCount: nearDupOverlap,
    nearDuplicateThreshold,
    clean: exactOverlap === 0 && familyOverlap === 0 && nearDupOverlap === 0,
    details,
  };
}

/**
 * Dev and Validation sets visible to the candidate generator & iterative selector.
 * Final Test samples are NEVER stored in this client/generator module—they reside exclusively
 * in the separate evaluator process (`scripts/rsi-final-evaluator.ts`).
 */
export const RSI_DEV_SAMPLES: readonly RsiSampleCase[] = Object.freeze([
  {
    id: 'dev_01',
    family: 'fam_eval_obf',
    split: 'dev',
    codeSnippet: 'const fn = eval(atob("YWxlcnQoMSk="));',
    expectedSuspicious: true,
  },
  {
    id: 'dev_02',
    family: 'fam_electron_unsafe',
    split: 'dev',
    codeSnippet: 'new BrowserWindow({ webPreferences: { nodeIntegration: true } });',
    expectedSuspicious: true,
  },
  {
    id: 'dev_03',
    family: 'fam_child_proc',
    split: 'dev',
    codeSnippet: 'child_process.execSync(userCmd, { shell: true });',
    expectedSuspicious: true,
  },
  {
    id: 'dev_04',
    family: 'fam_benign_ui',
    split: 'dev',
    codeSnippet: 'export function formatDate(ts) { return new Date(ts).toISOString(); }',
    expectedSuspicious: false,
  },
  {
    id: 'dev_05',
    family: 'fam_benign_math',
    split: 'dev',
    codeSnippet: 'export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));',
    expectedSuspicious: false,
  },
]);

export const RSI_VALIDATION_SAMPLES: readonly RsiSampleCase[] = Object.freeze([
  {
    id: 'val_01',
    family: 'fam_func_ctor',
    split: 'validation',
    codeSnippet: 'const loader = new Function("return process.env.SECRET_TOKEN");',
    expectedSuspicious: true,
  },
  {
    id: 'val_02',
    family: 'fam_context_iso_off',
    split: 'validation',
    codeSnippet: 'createWin({ webPreferences: { contextIsolation: false, webSecurity: false } });',
    expectedSuspicious: true,
  },
  {
    id: 'val_03',
    family: 'fam_hex_exec',
    split: 'validation',
    codeSnippet: 'const payload = Buffer.from("65786563", "hex").toString(); eval(payload);',
    expectedSuspicious: true,
  },
  {
    id: 'val_04',
    family: 'fam_benign_json',
    split: 'validation',
    codeSnippet: 'function parseConfig(raw) { return JSON.parse(raw); }',
    expectedSuspicious: false,
  },
  {
    id: 'val_05',
    family: 'fam_benign_arr',
    split: 'validation',
    codeSnippet: 'const sum = items.reduce((acc, item) => acc + item.count, 0);',
    expectedSuspicious: false,
  },
]);

export const RSI_BASELINE_RULE: RsiRuleCandidate = Object.freeze({
  id: 'rule_v0_baseline',
  name: 'Baseline Static Inspector Rule (v0)',
  description: 'Detects raw eval() and nodeIntegration: true only.',
  patterns: ['\\beval\\s*\\(', 'nodeIntegration\\s*:\\s*true'],
  minMatches: 1,
});

export const RSI_CANDIDATE_RULES: readonly RsiRuleCandidate[] = Object.freeze([
  {
    id: 'rule_cand_overbroad',
    name: 'Candidate A (Overbroad Token Rule — Expected Rejection)',
    description: 'Flags any occurrence of `function` or `return` — causes false positives on benign code.',
    patterns: ['\\bfunction\\b', '\\breturn\\b'],
    minMatches: 1,
  },
  {
    id: 'rule_cand_noop',
    name: 'Candidate B (Zero-Gain Non-Regression — Expected Rejection)',
    description: 'Identical recall/precision to baseline; non-regression alone must NOT pass pre-registered improvement gate.',
    patterns: ['\\beval\\s*\\(', 'nodeIntegration\\s*:\\s*true'],
    minMatches: 1,
  },
  {
    id: 'rule_cand_structured_v1',
    name: 'Candidate C (Expanded Dynamic-Exec & Electron Isolation Rule)',
    description: 'Adds new Function(...), contextIsolation: false, webSecurity: false, and shell: true exec detection without false positives.',
    patterns: [
      '\\beval\\s*\\(',
      '\\bnew\\s+Function\\s*\\(',
      'nodeIntegration\\s*:\\s*true',
      'contextIsolation\\s*:\\s*false',
      'webSecurity\\s*:\\s*false',
      'shell\\s*:\\s*true',
    ],
    minMatches: 1,
  },
]);

const COMPILED_REGEX_CACHE = new Map<string, RegExp>();

function getCompiledRegex(pattern: string): RegExp {
  let compiled = COMPILED_REGEX_CACHE.get(pattern);
  if (!compiled) {
    compiled = new RegExp(pattern, 'i');
    COMPILED_REGEX_CACHE.set(pattern, compiled);
  }
  return compiled;
}

export function evaluateRuleOnSamples(
  rule: RsiRuleCandidate,
  samples: readonly RsiSampleCase[]
): { precision: number; recall: number; f1: number; predictions: boolean[] } {
  const regexes = rule.patterns.map((p) => getCompiledRegex(p));
  let tp = 0;
  let fp = 0;
  let fn = 0;
  const predictions: boolean[] = [];

  for (const s of samples) {
    let hits = 0;
    for (const rx of regexes) {
      if (rx.test(s.codeSnippet)) hits++;
    }
    const pred = hits >= rule.minMatches;
    predictions.push(pred);
    if (pred && s.expectedSuspicious) tp++;
    else if (pred && !s.expectedSuspicious) fp++;
    else if (!pred && s.expectedSuspicious) fn++;
  }

  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

  return {
    precision: Number(precision.toFixed(4)),
    recall: Number(recall.toFixed(4)),
    f1: Number(f1.toFixed(4)),
    predictions,
  };
}

const DEV_SPLIT_SHA256 = sha256Utf8(JSON.stringify(RSI_DEV_SAMPLES));
const VALIDATION_SPLIT_SHA256 = sha256Utf8(JSON.stringify(RSI_VALIDATION_SAMPLES));
const BASELINE_RULE_SHA256 = sha256Utf8(JSON.stringify(RSI_BASELINE_RULE));
const QWEN_CONTROL_MATRIX_SHA256 = sha256Utf8(JSON.stringify(QWEN35_PUBLISHED_CONTROL_MATRIX));
const CACHED_DEV_VAL_CONTAMINATION = auditSplitContamination(RSI_DEV_SAMPLES, RSI_VALIDATION_SAMPLES);

let cachedDefaultRsiSelection: RsiExperimentSummary | null = null;

/**
 * Executes bounded static-rule RSI candidate selection on Dev & Validation splits ONLY.
 * Requires strict positive improvement >= `minPositiveF1Delta` AND zero baseline regressions.
 * Logs ALL rejected candidates honestly. Final Test evaluation is intentionally omitted here
 * and runs exclusively inside the separate evaluator process.
 */
export function runBoundedRsiSelection(minPositiveF1Delta = 0.05): RsiExperimentSummary {
  if (minPositiveF1Delta === 0.05 && cachedDefaultRsiSelection) {
    return cachedDefaultRsiSelection;
  }

  const contaminationReport = CACHED_DEV_VAL_CONTAMINATION;
  const baseVal = evaluateRuleOnSamples(RSI_BASELINE_RULE, RSI_VALIDATION_SAMPLES);

  const candidateEvaluations: RsiCandidateEvaluation[] = [];
  let bestCandidateId: string | null = null;
  let bestValF1 = baseVal.f1;

  for (const cand of RSI_CANDIDATE_RULES) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    try {
      const devEval = evaluateRuleOnSamples(cand, RSI_DEV_SAMPLES);
      const valEval = evaluateRuleOnSamples(cand, RSI_VALIDATION_SAMPLES);
      const durationMs = Math.max(
        0.01,
        Number(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0).toFixed(3))
      );

      let regressions = 0;
      for (let i = 0; i < RSI_VALIDATION_SAMPLES.length; i++) {
        const expected = RSI_VALIDATION_SAMPLES[i].expectedSuspicious;
        const baseCorrect = baseVal.predictions[i] === expected;
        const candCorrect = valEval.predictions[i] === expected;
        if (baseCorrect && !candCorrect) regressions++;
      }

      const deltaF1 = valEval.f1 - baseVal.f1;
      let decision: RsiCandidateEvaluation['decision'];
      let reason: string;

      if (regressions > 0) {
        decision = 'REJECTED_REGRESSION';
        reason = `Caused ${regressions} regression(s) on baseline-passing validation cases (val F1=${valEval.f1}, precision=${valEval.precision}).`;
      } else if (deltaF1 < minPositiveF1Delta) {
        decision = 'REJECTED_INSUFFICIENT_IMPROVEMENT';
        reason = `Delta F1 (${deltaF1.toFixed(4)}) below pre-registered positive threshold (+${minPositiveF1Delta}); non-regression alone is not improvement.`;
      } else {
        decision = 'ACCEPTED_FOR_FINAL_TEST';
        reason = `Zero regressions and +${deltaF1.toFixed(4)} validation F1 gain (val F1=${valEval.f1}). Eligible for one-shot isolated Final Test evaluation.`;
        if (valEval.f1 > bestValF1) {
          bestValF1 = valEval.f1;
          bestCandidateId = cand.id;
        }
      }

      candidateEvaluations.push({
        candidateId: cand.id,
        candidateName: cand.name,
        devF1: devEval.f1,
        validationF1: valEval.f1,
        validationPrecision: valEval.precision,
        validationRecall: valEval.recall,
        baselineRegressionCount: regressions,
        durationMs,
        decision,
        reason,
      });
    } catch (err) {
      candidateEvaluations.push({
        candidateId: cand.id,
        candidateName: cand.name,
        devF1: 0,
        validationF1: 0,
        validationPrecision: 0,
        validationRecall: 0,
        baselineRegressionCount: RSI_VALIDATION_SAMPLES.length,
        durationMs: 0,
        decision: 'REJECTED_INVALID_RULE',
        reason: err instanceof Error ? err.message : 'Invalid rule syntax.',
      });
    }
  }

  const summary: RsiExperimentSummary = {
    schema: 'rea.rsi_bounded_experiment.v1',
    claimTierAttempted: 'task_improvement',
    preRegisteredPositiveDeltaThreshold: minPositiveF1Delta,
    contaminationReport,
    baselineValidationF1: baseVal.f1,
    candidateEvaluations,
    selectedCandidateId: bestCandidateId,
    finalTestEvaluatedByIsolatedProcess: false,
    finalTestF1: null,
    finalTestBaselineF1: null,
    finalTestImproved: null,
    splitDigests: {
      devSha256: DEV_SPLIT_SHA256,
      validationSha256: VALIDATION_SPLIT_SHA256,
    },
  };

  if (minPositiveF1Delta === 0.05) {
    cachedDefaultRsiSelection = summary;
  }

  return summary;
}

let cachedFrozenHoldoutState: FrozenHoldoutRsiState | null = null;

/**
 * Returns the complete immutable Frozen-Holdout Inspector Rule state for Qwen models
 * and static-rule RSI evaluation, including cryptographic split digests and contamination proof.
 */
export function getFrozenHoldoutRsiInspectorState(): FrozenHoldoutRsiState {
  if (cachedFrozenHoldoutState) {
    return cachedFrozenHoldoutState;
  }
  const experimentSummary = runBoundedRsiSelection(0.05);
  cachedFrozenHoldoutState = {
    schema: 'rea.frozen_holdout_rsi_state.v1',
    decodingContract: FROZEN_GREEDY_DECODING_CONTRACT,
    qwen35Checkpoints: QWEN35_08B_VERIFIED_CHECKPOINTS,
    qwen38TargetModel: {
      modelId: 'Qwen/Qwen3.8-27B',
      verifiedConfigRevision: '37561816',
      linearAttentionLayers: 48,
      fullAttentionLayers: 16,
    },
    frozenBaselineRule: RSI_BASELINE_RULE,
    frozenBaselineSha256: BASELINE_RULE_SHA256,
    devSplit: RSI_DEV_SAMPLES,
    validationHoldoutSplit: RSI_VALIDATION_SAMPLES,
    splitDigests: {
      devSha256: DEV_SPLIT_SHA256,
      validationSha256: VALIDATION_SPLIT_SHA256,
      qwenControlMatrixSha256: QWEN_CONTROL_MATRIX_SHA256,
    },
    contaminationReport: CACHED_DEV_VAL_CONTAMINATION,
    experimentSummary,
  };
  return cachedFrozenHoldoutState;
}
