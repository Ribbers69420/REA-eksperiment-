'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  FlaskConical,
  Gauge,
  Layers,
  ShieldAlert,
  Terminal,
  XCircle,
} from 'lucide-react';
import {
  computeQwen38MemoryBudget,
  computeWeightBenchScore,
  DETTMERS_NF4_CODEBOOK,
  QWEN35_08B_VERIFIED_CHECKPOINTS,
  QWEN35_PUBLISHED_CONTROL_MATRIX,
  QWEN38_27B_ARCHITECTURE,
  RSI_CANDIDATE_RULES,
  runBoundedRsiSelection,
  runDeterministicLoraNf4Bench,
  runFwspDeterministicBaselines,
  SCIENTIFIC_CLAIM_LADDER,
  type MemoryLifecycleProfile,
} from '@/lib/weight-space-lab';

type LabSubTab = 'lora_fwsp' | 'qwen35_controls' | 'qwen38_profiler' | 'bounded_rsi';

interface WeightSpaceRsiLabViewProps {
  onToast: (message: string) => void;
}

const SAMPLE_W0 = [
  [0.52, -0.31, 0.14, 0.78, -0.22, 0.44, 0.09, -0.63],
  [-0.41, 0.85, -0.58, 0.21, 0.37, -0.19, 0.72, 0.11],
  [0.18, -0.92, 0.36, -0.12, 0.64, 0.29, -0.47, 0.55],
  [0.67, 0.04, -0.45, 0.58, -0.71, 0.33, 0.19, -0.28],
];

const SAMPLE_B = [
  [0.25, -0.12],
  [0.14, 0.31],
  [-0.22, 0.18],
  [0.09, -0.27],
];

const SAMPLE_A = [
  [0.42, -0.21, 0.15, 0.33, -0.18, 0.26, 0.08, -0.31],
  [-0.11, 0.48, -0.29, 0.22, 0.34, -0.15, 0.27, 0.19],
];

export function WeightSpaceRsiLabView({ onToast }: WeightSpaceRsiLabViewProps) {
  const [subTab, setSubTab] = useState<LabSubTab>('lora_fwsp');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Panel A: Deterministic LoRA + NF4_SIMULATION & FWSP controls
  const [loraAlpha, setLoraAlpha] = useState<number>(8);
  const [nf4BlockSize, setNf4BlockSize] = useState<number>(16);

  // Panel B: WeightBench S_WB interactive calculator
  const [wbPositiveGain, setWbPositiveGain] = useState<number>(0.18);
  const [wbCollateral, setWbCollateral] = useState<number>(0.02);
  const [wbEditFraction, setWbEditFraction] = useState<number>(0.005);
  const [wbEvalUsed, setWbEvalUsed] = useState<number>(25);

  // Panel C: Qwen3.8-27B Hybrid 48-DeltaNet + 16-Full-Attention Memory Profiler
  const [memProfile, setMemProfile] = useState<MemoryLifecycleProfile>('training');
  const [quantBits, setQuantBits] = useState<4 | 8 | 16>(4);
  const [contextLength, setContextLength] = useState<number>(8192);
  const [batchSize, setBatchSize] = useState<number>(1);
  const [loraRank, setLoraRank] = useState<number>(16);
  const [pagedOffloadPct, setPagedOffloadPct] = useState<number>(50);
  const [includeVisionStack, setIncludeVisionStack] = useState<boolean>(false);
  const [gradCheckpointing, setGradCheckpointing] = useState<boolean>(true);
  const [externalRuntimeUrl, setExternalRuntimeUrl] = useState<string>('http://127.0.0.1:8080');

  // Panel D: Bounded Static-Rule RSI threshold
  const [rsiMinDelta, setRsiMinDelta] = useState<number>(0.05);

  const loraBench = useMemo(
    () =>
      runDeterministicLoraNf4Bench({
        W0: SAMPLE_W0,
        B: SAMPLE_B,
        A: SAMPLE_A,
        alpha: loraAlpha,
        blockSize: nf4BlockSize,
      }),
    [loraAlpha, nf4BlockSize]
  );

  const fwspBaselines = useMemo(() => runFwspDeterministicBaselines(), []);

  const wbScore = useMemo(
    () =>
      computeWeightBenchScore({
        positiveGain: wbPositiveGain,
        collateralDamage: wbCollateral,
        editFraction: wbEditFraction,
        evalCallsUsed: wbEvalUsed,
        evalBudget: 100,
      }),
    [wbPositiveGain, wbCollateral, wbEditFraction, wbEvalUsed]
  );

  const qwen38Memory = useMemo(
    () =>
      computeQwen38MemoryBudget({
        profile: memProfile,
        contextLength,
        batchSize,
        loraRank,
        quantBits,
        includeVisionStack,
        pagedOptimizerOffloadPct: pagedOffloadPct,
        gradientCheckpointing: gradCheckpointing,
      }),
    [
      memProfile,
      contextLength,
      batchSize,
      loraRank,
      quantBits,
      includeVisionStack,
      pagedOffloadPct,
      gradCheckpointing,
    ]
  );

  const rsiSummary = useMemo(() => runBoundedRsiSelection(rsiMinDelta), [rsiMinDelta]);
  const selectedRsiCandidate = useMemo(
    () => RSI_CANDIDATE_RULES.find((c) => c.id === rsiSummary.selectedCandidateId) ?? null,
    [rsiSummary.selectedCandidateId]
  );

  const isolatedEvalCmd = useMemo(() => {
    const cand = selectedRsiCandidate ?? RSI_CANDIDATE_RULES[0];
    return `npx tsx scripts/rsi-final-evaluator.ts --candidate-json '${JSON.stringify(cand)}'`;
  }, [selectedRsiCandidate]);

  const handleCopy = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onToast(`Copied ${label} to clipboard.`);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onToast('Clipboard unavailable — copy manually.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1.5 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium text-blue-700 dark:text-blue-400">
              Milestone 2 Controlled Research Lab (M2.5A–D)
            </span>
            <span aria-hidden="true">·</span>
            <span>7-Tier Scientific Claim Ladder</span>
            <span aria-hidden="true">·</span>
            <span>Zero Fabricated GPU Telemetry</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
            Weight-Space &amp; Bounded RSI Research Lab
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Deterministic CPU LoRA/NF4 simulation (<span className="font-mono">NF4_SIMULATION</span>) and FWSP <span className="font-mono">OrthGate</span> baselines, verified <span className="font-mono">Qwen3.5-0.8B</span> frozen-decoding controls, verified 64-layer hybrid <span className="font-mono">Qwen3.8-27B</span> 14-component VRAM profiling, and 3-way split static-rule RSI with an isolated subprocess Final Test evaluator.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg w-fit max-w-full shrink-0">
          {(
            [
              { id: 'lora_fwsp', label: 'A. LoRA/NF4 & FWSP', icon: FlaskConical },
              { id: 'qwen35_controls', label: 'B. Qwen3.5-0.8B Controls', icon: Layers },
              { id: 'qwen38_profiler', label: 'C. Qwen3.8-27B Profiler', icon: Cpu },
              { id: 'bounded_rsi', label: 'D. Bounded Static RSI', icon: Gauge },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 7-Tier Claim Ladder Compact Bar */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            7-Tier Scientific Claim Ladder (Epistemic Discipline)
          </span>
          <span className="text-slate-500 dark:text-slate-400">
            Higher rungs require progressively stricter controls &amp; independent reproduction
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2 text-[11px]">
          {SCIENTIFIC_CLAIM_LADDER.map((rung) => (
            <div
              key={rung.id}
              className="p-2.5 rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 space-y-0.5"
            >
              <div className="font-mono font-semibold text-blue-700 dark:text-blue-400">
                {rung.label}
              </div>
              <div className="text-slate-600 dark:text-slate-400 leading-snug">
                {rung.requiredEvidence}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* PANEL A: DETERMINISTIC LORA/NF4 SIMULATION & FWSP ORTHGATE */}
      {subTab === 'lora_fwsp' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <section className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Dettmers NF4 &amp; LoRA Matrix Bench
                </h2>
                <span className="px-2 py-0.5 text-[11px] font-mono rounded border bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800">
                  {loraBench.epistemicTag}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Computes exact <span className="font-mono">W&apos; = W₀ + (α/r)·B·A</span> on deterministic float matrices and quantizes blocks against the exact 16-bin asymmetric Dettmers NF4 codebook (Appendix E, containing exact <span className="font-mono">0.0</span> at bin 7) with Double Quantization accounting.
              </p>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label htmlFor="lora-alpha" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    LoRA Scaling α (r=2)
                  </label>
                  <input
                    id="lora-alpha"
                    type="number"
                    min={1}
                    max={64}
                    value={loraAlpha}
                    onChange={(e) => setLoraAlpha(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-3 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="nf4-block" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    NF4 Block Size B₁
                  </label>
                  <select
                    id="nf4-block"
                    value={nf4BlockSize}
                    onChange={(e) => setNf4BlockSize(Number(e.target.value))}
                    className="w-full px-3 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  >
                    <option value={8}>8</option>
                    <option value={16}>16</option>
                    <option value={32}>32</option>
                    <option value={64}>64 (QLoRA Default)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs pt-2">
                <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500 dark:text-slate-400">‖ΔW‖_F / ‖W&apos;‖_F</div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                    {loraBench.frobeniusNormDeltaW.toFixed(4)} / {loraBench.frobeniusNormWPrime.toFixed(4)}
                  </div>
                </div>
                <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500 dark:text-slate-400">Cosine(W₀, W&apos;)</div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                    {loraBench.cosineSimilarityW0vsWPrime.toFixed(6)}
                  </div>
                </div>
                <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500 dark:text-slate-400">NF4 MSE / SNR</div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                    {loraBench.nf4QuantizationMse.toFixed(6)} · {loraBench.nf4SignalToNoiseDb.toFixed(2)} dB
                  </div>
                </div>
                <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500 dark:text-slate-400">DQ Effective Bits/Param</div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                    {loraBench.doubleQuantizationBitsPerParam.totalEffectiveBitsPerParam.toFixed(4)} bpp
                  </div>
                </div>
              </div>

              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all pt-1">
                Codebook[0..15]: [{DETTMERS_NF4_CODEBOOK[0]}, …, 0.0 (idx 7), …, {DETTMERS_NF4_CODEBOOK[15]}] · sha256:{loraBench.provenanceSha256.slice(0, 16)}…
              </div>
            </section>

            <section className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Lin Yao FWSP Deterministic Baselines (O₁–O₄) &amp; OrthGate Subspace Preservation
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Forward-only closed-form baselines from <span className="font-mono">arXiv:2611.34612v1</span> projected strictly orthogonal to protected keep-basis (<span className="font-mono">Q_keep^T · d = 0</span>).
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                      <th className="py-2.5 px-4 font-medium">Operator</th>
                      <th className="py-2.5 px-4 font-medium">‖d‖ Before / After OrthGate</th>
                      <th className="py-2.5 px-4 font-medium">‖Q_keep^T d‖</th>
                      <th className="py-2.5 px-4 font-medium">Description</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {fwspBaselines.map((row) => (
                      <tr key={row.operatorId} className="align-top">
                        <td className="py-3 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {row.operatorId}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {row.deltaNormBeforeGate.toFixed(4)} → {row.deltaNormAfterOrthGate.toFixed(4)}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {row.residualKeepProjectionNorm.toExponential(1)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-400 leading-relaxed">
                          {row.summary}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* PANEL B: QWEN3.5-0.8B VERIFIED CHECKPOINTS & FROZEN-DECODING CONTROLS */}
      {subTab === 'qwen35_controls' && (
        <div className="space-y-6">
          <div className="p-4 rounded-lg bg-blue-50 dark:bg-blue-950/35 border border-blue-200 dark:border-blue-800/70 text-xs text-blue-900 dark:text-blue-200 space-y-1.5">
            <div className="font-semibold">
              Verified Hugging Face Checkpoints (Takehi et al., arXiv:2611.09382v1 &amp; Baseline Audit arXiv:2611.27089v1)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 font-mono text-[11px]">
              <div>
                Base: {QWEN35_08B_VERIFIED_CHECKPOINTS.baseRepo}@{QWEN35_08B_VERIFIED_CHECKPOINTS.baseRevision.slice(0, 12)}
              </div>
              <div>
                Edited: {QWEN35_08B_VERIFIED_CHECKPOINTS.editedRepo}@{QWEN35_08B_VERIFIED_CHECKPOINTS.editedRevision.slice(0, 12)}
              </div>
            </div>
            <p className="text-[11px] opacity-90">
              All arms below enforce an identical immutable <span className="font-mono">DecodingContract</span> (temperature, top_p, thinking mode, max_tokens, seed) so decoding confounds like truncation are isolated from true weight edits.
            </p>
          </div>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Paired Frozen-Decoding &amp; Matched-Budget Control Matrix
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                    <th className="py-2.5 px-4 font-medium">Experimental Arm</th>
                    <th className="py-2.5 px-4 font-medium">Decoding Contract</th>
                    <th className="py-2.5 px-4 font-medium">Target / Retention</th>
                    <th className="py-2.5 px-4 font-medium">D_col / Trunc.</th>
                    <th className="py-2.5 px-4 font-medium">S_WB</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {QWEN35_PUBLISHED_CONTROL_MATRIX.map((arm) => (
                    <tr key={arm.id} className="align-top">
                      <td className="py-3 px-4 space-y-1">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {arm.armLabel}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {arm.provenanceSource} · {arm.claimTierSupported}
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400">
                          {arm.notes}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        T={arm.decodingContract.temperature} · p={arm.decodingContract.topP} · think={arm.decodingContract.thinkingMode} · max={arm.decodingContract.maxTokenBudget}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap text-slate-900 dark:text-slate-100">
                        {arm.targetTaskAccuracyPct}% / {arm.offTargetRetentionPct}%
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-300">
                        {arm.collateralDamageDcol.toFixed(3)} / {arm.truncatedResponsesPct}%
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold tabular-nums text-blue-700 dark:text-blue-400">
                        {arm.weightBenchScore.toFixed(4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Interactive WeightBench S_WB Explorer */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Interactive WeightBench Composite Score Calculator (<span className="font-mono">arXiv:2611.18553v1</span>)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  S_WB = S⁺ · exp(-2·D_col) · (1 - 0.5·u_edit) · (1 - 0.2·E/E_budget)
                </p>
              </div>
              <div className="px-3 py-1.5 rounded-md bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 font-mono text-sm font-semibold text-blue-800 dark:text-blue-300 tabular-nums">
                S_WB = {wbScore.toFixed(6)}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div>
                <label htmlFor="wb-gain" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Positive Gain S⁺ ({wbPositiveGain.toFixed(2)})
                </label>
                <input
                  id="wb-gain"
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={wbPositiveGain}
                  onChange={(e) => setWbPositiveGain(Number(e.target.value))}
                  className="w-full"
                />
              </div>
              <div>
                <label htmlFor="wb-dcol" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Collateral Damage D_col ({wbCollateral.toFixed(2)})
                </label>
                <input
                  id="wb-dcol"
                  type="range"
                  min={0}
                  max={0.5}
                  step={0.01}
                  value={wbCollateral}
                  onChange={(e) => setWbCollateral(Number(e.target.value))}
                  className="w-full"
                />
              </div>
              <div>
                <label htmlFor="wb-uedit" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Edit Fraction u_edit ({wbEditFraction.toFixed(3)})
                </label>
                <input
                  id="wb-uedit"
                  type="range"
                  min={0}
                  max={0.5}
                  step={0.005}
                  value={wbEditFraction}
                  onChange={(e) => setWbEditFraction(Number(e.target.value))}
                  className="w-full"
                />
              </div>
              <div>
                <label htmlFor="wb-eval" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Eval Calls Used ({wbEvalUsed}/100)
                </label>
                <input
                  id="wb-eval"
                  type="range"
                  min={1}
                  max={100}
                  step={1}
                  value={wbEvalUsed}
                  onChange={(e) => setWbEvalUsed(Number(e.target.value))}
                  className="w-full"
                />
              </div>
            </div>
          </section>
        </div>
      )}

      {/* PANEL C: QWEN3.8-27B HYBRID 48-DELTANET / 16-FULL-ATTENTION PROFILER */}
      {subTab === 'qwen38_profiler' && (
        <div className="space-y-6">
          {/* Bennington Working Paper Ambiguity & Hybrid Architecture Notice */}
          <div className="p-4 rounded-lg bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-900 dark:text-amber-200 space-y-1.5">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              Verified Qwen3.8-27B Hybrid Architecture (rev {QWEN38_27B_ARCHITECTURE.verifiedConfigRevision}) &amp; Working Paper Caveat
            </div>
            <ul className="list-disc pl-5 space-y-1 text-[11px] leading-relaxed">
              {QWEN38_27B_ARCHITECTURE.researchCaveats.map((c, idx) => (
                <li key={idx}>{c}</li>
              ))}
            </ul>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Controls */}
            <section className="xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4 text-xs">
              <div className="pb-2.5 border-b border-slate-100 dark:border-slate-800">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  4-Lifecycle Memory Parameters
                </h2>
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  64 layers: 48 Gated DeltaNet + 16 Full Attn (4 KV heads, 256 dim, 262,144 ctx)
                </p>
              </div>

              <div>
                <label htmlFor="q38-profile" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Lifecycle Profile
                </label>
                <select
                  id="q38-profile"
                  value={memProfile}
                  onChange={(e) => setMemProfile(e.target.value as MemoryLifecycleProfile)}
                  className="w-full px-3 py-1.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                >
                  <option value="inference">Inference (KV Cache + DeltaNet State)</option>
                  <option value="training">QLoRA / LoRA Training</option>
                  <option value="merging">LoRA Weight Merging (Host BF16 Peak)</option>
                  <option value="export">GGUF Conversion &amp; Export</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="q38-bits" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Quantization
                  </label>
                  <select
                    id="q38-bits"
                    value={quantBits}
                    onChange={(e) => setQuantBits(Number(e.target.value) as 4 | 8 | 16)}
                    className="w-full px-3 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  >
                    <option value={4}>4-bit NF4 (DQ)</option>
                    <option value={8}>8-bit Q8_0</option>
                    <option value={16}>16-bit BF16</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="q38-rank" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    LoRA Rank (r)
                  </label>
                  <select
                    id="q38-rank"
                    value={loraRank}
                    onChange={(e) => setLoraRank(Number(e.target.value))}
                    className="w-full px-3 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  >
                    <option value={0}>0 (No Adapter)</option>
                    <option value={8}>8</option>
                    <option value={16}>16</option>
                    <option value={32}>32</option>
                    <option value={64}>64</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="q38-ctx" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Context Tokens
                  </label>
                  <select
                    id="q38-ctx"
                    value={contextLength}
                    onChange={(e) => setContextLength(Number(e.target.value))}
                    className="w-full px-3 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  >
                    <option value={2048}>2,048</option>
                    <option value={8192}>8,192</option>
                    <option value={32768}>32,768</option>
                    <option value={131072}>131,072</option>
                    <option value={262144}>262,144 (Max)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="q38-batch" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Micro-Batch Size
                  </label>
                  <input
                    id="q38-batch"
                    type="number"
                    min={1}
                    max={16}
                    value={batchSize}
                    onChange={(e) => setBatchSize(Math.max(1, Math.min(16, Number(e.target.value) || 1)))}
                    className="w-full px-3 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="q38-offload" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Paged Optimizer CPU Offload ({pagedOffloadPct}%)
                </label>
                <input
                  id="q38-offload"
                  type="range"
                  min={0}
                  max={100}
                  step={10}
                  value={pagedOffloadPct}
                  onChange={(e) => setPagedOffloadPct(Number(e.target.value))}
                  className="w-full"
                />
              </div>

              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={gradCheckpointing}
                    onChange={(e) => setGradCheckpointing(e.target.checked)}
                  />
                  Enable Gradient Checkpointing
                </label>
                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeVisionStack}
                    onChange={(e) => setIncludeVisionStack(e.target.checked)}
                  />
                  Include Separate Vision Encoder Stack (~0.85 GB)
                </label>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                <label htmlFor="q38-runtime" className="block font-medium text-slate-700 dark:text-slate-300">
                  External GPU Runtime Endpoint (llama.cpp / vLLM)
                </label>
                <input
                  id="q38-runtime"
                  type="text"
                  value={externalRuntimeUrl}
                  onChange={(e) => setExternalRuntimeUrl(e.target.value)}
                  className="w-full px-3 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Attach your local GPU server on a workstation with ≥24–80 GB VRAM to execute live checkpoint runs.
                </p>
              </div>
            </section>

            {/* 14-Component Breakdown Table */}
            <section className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="p-5 border-b border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      14-Component Memory Breakdown ({qwen38Memory.profile.toUpperCase()})
                    </h2>
                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      Heterogeneous LoRA Trainable Params: {qwen38Memory.loraTrainableParameters.toLocaleString()}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 text-[11px] font-mono rounded border bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700">
                    {qwen38Memory.epistemicTag}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Est. GPU VRAM</div>
                    <div className="font-mono font-semibold text-base text-slate-900 dark:text-slate-100 tabular-nums">
                      {qwen38Memory.totalEstimatedGpuGb} GB
                    </div>
                  </div>
                  <div className="p-2.5 rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Est. Host RAM</div>
                    <div className="font-mono font-semibold text-base text-slate-900 dark:text-slate-100 tabular-nums">
                      {qwen38Memory.totalEstimatedHostRamGb} GB
                    </div>
                  </div>
                  {[
                    { label: '24 GB GPU', fits: qwen38Memory.fits24GbVram },
                    { label: '48 GB GPU', fits: qwen38Memory.fits48GbVram },
                    { label: '80 GB GPU', fits: qwen38Memory.fits80GbVram },
                  ].map((tier) => (
                    <div
                      key={tier.label}
                      className={`p-2.5 rounded-md border ${
                        tier.fits
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                          : 'bg-red-50 dark:bg-red-950/35 border-red-200 dark:border-red-800 text-red-800 dark:text-red-300'
                      }`}
                    >
                      <div className="text-[11px] opacity-85">{tier.label}</div>
                      <div className="font-mono font-semibold text-sm">
                        {tier.fits ? 'Est. Fits' : 'Exceeds'}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                      <th className="py-2 px-4 font-medium">Component</th>
                      <th className="py-2 px-4 font-medium text-right">Est. GB</th>
                      <th className="py-2 px-4 font-medium">Hybrid Accounting Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {qwen38Memory.components.map((comp) => (
                      <tr key={comp.id}>
                        <td className="py-2 px-4 font-medium text-slate-900 dark:text-slate-100">
                          {comp.label}
                        </td>
                        <td className="py-2 px-4 font-mono tabular-nums text-right text-slate-800 dark:text-slate-200">
                          {comp.gb.toFixed(3)}
                        </td>
                        <td className="py-2 px-4 text-slate-600 dark:text-slate-400">
                          {comp.notes}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-5 py-3 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400">
                {qwen38Memory.disclaimer}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* PANEL D: BOUNDED STATIC-RULE RSI (3-WAY SPLIT & ISOLATED EVALUATOR) */}
      {subTab === 'bounded_rsi' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">Dev vs. Val Contamination</div>
              <div className="text-lg font-semibold font-mono text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                {rsiSummary.contaminationReport.clean ? 'CLEAN (0 Overlaps)' : 'CONTAMINATED'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                SHA-256, family, &amp; 3-gram Jaccard &lt; {rsiSummary.contaminationReport.nearDuplicateThreshold}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">Baseline Validation F1</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {rsiSummary.baselineValidationF1.toFixed(4)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Frozen pre-edit inspector baseline
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">Pre-Registered Delta Gate</div>
              <div className="flex items-center gap-2">
                <input
                  aria-label="Minimum positive F1 delta threshold"
                  type="number"
                  step={0.01}
                  min={0.01}
                  max={0.5}
                  value={rsiMinDelta}
                  onChange={(e) => setRsiMinDelta(Math.max(0.01, Number(e.target.value) || 0.05))}
                  className="w-24 px-2 py-1 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                />
                <span className="text-xs text-slate-500 dark:text-slate-400">min +ΔF1</span>
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">Selected Candidate</div>
              <div className="text-sm font-semibold font-mono text-blue-700 dark:text-blue-400 truncate">
                {rsiSummary.selectedCandidateId ?? 'None Passed Gate'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Final Test held out in isolated OS process
              </div>
            </div>
          </div>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Candidate Rule Selection &amp; Rejection Ledger (Dev + Validation Splits Only)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Logs both promoted and rejected candidates (including over-broad high-false-positive regressions) per Dwork et al. adaptive holdout discipline.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                    <th className="py-2.5 px-4 font-medium">Candidate</th>
                    <th className="py-2.5 px-4 font-medium">Dev F1 / Val F1</th>
                    <th className="py-2.5 px-4 font-medium">Val P / R</th>
                    <th className="py-2.5 px-4 font-medium">Regressions</th>
                    <th className="py-2.5 px-4 font-medium">Decision &amp; Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {rsiSummary.candidateEvaluations.map((ev) => (
                    <tr key={ev.candidateId} className="align-top">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {ev.candidateName}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {ev.candidateId}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {ev.devF1.toFixed(4)} / {ev.validationF1.toFixed(4)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {ev.validationPrecision.toFixed(2)} / {ev.validationRecall.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {ev.baselineRegressionCount}
                      </td>
                      <td className="py-3 px-4 space-y-1">
                        <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold">
                          {ev.decision === 'ACCEPTED_FOR_FINAL_TEST' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {ev.decision}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400">
                              <XCircle className="w-3.5 h-3.5" />
                              {ev.decision}
                            </span>
                          )}
                        </div>
                        <div className="text-slate-600 dark:text-slate-400">{ev.reason}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Isolated Final Test Subprocess Panel */}
          <div className="p-4 rounded-lg bg-slate-900 dark:bg-slate-950 border border-slate-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
                <Terminal className="w-3.5 h-3.5 text-blue-400" />
                Isolated External Final Test Evaluator (Samples Never Bundled in Browser UI)
              </div>
              <button
                type="button"
                onClick={() =>
                  void handleCopy('rsi_eval_cmd', isolatedEvalCmd, 'isolated RSI evaluator CLI')
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-100 bg-slate-800 hover:bg-slate-700 rounded transition-colors"
              >
                {copiedKey === 'rsi_eval_cmd' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                Copy Evaluator Command
              </button>
            </div>
            <pre className="text-xs font-mono text-emerald-300 overflow-x-auto">
              <code>{isolatedEvalCmd}</code>
            </pre>
            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              Dev Split SHA-256: <span className="font-mono">{rsiSummary.splitDigests.devSha256.slice(0, 14)}…</span> · Val Split SHA-256: <span className="font-mono">{rsiSummary.splitDigests.validationSha256.slice(0, 14)}…</span> · Executed automatically during <span className="font-mono">npm run test:verify</span>.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
