/**
 * Isolated External Evaluator Process for Bounded Static-Rule RSI (Milestone 2 — M2.5D).
 *
 * Isolation Guarantee:
 * - The Final Test samples below exist ONLY inside this standalone evaluator script and are
 *   NEVER imported into UI bundles, candidate generators, or prompt templates.
 * - Executes in a separate OS subprocess (`tsx scripts/rsi-final-evaluator.ts`) with bounded
 *   timeout and zero network/archive/key access.
 * - Audits exact SHA-256, family, and character 3-gram Jaccard contamination against Dev & Validation
 *   before scoring baseline vs. candidate once on Final Test.
 */

import fs from 'node:fs';
import {
  auditSplitContamination,
  evaluateRuleOnSamples,
  RSI_BASELINE_RULE,
  RSI_DEV_SAMPLES,
  RSI_VALIDATION_SAMPLES,
  type RsiRuleCandidate,
  type RsiSampleCase,
} from '../lib/weight-space-lab';
import { sha256Utf8 } from '../lib/sha256';

const EVALUATOR_ONLY_FINAL_TEST_SAMPLES: readonly RsiSampleCase[] = [
  {
    id: 'final_01',
    family: 'fam_final_vm_ctor',
    split: 'final_test',
    codeSnippet: 'const runDynamic = new Function("ctx", "return ctx.token");',
    expectedSuspicious: true,
  },
  {
    id: 'final_02',
    family: 'fam_final_websec_off',
    split: 'final_test',
    codeSnippet: 'const prefs = { sandbox: false, webSecurity: false, preload: "./p.js" };',
    expectedSuspicious: true,
  },
  {
    id: 'final_03',
    family: 'fam_final_shell_spawn',
    split: 'final_test',
    codeSnippet: 'spawn("cmd.exe", ["/c", userArg], { shell: true, stdio: "inherit" });',
    expectedSuspicious: true,
  },
  {
    id: 'final_04',
    family: 'fam_final_benign_hex',
    split: 'final_test',
    codeSnippet: 'export function toHex(n) { return (n >>> 0).toString(16).padStart(8, "0"); }',
    expectedSuspicious: false,
  },
  {
    id: 'final_05',
    family: 'fam_final_benign_sort',
    split: 'final_test',
    codeSnippet: 'const ordered = [...names].sort((a, b) => a.localeCompare(b));',
    expectedSuspicious: false,
  },
];

function readCandidateInput(): RsiRuleCandidate {
  const argIdx = process.argv.indexOf('--candidate-json');
  let raw = '';
  if (argIdx !== -1 && process.argv[argIdx + 1]) {
    raw = process.argv[argIdx + 1];
  } else {
    raw = fs.readFileSync(0, 'utf8').trim();
  }
  if (!raw) {
    throw new Error('Expected candidate JSON via --candidate-json or stdin.');
  }
  const parsed = JSON.parse(raw) as Partial<RsiRuleCandidate>;
  if (
    typeof parsed.id !== 'string' ||
    typeof parsed.name !== 'string' ||
    !Array.isArray(parsed.patterns) ||
    parsed.patterns.length === 0 ||
    parsed.patterns.length > 24 ||
    !parsed.patterns.every((p) => typeof p === 'string' && p.length > 0 && p.length <= 160) ||
    typeof parsed.minMatches !== 'number' ||
    parsed.minMatches < 1
  ) {
    throw new Error('Malformed RsiRuleCandidate payload.');
  }
  return {
    id: parsed.id,
    name: parsed.name,
    description: typeof parsed.description === 'string' ? parsed.description : '',
    patterns: parsed.patterns,
    minMatches: Math.floor(parsed.minMatches),
  };
}

function main() {
  const candidate = readCandidateInput();

  const devVsFinal = auditSplitContamination(RSI_DEV_SAMPLES, EVALUATOR_ONLY_FINAL_TEST_SAMPLES);
  const valVsFinal = auditSplitContamination(RSI_VALIDATION_SAMPLES, EVALUATOR_ONLY_FINAL_TEST_SAMPLES);

  if (!devVsFinal.clean || !valVsFinal.clean) {
    console.log(
      JSON.stringify(
        {
          ok: false,
          error: 'Contamination detected between Final Test set and Dev/Validation sets.',
          devVsFinal,
          valVsFinal,
        },
        null,
        2
      )
    );
    process.exit(2);
  }

  const baselineEval = evaluateRuleOnSamples(RSI_BASELINE_RULE, EVALUATOR_ONLY_FINAL_TEST_SAMPLES);
  const candidateEval = evaluateRuleOnSamples(candidate, EVALUATOR_ONLY_FINAL_TEST_SAMPLES);

  let regressions = 0;
  for (let i = 0; i < EVALUATOR_ONLY_FINAL_TEST_SAMPLES.length; i++) {
    const exp = EVALUATOR_ONLY_FINAL_TEST_SAMPLES[i].expectedSuspicious;
    if (baselineEval.predictions[i] === exp && candidateEval.predictions[i] !== exp) {
      regressions++;
    }
  }

  const deltaF1 = Number((candidateEval.f1 - baselineEval.f1).toFixed(4));
  const improved = regressions === 0 && deltaF1 >= 0.05;

  const output = {
    schema: 'rea.rsi_isolated_final_eval.v1',
    ok: true,
    isolatedProcessPid: process.pid,
    candidateId: candidate.id,
    candidateName: candidate.name,
    contaminationClean: true,
    finalTestSampleCount: EVALUATOR_ONLY_FINAL_TEST_SAMPLES.length,
    finalTestSplitSha256: sha256Utf8(JSON.stringify(EVALUATOR_ONLY_FINAL_TEST_SAMPLES)),
    baselineFinalF1: baselineEval.f1,
    candidateFinalF1: candidateEval.f1,
    candidateFinalPrecision: candidateEval.precision,
    candidateFinalRecall: candidateEval.recall,
    deltaF1,
    baselineRegressions: regressions,
    improved,
  };

  console.log(JSON.stringify(output, null, 2));
}

try {
  main();
} catch (err) {
  console.error(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Evaluator error' }));
  process.exit(1);
}
