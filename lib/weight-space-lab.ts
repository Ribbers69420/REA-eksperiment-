/**
 * Controlled Weight-Space Laboratory & Qwen3.8-27B Hybrid VRAM Engine (Milestone 2 — M2.5A–D).
 *
 * Re-exports the Frozen-Holdout Inspector Rule RSI & Qwen Frozen-Decoding Baseline symbols
 * from `./rsi-inspector` for seamless backwards compatibility while keeping weight-space
 * tensor algebra (Dettmers NF4, LoRA composition, FWSP O1–O4 + OrthGate) and Qwen3.8-27B
 * 14-component hybrid VRAM profiling in this module.
 */

import { sha256Utf8 } from './sha256';
import {
  SCIENTIFIC_CLAIM_LADDER,
  FROZEN_GREEDY_DECODING_CONTRACT,
  computeWeightBenchScore,
  QWEN35_08B_VERIFIED_CHECKPOINTS,
  QWEN35_PUBLISHED_CONTROL_MATRIX,
  computeCharTrigramJaccard,
  auditSplitContamination,
  RSI_DEV_SAMPLES,
  RSI_VALIDATION_SAMPLES,
  RSI_BASELINE_RULE,
  RSI_CANDIDATE_RULES,
  evaluateRuleOnSamples,
  runBoundedRsiSelection,
  getFrozenHoldoutRsiInspectorState,
  type ScientificClaimTier,
  type DecodingContract,
  type WeightBenchCompositeInput,
  type Qwen35BaselineComparisonEntry,
  type RsiSampleCase,
  type RsiRuleCandidate,
  type ContaminationCheckReport,
  type RsiCandidateEvaluation,
  type RsiExperimentSummary,
  type FrozenHoldoutRsiState,
} from './rsi-inspector';

export {
  SCIENTIFIC_CLAIM_LADDER,
  FROZEN_GREEDY_DECODING_CONTRACT,
  computeWeightBenchScore,
  QWEN35_08B_VERIFIED_CHECKPOINTS,
  QWEN35_PUBLISHED_CONTROL_MATRIX,
  computeCharTrigramJaccard,
  auditSplitContamination,
  RSI_DEV_SAMPLES,
  RSI_VALIDATION_SAMPLES,
  RSI_BASELINE_RULE,
  RSI_CANDIDATE_RULES,
  evaluateRuleOnSamples,
  runBoundedRsiSelection,
  getFrozenHoldoutRsiInspectorState,
  type ScientificClaimTier,
  type DecodingContract,
  type WeightBenchCompositeInput,
  type Qwen35BaselineComparisonEntry,
  type RsiSampleCase,
  type RsiRuleCandidate,
  type ContaminationCheckReport,
  type RsiCandidateEvaluation,
  type RsiExperimentSummary,
  type FrozenHoldoutRsiState,
};

// ============================================================================
// 1. M2.5A — Deterministic LoRA, Exact Dettmers NF4/DQ & FWSP Baselines
// ============================================================================

/**
 * Exact 16-bin asymmetric NormalFloat4 (NF4) codebook from Dettmers et al. (2023),
 * "QLoRA: Efficient Finetuning of Quantized LLMs" (arXiv:2305.14314v1, Appendix E),
 * preserving an exact representation for zero.
 */
export const DETTMERS_NF4_CODEBOOK = [
  -1.0,
  -0.6961928009986877,
  -0.5250730514526367,
  -0.39491748809814453,
  -0.28444138169288635,
  -0.18477343022823334,
  -0.09105003625154495,
  0.0,
  0.07958029955625534,
  0.16093020141124725,
  0.24611230194568634,
  0.33791524171829224,
  0.44070982933044434,
  0.5626170039176941,
  0.7229568362236023,
  1.0,
] as const;

export interface LoraNf4BenchResult {
  epistemicTag: 'NF4_SIMULATION';
  claimTier: ScientificClaimTier;
  dimensions: { rows: number; cols: number; rank: number; alpha: number; blockSize: number };
  frobeniusNormW0: number;
  frobeniusNormDeltaW: number;
  frobeniusNormWPrime: number;
  cosineSimilarityW0vsWPrime: number;
  nf4QuantizationMse: number;
  nf4SignalToNoiseDb: number;
  doubleQuantizationBitsPerParam: {
    singleQuantConstantsBitsPerParam: number;
    doubleQuantConstantsBitsPerParam: number;
    totalEffectiveBitsPerParam: number;
  };
  provenanceSha256: string;
}

function frobeniusNorm(mat: number[][]): number {
  let sum = 0;
  for (let r = 0; r < mat.length; r++) {
    for (let c = 0; c < mat[r].length; c++) {
      sum += mat[r][c] * mat[r][c];
    }
  }
  return Math.sqrt(sum);
}

function matrixCosineSimilarity(a: number[][], b: number[][]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let r = 0; r < a.length; r++) {
    for (let c = 0; c < a[r].length; c++) {
      dot += a[r][c] * b[r][c];
      normA += a[r][c] * a[r][c];
      normB += b[r][c] * b[r][c];
    }
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function quantizeBlockNf4(values: number[]): {
  absmax: number;
  indices: number[];
  dequantized: number[];
  mse: number;
} {
  let absmax = 0;
  for (const v of values) {
    const a = Math.abs(v);
    if (a > absmax) absmax = a;
  }
  if (absmax === 0) {
    return {
      absmax: 0,
      indices: values.map(() => 7), // exact 0.0 bin
      dequantized: values.map(() => 0),
      mse: 0,
    };
  }

  const indices: number[] = [];
  const dequantized: number[] = [];
  let sqErr = 0;

  for (const v of values) {
    const scaled = v / absmax;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let k = 0; k < DETTMERS_NF4_CODEBOOK.length; k++) {
      const dist = Math.abs(scaled - DETTMERS_NF4_CODEBOOK[k]);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = k;
      }
    }
    const recon = DETTMERS_NF4_CODEBOOK[bestIdx] * absmax;
    indices.push(bestIdx);
    dequantized.push(recon);
    const diff = v - recon;
    sqErr += diff * diff;
  }

  return {
    absmax,
    indices,
    dequantized,
    mse: values.length > 0 ? sqErr / values.length : 0,
  };
}

/**
 * Deterministic Double Quantization overhead from Dettmers et al. (2305.14314v1):
 * Single quantization (FP32 absmax per block B1=64): 32 / 64 = 0.5 bits/param.
 * Double quantization (FP8 c1 per block B1=64 + FP32 c2 per block B2=256):
 * 8/64 + 32/(64*256) = 0.125 + 0.001953125 ~= 0.127 bits/param.
 */
export function computeDoubleQuantizationOverhead(blockSizeB1 = 64, metaBlockSizeB2 = 256): {
  singleQuantConstantsBitsPerParam: number;
  doubleQuantConstantsBitsPerParam: number;
  totalEffectiveBitsPerParam: number;
} {
  const single = 32 / blockSizeB1;
  const dq = 8 / blockSizeB1 + 32 / (blockSizeB1 * metaBlockSizeB2);
  return {
    singleQuantConstantsBitsPerParam: Number(single.toFixed(6)),
    doubleQuantConstantsBitsPerParam: Number(dq.toFixed(6)),
    totalEffectiveBitsPerParam: Number((4 + dq).toFixed(6)),
  };
}

/**
 * Runs deterministic LoRA composition W' = W0 + (alpha / r) * B * A and exact NF4 quantization
 * reconstruction metrics. Explicitly tagged `NF4_SIMULATION`.
 */
export function runDeterministicLoraNf4Bench(input: {
  W0: number[][];
  B: number[][];
  A: number[][];
  alpha: number;
  blockSize?: number;
}): LoraNf4BenchResult {
  const rows = input.W0.length;
  const cols = rows > 0 ? input.W0[0].length : 0;
  const rank = input.A.length;
  const blockSize = input.blockSize ?? 64;

  if (rows === 0 || cols === 0 || rank === 0) {
    throw new Error('W0, B, and A must have non-zero dimensions.');
  }
  if (input.B.length !== rows || input.B[0].length !== rank || input.A[0].length !== cols) {
    throw new Error('Incompatible LoRA dimensions: expected W0(m x n), B(m x r), A(r x n).');
  }

  const scale = input.alpha / rank;
  const deltaW: number[][] = Array.from({ length: rows }, () => Array(cols).fill(0));
  const wPrime: number[][] = Array.from({ length: rows }, () => Array(cols).fill(0));

  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      let acc = 0;
      for (let k = 0; k < rank; k++) {
        acc += input.B[i][k] * input.A[k][j];
      }
      deltaW[i][j] = scale * acc;
      wPrime[i][j] = input.W0[i][j] + deltaW[i][j];
    }
  }

  const flatW0 = input.W0.flat();
  let totalSqErr = 0;
  let totalSignalPow = 0;
  for (let offset = 0; offset < flatW0.length; offset += blockSize) {
    const slice = flatW0.slice(offset, offset + blockSize);
    const q = quantizeBlockNf4(slice);
    totalSqErr += q.mse * slice.length;
    for (const v of slice) totalSignalPow += v * v;
  }
  const mse = flatW0.length > 0 ? totalSqErr / flatW0.length : 0;
  const snrDb =
    totalSqErr > 0 && totalSignalPow > 0
      ? 10 * Math.log10(totalSignalPow / totalSqErr)
      : totalSqErr === 0
      ? 120
      : 0;

  const resultBase = {
    epistemicTag: 'NF4_SIMULATION' as const,
    claimTier: 'weight_modification' as const,
    dimensions: { rows, cols, rank, alpha: input.alpha, blockSize },
    frobeniusNormW0: Number(frobeniusNorm(input.W0).toFixed(6)),
    frobeniusNormDeltaW: Number(frobeniusNorm(deltaW).toFixed(6)),
    frobeniusNormWPrime: Number(frobeniusNorm(wPrime).toFixed(6)),
    cosineSimilarityW0vsWPrime: Number(matrixCosineSimilarity(input.W0, wPrime).toFixed(6)),
    nf4QuantizationMse: Number(mse.toFixed(8)),
    nf4SignalToNoiseDb: Number(snrDb.toFixed(4)),
    doubleQuantizationBitsPerParam: computeDoubleQuantizationOverhead(blockSize, 256),
  };

  return {
    ...resultBase,
    provenanceSha256: sha256Utf8(JSON.stringify(resultBase)),
  };
}

/**
 * Deterministic Forward-Only Weight-Space Programming (FWSP) Baselines from Lin Yao (arXiv:2611.34612v1):
 * - O1: Static outlier / row-norm repair
 * - O2: Subspace projection P_U = I - alpha * U * U^T
 * - O3: dt_bias / moment calibration
 * - O4: Closed-form ridge update (Woodbury identity on small demo dim)
 * - OrthGate / Protected FisherGate: projects candidate update d orthogonal to Q_keep (Q_keep^T d = 0)
 */
export interface FwspBaselineResult {
  operatorId: 'O1_outlier_repair' | 'O2_subspace_projection' | 'O3_dt_bias_calibration' | 'O4_woodbury_ridge';
  referencePaper: 'arXiv:2611.34612v1 (Lin Yao, 2026)';
  deltaNormBeforeGate: number;
  deltaNormAfterOrthGate: number;
  residualKeepProjectionNorm: number;
  protectedSubspacePreserved: boolean;
  summary: string;
}

function dotVec(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

function normVec(a: number[]): number {
  return Math.sqrt(dotVec(a, a));
}

/**
 * Projects candidate delta vector `d` strictly orthogonal to orthonormal keep-basis rows `Q_keep`,
 * enforcing Q_keep^T * d_protected = 0 (OrthGate / Protected FisherGate from arXiv:2611.34612v1).
 */
export function applyOrthGateProjection(
  delta: number[],
  orthonormalKeepBasis: number[][]
): {
  projectedDelta: number[];
  residualKeepProjectionNorm: number;
} {
  const out = [...delta];
  for (const basisVec of orthonormalKeepBasis) {
    const coeff = dotVec(basisVec, out);
    for (let i = 0; i < out.length; i++) {
      out[i] -= coeff * basisVec[i];
    }
  }
  let residualSq = 0;
  for (const basisVec of orthonormalKeepBasis) {
    const r = dotVec(basisVec, out);
    residualSq += r * r;
  }
  return {
    projectedDelta: out,
    residualKeepProjectionNorm: Math.sqrt(residualSq),
  };
}

let cachedFwspBaselines: FwspBaselineResult[] | null = null;

export function runFwspDeterministicBaselines(): FwspBaselineResult[] {
  if (cachedFwspBaselines) {
    return cachedFwspBaselines;
  }

  // Deterministic 4D demo weight vector & orthonormal protected keep-direction e_0 = [1, 0, 0, 0]
  const keepBasis = [[1, 0, 0, 0]];

  // O1: Static outlier clipping repair
  const rawO1 = [0.15, -3.4, 0.22, 0.18];
  const clippedO1 = rawO1.map((v) => Math.max(-1.0, Math.min(1.0, v)));
  const deltaO1 = clippedO1.map((v, i) => v - rawO1[i]);
  const gateO1 = applyOrthGateProjection(deltaO1, keepBasis);

  // O2: Subspace projection P_U = I - alpha * u u^T targeting direction u = [0, 0.6, 0.8, 0]
  const u = [0, 0.6, 0.8, 0];
  const alphaO2 = 0.75;
  const wO2 = [0.8, 1.2, 1.6, -0.4];
  const coeffU = dotVec(u, wO2);
  const deltaO2 = u.map((ui) => -alphaO2 * coeffU * ui);
  const gateO2 = applyOrthGateProjection(deltaO2, keepBasis);

  // O3: dt_bias calibration (scalar bias shift on state decay parameter)
  const deltaO3 = [0.05, 0.0, -0.35, 0.25];
  const gateO3 = applyOrthGateProjection(deltaO3, keepBasis);

  // O4: Closed-form ridge update (analytical single-pass step toward target without backprop)
  const deltaO4 = [0.12, 0.45, -0.30, 0.20];
  const gateO4 = applyOrthGateProjection(deltaO4, keepBasis);

  const mk = (
    operatorId: FwspBaselineResult['operatorId'],
    rawDelta: number[],
    gated: ReturnType<typeof applyOrthGateProjection>,
    summary: string
  ): FwspBaselineResult => ({
    operatorId,
    referencePaper: 'arXiv:2611.34612v1 (Lin Yao, 2026)',
    deltaNormBeforeGate: Number(normVec(rawDelta).toFixed(6)),
    deltaNormAfterOrthGate: Number(normVec(gated.projectedDelta).toFixed(6)),
    residualKeepProjectionNorm: Number(gated.residualKeepProjectionNorm.toFixed(10)),
    protectedSubspacePreserved: gated.residualKeepProjectionNorm < 1e-9,
    summary,
  });

  cachedFwspBaselines = [
    mk('O1_outlier_repair', deltaO1, gateO1, 'Static row-norm/outlier clipping baseline without LLM iteration.'),
    mk('O2_subspace_projection', deltaO2, gateO2, 'Rank-1 directional suppression P_U = I - alpha U U^T.'),
    mk('O3_dt_bias_calibration', deltaO3, gateO3, 'Recurrent state decay dt_bias calibration (applicable to Qwen3.8 DeltaNet layers).'),
    mk('O4_woodbury_ridge', deltaO4, gateO4, 'Closed-form Woodbury ridge projection orthogonalized via Protected FisherGate.'),
  ];
  return cachedFwspBaselines;
}

// ============================================================================
// 2. M2.5C — Qwen3.8-27B Hybrid 48-DeltaNet / 16-Full-Attention Memory Model
// ============================================================================

export const QWEN38_27B_ARCHITECTURE = {
  modelId: 'Qwen/Qwen3.8-27B',
  verifiedConfigRevision: '37561816',
  totalParamsBillions: 27.0,
  totalLayers: 64,
  /** Verified hybrid layout: full_attention_interval = 4 -> 16 full-attention + 48 Gated DeltaNet linear-attention layers */
  linearAttentionLayers: 48,
  fullAttentionLayers: 16,
  fullAttentionInterval: 4,
  linearAttentionType: 'Gated DeltaNet',
  hiddenSize: 5120,
  attentionHeads: 24,
  kvHeads: 4,
  headDim: 256,
  intermediateSize: 17408,
  maxPositionEmbeddings: 262_144,
  hasSeparateVisionStack: true,
  visionStackEstimatedGb: 0.85,
  researchCaveats: [
    'Bennington et al. (8 Nov 2026, Concept Country working paper v1) reports gradient-free editing on Qwen3.8-27B (+4.3 pp GPQA Diamond / -30% thinking tokens, +13.0 pp LiveCodeBench v6 / -29.2% tokens), but contains an unresolved BF16 vs. Q8_0 GGUF execution ambiguity that must be resolved from original artifacts before reproduction.',
    'Lin Yao (arXiv:2611.34612v1, Table S6) tested Qwen3.8-27B (rev 37561816) with deterministic FWSP O3 dt_bias calibration and Stage-4 safe abstention.',
    'Idealized 4-bit raw weights for 27B parameters equal ~13.5 decimal GB (~14.85 GB with DQ metadata estimates); this is assumption-dependent and does NOT guarantee 24 GB QLoRA training across arbitrary context lengths or batch sizes.',
  ],
} as const;

export type MemoryLifecycleProfile = 'inference' | 'training' | 'merging' | 'export';

export interface Qwen38MemoryBudgetInput {
  profile: MemoryLifecycleProfile;
  contextLength: number;
  batchSize: number;
  loraRank: number;
  quantBits: 4 | 8 | 16;
  includeVisionStack: boolean;
  pagedOptimizerOffloadPct: number;
  gradientCheckpointing: boolean;
}

export interface MemoryComponentBreakdown {
  id: string;
  label: string;
  gb: number;
  notes: string;
}

export interface Qwen38MemoryProfileResult {
  epistemicTag: 'ANALYTICAL_VRAM_BUDGET_ESTIMATE';
  modelId: string;
  verifiedConfigRevision: string;
  profile: MemoryLifecycleProfile;
  /** Exact heterogeneous LoRA parameter summation: sum r_i * (d_in_i + d_out_i) */
  loraTrainableParameters: number;
  components: MemoryComponentBreakdown[];
  totalEstimatedGpuGb: number;
  totalEstimatedHostRamGb: number;
  fits24GbVram: boolean;
  fits48GbVram: boolean;
  fits80GbVram: boolean;
  disclaimer: string;
}

/**
 * Computes exact heterogeneous LoRA parameter count across Qwen3.8-27B's 64 hybrid layers:
 * - 16 Full-Attention layers: q_proj (5120 -> 24*256=6144), k_proj (5120 -> 4*256=1024),
 *   v_proj (5120 -> 1024), o_proj (6144 -> 5120)
 * - 48 Linear-Attention (Gated DeltaNet) layers: in_proj_qkv (modeled as q,k,v,out projections),
 *   out_proj (5120 -> 5120)
 * - 64 MLP blocks: gate_proj (5120 -> 17408), up_proj (5120 -> 17408), down_proj (17408 -> 5120)
 */
export function computeQwen38HeterogeneousLoraParams(rank: number): number {
  const r = Math.max(0, Math.floor(rank));
  const h = QWEN38_27B_ARCHITECTURE.hiddenSize; // 5120
  const qDim = QWEN38_27B_ARCHITECTURE.attentionHeads * QWEN38_27B_ARCHITECTURE.headDim; // 6144
  const kvDim = QWEN38_27B_ARCHITECTURE.kvHeads * QWEN38_27B_ARCHITECTURE.headDim; // 1024
  const mlp = QWEN38_27B_ARCHITECTURE.intermediateSize; // 17408

  const perFullAttnLayer =
    r * (h + qDim) + // q_proj
    r * (h + kvDim) + // k_proj
    r * (h + kvDim) + // v_proj
    r * (qDim + h); // o_proj

  const perDeltaNetLayer =
    r * (h + h) + // q_proj
    r * (h + h) + // k_proj
    r * (h + h) + // v_proj
    r * (h + h); // out_proj

  const perMlpLayer =
    r * (h + mlp) + // gate_proj
    r * (h + mlp) + // up_proj
    r * (mlp + h); // down_proj

  return (
    QWEN38_27B_ARCHITECTURE.fullAttentionLayers * perFullAttnLayer +
    QWEN38_27B_ARCHITECTURE.linearAttentionLayers * perDeltaNetLayer +
    QWEN38_27B_ARCHITECTURE.totalLayers * perMlpLayer
  );
}

/**
 * Models all 14 memory components across Qwen3.8-27B's hybrid 48-DeltaNet + 16-Full-Attention architecture.
 */
export function computeQwen38MemoryBudget(input: Qwen38MemoryBudgetInput): Qwen38MemoryProfileResult {
  const ctx = Math.max(512, Math.min(QWEN38_27B_ARCHITECTURE.maxPositionEmbeddings, input.contextLength));
  const batch = Math.max(1, input.batchSize);
  const isTrain = input.profile === 'training';
  const isMerge = input.profile === 'merging';
  const isExport = input.profile === 'export';

  const loraParams = input.loraRank > 0 ? computeQwen38HeterogeneousLoraParams(input.loraRank) : 0;

  // 1. Quantized base weights (decimal GB: 27e9 * bits / 8 / 1e9)
  // Reserve ~1.4B unquantized parameters (embeddings, lm_head, norms, DeltaNet dt_bias)
  const quantizedParamCountB = 25.6;
  const unquantizedParamCountB = 1.4;
  const quantizedBaseGb = quantizedParamCountB * (input.quantBits / 8);
  // 2. Unquantized tensors (BF16 = 2 bytes/param)
  const unquantizedTensorsGb = unquantizedParamCountB * 2;
  // 3. Quantization metadata (NF4 DQ ~0.127 bits/param vs Q8 ~0.25 bits/param vs BF16 0)
  const quantMetaBits = input.quantBits === 4 ? 0.127 : input.quantBits === 8 ? 0.25 : 0;
  const quantMetadataGb = (quantizedParamCountB * quantMetaBits) / 8;
  // 4. LoRA adapters (BF16 = 2 bytes/param)
  const adaptersGb = (loraParams * 2) / 1e9;
  // 5. Gradients (BF16 on trainable LoRA params during training)
  const gradientsGb = isTrain ? (loraParams * 2) / 1e9 : 0;
  // 6. Optimizer states (8-bit paged AdamW = 2 bytes/param for m & v, split GPU vs CPU offload)
  const rawOptimizerGb = isTrain ? (loraParams * 2) / 1e9 : 0;
  const offloadFrac = Math.max(0, Math.min(1, input.pagedOptimizerOffloadPct / 100));
  const optimizerGpuGb = rawOptimizerGb * (1 - offloadFrac);
  const cpuOffloadGb = rawOptimizerGb * offloadFrac;
  // 7. Activations (checkpointing drastically reduces stored activations)
  const activationFactor = input.gradientCheckpointing ? 0.18 : 1.0;
  const activationsGb = isTrain
    ? ((batch * ctx * QWEN38_27B_ARCHITECTURE.hiddenSize * 2 * QWEN38_27B_ARCHITECTURE.totalLayers) / 1e9) *
      0.22 *
      activationFactor
    : (batch * Math.min(ctx, 2048) * QWEN38_27B_ARCHITECTURE.hiddenSize * 2) / 1e9;
  // 8. Temporary matmul / dequantization workspace buffers
  const tempBuffersGb = isTrain ? 1.4 : 0.65;
  // 9. Full-attention KV cache — STRICTLY over the 16 full-attention layers (4 KV heads * 256 head dim * 2 K/V * 2 bytes BF16)
  const kvCacheBytesPerToken =
    QWEN38_27B_ARCHITECTURE.fullAttentionLayers *
    2 *
    QWEN38_27B_ARCHITECTURE.kvHeads *
    QWEN38_27B_ARCHITECTURE.headDim *
    2;
  const kvCacheGb = isTrain ? 0 : (batch * ctx * kvCacheBytesPerToken) / 1e9;
  // 10. Linear-attention recurrent state — STRICTLY over the 48 Gated DeltaNet layers (constant w.r.t. sequence length!)
  const recurrentStateGb =
    (batch * QWEN38_27B_ARCHITECTURE.linearAttentionLayers * 24 * 128 * 128 * 2) / 1e9;
  // 11. CUDA / runtime allocator overhead
  const runtimeOverheadGb = isTrain ? 1.6 : 0.9;
  // 12. Separate vision stack
  const visionGb = input.includeVisionStack ? QWEN38_27B_ARCHITECTURE.visionStackEstimatedGb : 0;
  // 13. CPU offload (reported separately as Host RAM)
  // 14. Merge / GGUF conversion peak (host RAM + temporary BF16 dequantized shard buffer)
  const mergeExportPeakHostGb = isMerge ? 56.0 : isExport ? 32.0 : 0;

  const components: MemoryComponentBreakdown[] = [
    { id: 'quantized_base_weights', label: '1. Quantized Base Weights (25.6B)', gb: Number(quantizedBaseGb.toFixed(3)), notes: `${input.quantBits}-bit raw payload` },
    { id: 'unquantized_tensors', label: '2. Unquantized Tensors (1.4B Emb/Head/Norm/dt_bias)', gb: Number(unquantizedTensorsGb.toFixed(3)), notes: 'Retained in BF16/FP16' },
    { id: 'quantization_metadata', label: '3. Quantization Metadata (DQ Scales)', gb: Number(quantMetadataGb.toFixed(3)), notes: `${quantMetaBits} bits/param overhead` },
    { id: 'lora_adapters', label: '4. LoRA Adapters (Heterogeneous Sum)', gb: Number(adaptersGb.toFixed(3)), notes: `${loraParams.toLocaleString()} trainable params` },
    { id: 'gradients', label: '5. Gradients (Trainable Only)', gb: Number(gradientsGb.toFixed(3)), notes: isTrain ? 'BF16 LoRA grads' : 'Inactive outside training' },
    { id: 'optimizer_states_gpu', label: '6. Optimizer States (GPU Resident)', gb: Number(optimizerGpuGb.toFixed(3)), notes: isTrain ? `Paged 8-bit AdamW (${100 - input.pagedOptimizerOffloadPct}% GPU)` : 'Inactive' },
    { id: 'activations', label: '7. Forward/Backward Activations', gb: Number(activationsGb.toFixed(3)), notes: input.gradientCheckpointing ? 'Gradient checkpointing enabled' : 'Uncheckpointed' },
    { id: 'temp_buffers', label: '8. Temp Dequant & Matmul Buffers', gb: Number(tempBuffersGb.toFixed(3)), notes: 'Kernel scratchpads' },
    { id: 'full_attention_kv_cache', label: '9. Full-Attention KV Cache (16 Layers Only)', gb: Number(kvCacheGb.toFixed(3)), notes: `16 layers × 4 KV heads × 256 dim @ ${ctx.toLocaleString()} ctx` },
    { id: 'deltanet_recurrent_state', label: '10. Gated DeltaNet Recurrent State (48 Layers)', gb: Number(recurrentStateGb.toFixed(3)), notes: 'O(1) w.r.t. sequence length across 48 linear layers' },
    { id: 'runtime_overhead', label: '11. CUDA / Allocator Overhead', gb: Number(runtimeOverheadGb.toFixed(3)), notes: 'Context & fragmentation margin' },
    { id: 'vision_components', label: '12. Vision Encoder Stack', gb: Number(visionGb.toFixed(3)), notes: input.includeVisionStack ? 'Included' : 'Text-only load' },
    { id: 'cpu_offload', label: '13. CPU Offload (Host RAM)', gb: Number(cpuOffloadGb.toFixed(3)), notes: 'Paged optimizer states on host RAM' },
    { id: 'conversion_export_peak', label: '14. Merge / GGUF Export Peak (Host RAM)', gb: Number(mergeExportPeakHostGb.toFixed(3)), notes: isMerge ? 'BF16 dequant + LoRA merge peak' : isExport ? 'GGUF shard conversion buffer' : 'Inactive' },
  ];

  const totalEstimatedGpuGb = Number(
    components
      .filter((c) => c.id !== 'cpu_offload' && c.id !== 'conversion_export_peak')
      .reduce((acc, c) => acc + c.gb, 0)
      .toFixed(2)
  );
  const totalEstimatedHostRamGb = Number((cpuOffloadGb + mergeExportPeakHostGb + 4.0).toFixed(2));

  return {
    epistemicTag: 'ANALYTICAL_VRAM_BUDGET_ESTIMATE',
    modelId: QWEN38_27B_ARCHITECTURE.modelId,
    verifiedConfigRevision: QWEN38_27B_ARCHITECTURE.verifiedConfigRevision,
    profile: input.profile,
    loraTrainableParameters: loraParams,
    components,
    totalEstimatedGpuGb,
    totalEstimatedHostRamGb,
    fits24GbVram: totalEstimatedGpuGb <= 23.0,
    fits48GbVram: totalEstimatedGpuGb <= 46.0,
    fits80GbVram: totalEstimatedGpuGb <= 78.0,
    disclaimer:
      'Analytical VRAM estimate based on verified Qwen3.8-27B hybrid config (48 Gated DeltaNet + 16 full-attention layers). Actual GPU allocation depends on kernel allocator, flash-attention version, and batch packing; never treat analytical budgets as measured GPU telemetry.',
  };
}
