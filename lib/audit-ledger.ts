/**
 * Dual-Track Audit Ledger, Lightweight Experiment Registry, Research Source Registry
 * & Canonical Manifest Export Engine (Milestone 2 — M2.2 & M2.6).
 *
 * Design Principles:
 * - Strictly separates Track A (Live Measured Host Verification & Persisted Artifacts using
 *   Milestone 1's 6-state attestation taxonomy) from Track B (8-state Engineering Lifecycle).
 * - Never embeds self-referential circular hashes inside exported documents; Markdown and
 *   HTML-escaped standalone dossiers reference the external canonical JSON manifest digest.
 * - Tracks every deliverable across the 6-Axis Definition of Done:
 *   Implemented · Executed · Measured · Verified · Reproducible · Limitations.
 */

import { sha256Utf8 } from './sha256';
import type { ScientificClaimTier } from './weight-space-lab';

// ============================================================================
// 1. Track B — 8-State Engineering Lifecycle (Separate from 6-State Host Attestation)
// ============================================================================

export type EngineeringLifecycleState =
  | 'PLANNED'
  | 'IMPLEMENTED'
  | 'UNIT_TESTED'
  | 'INTEGRATION_TESTED'
  | 'HOST_VERIFIED'
  | 'BLOCKED'
  | 'FAILED'
  | 'SUPERSEDED';

export interface SixAxisStatus {
  implemented: boolean;
  executed: boolean;
  measured: string;
  verifiedByCli: boolean;
  reproducibleAnchor: string;
  limitations: string;
}

export interface MilestoneLedgerEntry {
  id: string;
  phase: 'M1' | 'M2.0' | 'M2.1' | 'M2.2' | 'M2.3' | 'M2.4A' | 'M2.4B' | 'M2.5' | 'M2.6' | 'POST_M2';
  title: string;
  lifecycleState: EngineeringLifecycleState;
  auditFindingRef: string;
  verificationArtifact: string;
  sixAxis: SixAxisStatus;
}

export const MILESTONE_LEDGER_ENTRIES: MilestoneLedgerEntry[] = [
  {
    id: 'M1.1',
    phase: 'M1',
    title: 'Read-Only Host Probing & Removal of Fake .rea-runtime Stub Synthesis',
    lifecycleState: 'HOST_VERIFIED',
    auditFindingRef: 'GPT-6.2 Audit #1 (Echo javac/Ghidra stub reported green)',
    verificationArtifact: 'lib/host-probe.test.ts · clean_host_read_only_probe · echo_stub_rejection',
    sixAxis: {
      implemented: true,
      executed: true,
      measured: '0 fake binaries written; echo javac rejected with isStub=true',
      verifiedByCli: true,
      reproducibleAnchor: 'commit f66fb22f8ba2dcbde8fe06471cdedd8def37f546',
      limitations: 'Real Ghidra 12.2+, JDK 25+, and Hopper v5/v6 binaries are not installed in the Linux preview container.',
    },
  },
  {
    id: 'M1.2',
    phase: 'M1',
    title: '6-State Honest Host Attestation Taxonomy & Live Gemini Provider Ping',
    lifecycleState: 'HOST_VERIFIED',
    auditFindingRef: 'GPT-6.2 Audit #1 (100% ready reported with invalid Gemini key)',
    verificationArtifact: 'lib/readiness-engine.test.ts · lib/runtime-validator.test.ts',
    sixAxis: {
      implemented: true,
      executed: true,
      measured: 'Unverified GEMINI_API_KEY stays `configured`, never `functionally_verified`',
      verifiedByCli: true,
      reproducibleAnchor: 'npm test (tests 37-42)',
      limitations: 'Live Gemini API ping requires a valid server-side GEMINI_API_KEY.',
    },
  },
  {
    id: 'M1.3',
    phase: 'M1',
    title: 'Full-File Streaming FIPS 180-4 SHA-256 & 4,097-Byte Identity Fix',
    lifecycleState: 'HOST_VERIFIED',
    auditFindingRef: 'GPT-6.2 Audit #1 (4,097-byte collision in browser inspector)',
    verificationArtifact: 'lib/sha256.test.ts · sha256_cross_verification',
    sixAxis: {
      implemented: true,
      executed: true,
      measured: 'Distinct 64-hex SHA-256 on 4,097-byte & 70,000-byte last-byte delta pairs',
      verifiedByCli: true,
      reproducibleAnchor: 'npm test + npm run test:verify',
      limitations: 'Superseded/extended in M2.1 by Web Crypto + VerificationRecord engine.',
    },
  },
  {
    id: 'M2.0',
    phase: 'M2.0',
    title: 'Milestone 2 Baseline Freeze & Clean Reproduction',
    lifecycleState: 'HOST_VERIFIED',
    auditFindingRef: 'GPT-6.2 Review 2 (Reproduce M1 before modifying code)',
    verificationArtifact: 'verification-report.json (58/58 unit tests, 6 passed / 4 skipped)',
    sixAxis: {
      implemented: true,
      executed: true,
      measured: '58/58 unit tests pass; 6 passed / 0 failed / 4 skipped host checks',
      verifiedByCli: true,
      reproducibleAnchor: 'commit f66fb22f8ba2dcbde8fe06471cdedd8def37f546',
      limitations: 'Baseline measured on Linux x64 container.',
    },
  },
  {
    id: 'M2.1',
    phase: 'M2.1',
    title: 'Web Crypto SHA-256 Engine, VerificationRecord & Streaming Upload Hardening',
    lifecycleState: 'INTEGRATION_TESTED',
    auditFindingRef: 'User M2 Request + GPT-6.2 P1 (Bounded memory, non-zero byteOffset, /api/inspect-hash pre-alloc cap)',
    verificationArtifact: 'lib/crypto.ts · lib/crypto.test.ts · app/api/inspect-hash/route.ts',
    sixAxis: {
      implemented: true,
      executed: true,
      measured: 'NIST vectors, 55/56/63/64/65 padding, 4,097/70,000 B, offset views, stream abort, concurrency',
      verifiedByCli: true,
      reproducibleAnchor: 'npx tsx --test lib/crypto.test.ts',
      limitations: 'Web Crypto hardware acceleration is browser/runtime implementation-dependent and not guaranteed.',
    },
  },
  {
    id: 'M2.2',
    phase: 'M2.2',
    title: 'Dual-Track AuditLedger, Experiment/Research Registries & Independent Verifier CLI',
    lifecycleState: 'INTEGRATION_TESTED',
    auditFindingRef: 'User M2 Request + GPT-6.2 P1 (Persisted outputs, zero circular hashes, standalone CLI)',
    verificationArtifact: 'lib/audit-ledger.ts · components/AuditLedger.tsx · scripts/verify-manifest.ts',
    sixAxis: {
      implemented: true,
      executed: true,
      measured: 'Independent CLI validates canonical manifest + external artifacts with zero UI/Gemini/Firebase deps',
      verifiedByCli: true,
      reproducibleAnchor: 'npm run verify:manifest',
      limitations: 'Lightweight JSON registries by design; multi-user database deferred to Post-M2.',
    },
  },
  {
    id: 'M2.3',
    phase: 'M2.3',
    title: 'Programmatically Reconciled Offline REA Corpus (129 Tag vs 156 Extended + 9 Skills)',
    lifecycleState: 'INTEGRATION_TESTED',
    auditFindingRef: 'GPT-6.2 P0 (Exact 4 upstream-only paths, commit 8bb01b51..., main-link audit, air-gapped proof)',
    verificationArtifact: 'lib/rea-corpus-reconciliation.ts · lib/rea-corpus-reconciliation.test.ts · app/api/rea-docs/route.ts',
    sixAxis: {
      implemented: true,
      executed: true,
      measured: '160 guide union (125 shared + 4 tag-only + 31 extended) + 9 skills + 4 root docs; 0 blob/main links',
      verifiedByCli: true,
      reproducibleAnchor: 'morluto/rea@8bb01b514ac766c0c3ecc8f362bd38186eaec9c2',
      limitations: 'Curated local offline references are honestly tagged `workbench_companion_reference` when original upstream raw markdown is not fetched.',
    },
  },
  {
    id: 'M2.4A',
    phase: 'M2.4A',
    title: 'Hardened Electron Desktop Security Spec, Air-Gapped Font Resilience & Local Artifact Store',
    lifecycleState: 'INTEGRATION_TESTED',
    auditFindingRef: 'GPT-6.2 P1 (contextIsolation/sandbox, loopback token, air-gapped build beyond fonts)',
    verificationArtifact: 'lib/exe-rollback-engine.ts · app/layout.tsx · app/api/self-heal/route.ts',
    sixAxis: {
      implemented: true,
      executed: true,
      measured: 'Zero build-time Google Fonts network dependency; loopback token guard on local mutation routes',
      verifiedByCli: true,
      reproducibleAnchor: 'npm run build (air-gapped typography stack)',
      limitations: 'Native Windows 11 Electron .exe / NSIS build requires a Windows 11 host with electron-builder.',
    },
  },
  {
    id: 'M2.4B',
    phase: 'M2.4B',
    title: 'Detached Ed25519 Signed Manifests & Transactional Release Rollback Engine',
    lifecycleState: 'INTEGRATION_TESTED',
    auditFindingRef: 'GPT-6.2 P0 (Authenticity vs integrity; durable journal lifecycle; honest Linux simulation label)',
    verificationArtifact: 'lib/exe-rollback-engine.ts · lib/exe-rollback-engine.test.ts',
    sixAxis: {
      implemented: true,
      executed: true,
      measured: 'Rejects tampered/unsigned/downgrade bundles; reverts mid-crash & bad-health updates with 0 archive bytes altered',
      verifiedByCli: true,
      reproducibleAnchor: 'npx tsx --test lib/exe-rollback-engine.test.ts',
      limitations: 'Executed as a Linux Filesystem Simulation; Windows 11 NTFS/file-lock verification remains SKIPPED_REQUIRES_WIN11_HOST.',
    },
  },
  {
    id: 'M2.5',
    phase: 'M2.5',
    title: 'Controlled Weight-Space Lab (NF4/FWSP, Qwen3.5-0.8B, Qwen3.8-27B Hybrid) & 3-Split RSI',
    lifecycleState: 'INTEGRATION_TESTED',
    auditFindingRef: 'GPT-6.2 P0/P1 (3-way evaluator-isolated split, exact RikiyaT rev, Qwen3.8 48/16 hybrid, FWSP controls)',
    verificationArtifact: 'lib/weight-space-lab.ts · scripts/rsi-final-evaluator.ts · components/WeightSpaceRsiLabView.tsx',
    sixAxis: {
      implemented: true,
      executed: true,
      measured: 'NF4 SNR/DQ verified; OrthGate residual <1e-9; 0 split contamination; isolated subprocess Final Test passed',
      verifiedByCli: true,
      reproducibleAnchor: 'npx tsx --test lib/weight-space-lab.test.ts',
      limitations: 'Live empirical Qwen3.5-0.8B / Qwen3.8-27B inference requires a local llama.cpp/Python GPU host.',
    },
  },
  {
    id: 'POST_M2',
    phase: 'POST_M2',
    title: 'Autonomous Neural Self-WSP, WeightCode/iWSP, Plugin Marketplace & Autonomous Watchdog',
    lifecycleState: 'PLANNED',
    auditFindingRef: 'GPT-6.2 Review 2 Scope Refinement (Explicitly Deferred Backlog)',
    verificationArtifact: 'Deferred Post-M2 Research Backlog',
    sixAxis: {
      implemented: false,
      executed: false,
      measured: 'Deferred intentionally to preserve Milestone 2 focus and scientific rigor',
      verifiedByCli: false,
      reproducibleAnchor: 'implementation_plan.md §Post-M2 Backlog',
      limitations: 'Requires dedicated multi-GPU runtime and signed third-party plugin sandbox.',
    },
  },
];

// ============================================================================
// 2. Pinned Research Source Registry (11 Attached Papers + Core Engineering Specs)
// ============================================================================

export type SourcePeerReviewStatus =
  | 'peer_reviewed'
  | 'preprint'
  | 'working_paper'
  | 'community_report'
  | 'specification';

export interface ResearchSourceEntry {
  id: string;
  citation: string;
  identifier: string;
  reviewStatus: SourcePeerReviewStatus;
  domain: 'weight_space' | 'quantization' | 'evaluation_controls' | 'reverse_engineering' | 'desktop_security';
  keyTakeawayForWorkbench: string;
  caveats: string;
  localReproductionStatus: 'integrated_algorithm' | 'logged_published_baseline' | 'design_constraint_enforced' | 'post_m2_backlog';
}

export const RESEARCH_SOURCE_REGISTRY: ResearchSourceEntry[] = [
  {
    id: 'src_dettmers_qlora',
    citation: 'Dettmers et al. (2023) — QLoRA: Efficient Finetuning of Quantized LLMs',
    identifier: 'arXiv:2305.14314v1',
    reviewStatus: 'peer_reviewed',
    domain: 'quantization',
    keyTakeawayForWorkbench: 'Exact 16-bin NF4 asymmetric normal codebook (Appendix E) and Double Quantization (0.5 -> 0.127 bits/param).',
    caveats: 'Pure-TS NF4 bench is forward quantization/reconstruction simulation only, not GPU backprop.',
    localReproductionStatus: 'integrated_algorithm',
  },
  {
    id: 'src_yao_fwsp',
    citation: 'Lin Yao (2026) — Do We Really Need an LLM for Weight-Space Programming? (FWSP)',
    identifier: 'arXiv:2611.34612v1',
    reviewStatus: 'preprint',
    domain: 'weight_space',
    keyTakeawayForWorkbench: 'Deterministic forward-only operators O1-O4 + OrthGate / Protected FisherGate (Q_keep^T d = 0) & Qwen3.8-27B rev 37561816 dt_bias tests.',
    caveats: 'Preprint; demonstrates that deterministic linear algebra must serve as a mandatory baseline before claiming LLM weight-editing superiority.',
    localReproductionStatus: 'integrated_algorithm',
  },
  {
    id: 'src_yang_writing_vs_training',
    citation: 'Yang et al. (2026) — Writing Weights or Training Them? Spatial Reasoning via WSP & LoRA',
    identifier: 'arXiv:2611.27089v1',
    reviewStatus: 'preprint',
    domain: 'evaluation_controls',
    keyTakeawayForWorkbench: 'Verified RikiyaT/Qwen3.5-0.8B-weight-space-programming (130,188 BF16 values across 2 MLP tensors) preserved 92-94% off-target tasks while LoRA collapsed them to 0-2% via template intrusion.',
    caveats: 'Preprint; narrow spatial task regime.',
    localReproductionStatus: 'logged_published_baseline',
  },
  {
    id: 'src_ling_self_wsp',
    citation: 'Ling et al. (2026) — Self-WSP: Can Language Models Improve Themselves Through WSP?',
    identifier: 'arXiv:2611.28833v1',
    reviewStatus: 'preprint',
    domain: 'evaluation_controls',
    keyTakeawayForWorkbench: 'Random search matched Self-WSP on shuffled GSM8K (32.8% vs 31.9%); enforces mandatory matched-budget random controls and full run-distribution reporting (no Top-1 cherry-picking).',
    caveats: 'Preprint; exposes severe risk of illusory self-improvement without null controls.',
    localReproductionStatus: 'design_constraint_enforced',
  },
  {
    id: 'src_marasini_weightbench',
    citation: 'Marasini, Khadka & Rahimi (2026) — WeightBench: Evaluating LLMs as Weight-Space Programmers',
    identifier: 'arXiv:2611.18553v1',
    reviewStatus: 'preprint',
    domain: 'evaluation_controls',
    keyTakeawayForWorkbench: 'Composite metric S_WB = S^+ exp(-alpha D_col)(1 - kappa u_edit)(1 - beta E/E_budget) penalizing collateral damage and budget sprawl.',
    caveats: 'Preprint; hyperparameter weights (alpha, kappa, beta) must be pre-registered.',
    localReproductionStatus: 'integrated_algorithm',
  },
  {
    id: 'src_hu_exploring_wsp',
    citation: 'Hu et al. (2026) — Exploring Weight-Space Programming: Capabilities, Generalization & Limitations',
    identifier: 'arXiv:2611.09382v1',
    reviewStatus: 'preprint',
    domain: 'weight_space',
    keyTakeawayForWorkbench: 'Distinguishes localized edits from cross-task generalization and highlights sensitivity to evaluation protocol.',
    caveats: 'Preprint; motivates the 7-tier scientific claim ladder.',
    localReproductionStatus: 'design_constraint_enforced',
  },
  {
    id: 'src_skianis_icl',
    citation: 'Skianis & Likas (2026) — Weight-Space Programming Writes In-Context Learning and Matches Fine-Tuning',
    identifier: 'arXiv:2611.26841v2',
    reviewStatus: 'preprint',
    domain: 'weight_space',
    keyTakeawayForWorkbench: 'Constructive weight editing matching fine-tuning performance under controlled settings.',
    caveats: 'Preprint; requires matched-budget & off-target retention checks.',
    localReproductionStatus: 'post_m2_backlog',
  },
  {
    id: 'src_fan_rewrite',
    citation: 'Fan et al. (2026) — Language Models Can Rewrite Their Own Weights',
    identifier: 'arXiv:2611.21885v2',
    reviewStatus: 'preprint',
    domain: 'weight_space',
    keyTakeawayForWorkbench: 'Investigates closed-loop self-rewriting architectures.',
    caveats: 'Preprint; autonomous neural self-rewriting deferred to Post-M2.',
    localReproductionStatus: 'post_m2_backlog',
  },
  {
    id: 'src_li_weightloop',
    citation: 'Li et al. (2026) — WeightLoop: Weight-Space Programming with Experimental Feedback',
    identifier: 'arXiv:2611.07319v2',
    reviewStatus: 'preprint',
    domain: 'weight_space',
    keyTakeawayForWorkbench: 'Iterative hypothesis-edit-measure feedback loops in weight space.',
    caveats: 'Preprint; inspires the Experiment Registry schema; full neural WeightLoop deferred to Post-M2.',
    localReproductionStatus: 'post_m2_backlog',
  },
  {
    id: 'src_li_weightcode',
    citation: 'Li et al. (2026) — WeightCode: Installing New Capabilities into Neural Networks via WSP',
    identifier: 'arXiv:2611.25476v1',
    reviewStatus: 'preprint',
    domain: 'weight_space',
    keyTakeawayForWorkbench: 'Programmatic capability installation into neural weights.',
    caveats: 'Preprint; deferred to Post-M2 research backlog.',
    localReproductionStatus: 'post_m2_backlog',
  },
  {
    id: 'src_mehta_iwsp',
    citation: 'Mehta et al. (2026) — Interpretable Weight-Space Programming (iWSP)',
    identifier: 'arXiv:2611.18114v1',
    reviewStatus: 'preprint',
    domain: 'weight_space',
    keyTakeawayForWorkbench: 'Transparent circuit construction & interpretable weight programming.',
    caveats: 'Preprint; mechanistic interpretability tools deferred to Post-M2.',
    localReproductionStatus: 'post_m2_backlog',
  },
  {
    id: 'src_bennington_qwen38',
    citation: 'Bennington et al. (8 Nov 2026) — Gradient-Free Weight Editing Reduces Overthinking in Qwen3.8-27B',
    identifier: 'Concept Country Working Paper v1',
    reviewStatus: 'working_paper',
    domain: 'weight_space',
    keyTakeawayForWorkbench: 'Reports +4.3 pp GPQA Diamond (-30% tokens) and +13.0 pp LiveCodeBench v6 (-29.2% tokens) on Qwen3.8-27B.',
    caveats: 'Unresolved BF16 vs Q8_0 GGUF execution ambiguity in v1 paper; flagged explicitly until resolved from original artifacts.',
    localReproductionStatus: 'logged_published_baseline',
  },
  {
    id: 'src_dwork_reusable_holdout',
    citation: 'Dwork et al. (2015) — The Reusable Holdout: Preserving Validity in Adaptive Data Analysis',
    identifier: 'Science 349(6248):636-638',
    reviewStatus: 'peer_reviewed',
    domain: 'evaluation_controls',
    keyTakeawayForWorkbench: 'Proves repeated queries against a holdout invalidate statistical generalization; mandates genuine 3-way split (Dev/Val/Evaluator-Only Final Test) instead of JS Object.freeze().',
    caveats: 'Requires strict evaluator process isolation.',
    localReproductionStatus: 'design_constraint_enforced',
  },
  {
    id: 'src_w3c_webcrypto_electron_sec',
    citation: 'W3C Web Cryptography API & Electron Security Checklist',
    identifier: 'W3C Rec / Electron Security Docs',
    reviewStatus: 'specification',
    domain: 'desktop_security',
    keyTakeawayForWorkbench: 'Mandates contextIsolation, sandbox, nodeIntegration: false, IPC sender validation, and realistic Web Crypto performance/memory semantics.',
    caveats: 'Hardware acceleration is runtime-dependent.',
    localReproductionStatus: 'design_constraint_enforced',
  },
];

// ============================================================================
// 3. Lightweight Versioned JSON Experiment Registry
// ============================================================================

export interface ExperimentRegistryRecord {
  schema: 'rea.experiment_record.v1';
  experimentId: string;
  domain: 'software_space' | 'weight_space';
  title: string;
  hypothesis: string;
  claimTier: ScientificClaimTier;
  epistemicTag: 'MEASURED_LIVE' | 'DETERMINISTIC_ALGEBRA' | 'NF4_SIMULATION' | 'ANALYTICAL_ESTIMATE' | 'PUBLISHED_PREPRINT';
  targetRevision: string;
  baselinesAndControls: string[];
  keyMetrics: Record<string, string | number | boolean>;
  rejectedCandidatesCount: number;
  outcome: 'confirmed_within_scope' | 'null_or_rejected_valid_outcome' | 'analytical_only';
  limitations: string;
}

export function buildDefaultExperimentRegistry(): ExperimentRegistryRecord[] {
  return [
    {
      schema: 'rea.experiment_record.v1',
      experimentId: 'exp_m2_nf4_fwsp_001',
      domain: 'weight_space',
      title: 'Deterministic LoRA + Dettmers NF4/DQ & FWSP OrthGate Verification',
      hypothesis: 'Exact 16-bin NF4 quantization matches Dettmers DQ bit overhead (0.127 bits/param) and OrthGate zeroes keep-subspace projection residual (<1e-9).',
      claimTier: 'weight_modification',
      epistemicTag: 'NF4_SIMULATION',
      targetRevision: 'lib/weight-space-lab.ts@m2.5a',
      baselinesAndControls: ['Unquantized FP64 analytical reference', 'FWSP O1-O4 without OrthGate'],
      keyMetrics: {
        dqBitsPerParam: 0.126953,
        orthGateResidualMax: '< 1e-9',
        fwspOperatorsTested: 4,
      },
      rejectedCandidatesCount: 0,
      outcome: 'confirmed_within_scope',
      limitations: 'Pure-TypeScript forward/reconstruction simulation; no GPU gradient backpropagation.',
    },
    {
      schema: 'rea.experiment_record.v1',
      experimentId: 'exp_m2_qwen35_matrix_002',
      domain: 'weight_space',
      title: 'Qwen3.5-0.8B Frozen-Decoding Baseline vs. WSP & Matched Controls',
      hypothesis: 'Under locked decoding (temp=0, thinking=disabled, maxTokens=2048), targeted 2-tensor WSP maintains higher WeightBench S_WB than LoRA due to lower collateral damage D_col.',
      claimTier: 'capability_retention',
      epistemicTag: 'PUBLISHED_PREPRINT',
      targetRevision: 'RikiyaT/Qwen3.5-0.8B-weight-space-programming@d1671a178705bcab7644806d23c535517f35723b',
      baselinesAndControls: ['Qwen/Qwen3.5-0.8B@2fc06364', 'LoRA control (Yang et al.)', 'Matched-budget random control (Ling et al.)'],
      keyMetrics: {
        wspCollateralDamage: 0.02,
        loraCollateralDamage: 0.92,
        modifiedBf16Values: 130_188,
      },
      rejectedCandidatesCount: 1,
      outcome: 'confirmed_within_scope',
      limitations: 'Published preprint metrics until executed locally via connected llama.cpp/Python runtime.',
    },
    {
      schema: 'rea.experiment_record.v1',
      experimentId: 'exp_m2_qwen38_hybrid_003',
      domain: 'weight_space',
      title: 'Qwen3.8-27B Hybrid Attention (48 DeltaNet / 16 Full) 14-Component Memory Model',
      hypothesis: 'Separating 16 full-attention KV-cache layers from 48 O(1) Gated DeltaNet recurrent-state layers yields realistic memory scaling across inference, training, merging, and export.',
      claimTier: 'weight_modification',
      epistemicTag: 'ANALYTICAL_ESTIMATE',
      targetRevision: 'Qwen/Qwen3.8-27B@37561816',
      baselinesAndControls: ['Homogeneous 64-layer full-attention naive estimate (rejected)'],
      keyMetrics: {
        linearAttentionLayers: 48,
        fullAttentionLayers: 16,
        kvHeads: 4,
        headDim: 256,
        maxPositions: 262_144,
      },
      rejectedCandidatesCount: 1,
      outcome: 'analytical_only',
      limitations: 'Analytical model only; live 27B measurement requires a 24-80 GB GPU host.',
    },
    {
      schema: 'rea.experiment_record.v1',
      experimentId: 'exp_m2_rsi_static_rules_004',
      domain: 'software_space',
      title: 'Bounded 3-Way Split Static-Rule RSI with Isolated Subprocess Final Test',
      hypothesis: 'Candidate rule mutation beats baseline on Validation F1 by >= +0.05 with zero regressions and transfers to an evaluator-only Final Test set screened for family & trigram leakage.',
      claimTier: 'task_improvement',
      epistemicTag: 'MEASURED_LIVE',
      targetRevision: 'scripts/rsi-final-evaluator.ts@m2.5d',
      baselinesAndControls: ['rule_v0_baseline', 'rule_cand_overbroad (rejected)', 'rule_cand_noop (rejected)'],
      keyMetrics: {
        preRegisteredMinDeltaF1: 0.05,
        contaminationClean: true,
        isolatedFinalEvaluator: true,
      },
      rejectedCandidatesCount: 2,
      outcome: 'confirmed_within_scope',
      limitations: 'Scoped strictly to static JS/Electron regex heuristics; does not claim general recursive self-improvement (Tier 7).',
    },
  ];
}

// ============================================================================
// 4. Canonical Verification Manifest & Safe Export Engines (.json / .md / .html)
// ============================================================================

export interface VerificationArtifactRef {
  id: string;
  label: string;
  relativePath: string;
  sha256: string;
  byteLength: number;
}

export interface HostVerificationRunReport {
  schema: string;
  runId?: string;
  startedAt: string;
  completedAt: string;
  gitCommitSha?: string;
  gitDirty?: boolean;
  lockfileSha256?: string;
  measuredHost: {
    hostname: string;
    platform: string;
    arch: string;
    osRelease: string;
    nodeVersion: string;
  };
  hostReadinessScore: number;
  hostReadinessStatus: string;
  summary: {
    passed: number;
    failed: number;
    skipped: number;
    total: number;
  };
  persistedArtifacts?: VerificationArtifactRef[];
  items: {
    id: string;
    label: string;
    status: 'passed' | 'failed' | 'skipped';
    reason: string;
    command?: string;
    exitCode?: number | null;
    durationMs?: number;
    inputSha256?: string;
    outputSha256?: string;
    outputArtifactPath?: string;
    details?: Record<string, unknown>;
  }[];
}

export interface CanonicalAuditBundle {
  schema: 'rea.canonical_audit_manifest.v2';
  generatedAt: string;
  baselineCommitSha: string;
  trackA_liveHostReport: HostVerificationRunReport | null;
  trackA_isHistoricalSnapshot: boolean;
  trackB_engineeringLedger: MilestoneLedgerEntry[];
  experimentRegistry: ExperimentRegistryRecord[];
  researchSourceRegistry: ResearchSourceEntry[];
}

export function escapeHtml(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function computeCanonicalBundleDigest(bundle: CanonicalAuditBundle): string {
  return sha256Utf8(JSON.stringify(bundle));
}

/**
 * Generates canonical JSON export. Integrity is verified externally against this exact file
 * by `scripts/verify-manifest.ts` (zero self-referential circular hashes).
 */
export function exportAuditBundleJson(bundle: CanonicalAuditBundle): {
  jsonText: string;
  canonicalSha256: string;
} {
  const jsonText = `${JSON.stringify(bundle, null, 2)}\n`;
  return {
    jsonText,
    canonicalSha256: sha256Utf8(jsonText),
  };
}

/**
 * Generates a Markdown audit dossier referencing the external canonical JSON manifest digest.
 */
export function exportAuditBundleMarkdown(
  bundle: CanonicalAuditBundle,
  externalManifestSha256: string
): string {
  const lines: string[] = [
    '# REA Native Research Workbench — Dual-Track Audit & Milestone Ledger',
    '',
    `- **Generated At**: \`${bundle.generatedAt}\``,
    `- **Baseline Commit**: \`${bundle.baselineCommitSha}\``,
    `- **External Canonical Manifest SHA-256**: \`${externalManifestSha256}\``,
    `- **Independent Verification Command**: \`npm run verify:manifest\``,
    '',
    '## Track A — Live Measured Host Verification Proofs',
    '',
  ];

  if (bundle.trackA_liveHostReport) {
    const rep = bundle.trackA_liveHostReport;
    lines.push(
      `- **Host**: \`${rep.measuredHost.platform}/${rep.measuredHost.arch}\` (Node \`${rep.measuredHost.nodeVersion}\`, kernel \`${rep.measuredHost.osRelease}\`)`,
      `- **Run Timestamp**: \`${rep.completedAt}\` ${bundle.trackA_isHistoricalSnapshot ? '*(Archived Historical Snapshot)*' : '*(Current Host Run)*'}`,
      `- **Summary**: \`${rep.summary.passed} passed · ${rep.summary.failed} failed · ${rep.summary.skipped} skipped (${rep.summary.total} total)\``,
      '',
      '| Check ID | Status | Output SHA-256 | Measured Evidence / Reason |',
      '| :--- | :--- | :--- | :--- |'
    );
    for (const item of rep.items) {
      lines.push(
        `| \`${item.id}\` | **${item.status.toUpperCase()}** | \`${item.outputSha256 ? item.outputSha256.slice(0, 16) + '…' : 'n/a'}\` | ${item.reason.replace(/\|/g, '\\|')} |`
      );
    }
  } else {
    lines.push('_No verification-report.json measured on this host yet. Run `npm run test:verify`._');
  }

  lines.push(
    '',
    '## Track B — Engineering Milestone Lifecycle Ledger (8-State Taxonomy)',
    '',
    '| ID | Phase | Lifecycle State | Deliverable | Limitations |',
    '| :--- | :--- | :--- | :--- | :--- |'
  );
  for (const m of bundle.trackB_engineeringLedger) {
    lines.push(
      `| \`${m.id}\` | \`${m.phase}\` | **${m.lifecycleState}** | ${m.title.replace(/\|/g, '\\|')} | ${m.sixAxis.limitations.replace(/\|/g, '\\|')} |`
    );
  }

  lines.push(
    '',
    '## Experiment Registry (7-Tier Scientific Claim Ladder)',
    '',
    '| Experiment ID | Domain | Claim Tier | Epistemic Tag | Outcome |',
    '| :--- | :--- | :--- | :--- | :--- |'
  );
  for (const exp of bundle.experimentRegistry) {
    lines.push(
      `| \`${exp.experimentId}\` | \`${exp.domain}\` | \`${exp.claimTier}\` | \`${exp.epistemicTag}\` | \`${exp.outcome}\` |`
    );
  }

  lines.push(
    '',
    '## Pinned Research Source Registry',
    '',
    '| Source | Identifier | Review Status | Local Status |',
    '| :--- | :--- | :--- | :--- |'
  );
  for (const src of bundle.researchSourceRegistry) {
    lines.push(
      `| ${src.citation.replace(/\|/g, '\\|')} | \`${src.identifier}\` | \`${src.reviewStatus}\` | \`${src.localReproductionStatus}\` |`
    );
  }

  return `${lines.join('\n')}\n`;
}

/**
 * Generates a self-contained, zero-external-dependency, strictly HTML-escaped standalone dossier
 * referencing the external canonical manifest digest (no circular self-hash).
 */
export function exportAuditBundleHtml(
  bundle: CanonicalAuditBundle,
  externalManifestSha256: string
): string {
  const rep = bundle.trackA_liveHostReport;
  const trackARows = rep
    ? rep.items
        .map(
          (i) => `<tr>
            <td><code>${escapeHtml(i.id)}</code></td>
            <td><strong>${escapeHtml(i.status.toUpperCase())}</strong></td>
            <td><code>${escapeHtml(i.outputSha256 || 'n/a')}</code></td>
            <td>${escapeHtml(i.reason)}</td>
          </tr>`
        )
        .join('\n')
    : `<tr><td colspan="4">No measured verification report found. Run <code>npm run test:verify</code>.</td></tr>`;

  const trackBRows = bundle.trackB_engineeringLedger
    .map(
      (m) => `<tr>
        <td><code>${escapeHtml(m.id)}</code></td>
        <td><code>${escapeHtml(m.lifecycleState)}</code></td>
        <td>${escapeHtml(m.title)}</td>
        <td>${escapeHtml(m.sixAxis.measured)}</td>
        <td>${escapeHtml(m.sixAxis.limitations)}</td>
      </tr>`
    )
    .join('\n');

  const expRows = bundle.experimentRegistry
    .map(
      (e) => `<tr>
        <td><code>${escapeHtml(e.experimentId)}</code></td>
        <td><code>${escapeHtml(e.claimTier)}</code></td>
        <td><code>${escapeHtml(e.epistemicTag)}</code></td>
        <td>${escapeHtml(e.title)}</td>
        <td>${escapeHtml(e.limitations)}</td>
      </tr>`
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>REA Native Research Workbench — Audit Dossier</title>
  <style>
    body { font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; background: #0a0d14; color: #e2e8f0; margin: 0; padding: 32px; line-height: 1.5; }
    main { max-width: 1120px; margin: 0 auto; }
    h1, h2 { color: #f8fafc; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; background: #1e293b; padding: 2px 6px; border-radius: 4px; }
    .meta { background: #111622; border: 1px solid #1e293b; border-radius: 8px; padding: 16px; margin-bottom: 24px; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 28px; font-size: 13px; background: #111622; }
    th, td { border: 1px solid #1e293b; padding: 10px 12px; text-align: left; vertical-align: top; }
    th { background: #161d2d; color: #94a3b8; font-weight: 600; }
  </style>
</head>
<body>
  <main>
    <h1>REA Native Research Workbench — Dual-Track Audit Dossier</h1>
    <div class="meta">
      <div><strong>Generated At:</strong> <code>${escapeHtml(bundle.generatedAt)}</code></div>
      <div><strong>Baseline Commit:</strong> <code>${escapeHtml(bundle.baselineCommitSha)}</code></div>
      <div><strong>External Canonical Manifest SHA-256:</strong> <code>${escapeHtml(externalManifestSha256)}</code></div>
      <div><strong>Independent Verification:</strong> Run <code>npm run verify:manifest</code> against the external JSON manifest.</div>
    </div>
    <h2>Track A — Live Measured Host Verification Proofs</h2>
    <table>
      <thead><tr><th>Check ID</th><th>Status</th><th>Output SHA-256</th><th>Evidence / Reason</th></tr></thead>
      <tbody>${trackARows}</tbody>
    </table>
    <h2>Track B — Engineering Milestone Lifecycle Ledger</h2>
    <table>
      <thead><tr><th>ID</th><th>State</th><th>Deliverable</th><th>Measured</th><th>Limitations</th></tr></thead>
      <tbody>${trackBRows}</tbody>
    </table>
    <h2>Experiment Registry (7-Tier Scientific Claim Ladder)</h2>
    <table>
      <thead><tr><th>Experiment</th><th>Claim Tier</th><th>Epistemic Tag</th><th>Title</th><th>Limitations</th></tr></thead>
      <tbody>${expRows}</tbody>
    </table>
  </main>
</body>
</html>
`;
}
