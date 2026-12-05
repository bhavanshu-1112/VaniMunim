import { pathToFileURL } from 'node:url';
import { PRICING_CONFIG } from '../apps/server/src/config/pricing.js';

export interface EvalCostEstimate {
  scenarioRuns: number;
  estInputTokensPerRun: number;
  estOutputTokensPerRun: number;
  estUsd: number;
}

export function estimateEvalLiveCost(runs?: number): EvalCostEstimate {
  const scenarioRuns = Math.max(1, runs ?? Number(process.env.EVAL_MAX_RUNS ?? 6));
  const estInputTokensPerRun = 1_200;
  const estOutputTokensPerRun = 450;
  const totalIn = scenarioRuns * estInputTokensPerRun;
  const totalOut = scenarioRuns * estOutputTokensPerRun;
  const estUsd =
    (totalIn / 1_000_000) * PRICING_CONFIG.inputTokenPerMillionUsd +
    (totalOut / 1_000_000) * PRICING_CONFIG.outputAudioTokenPerMillionUsd;
  return {
    scenarioRuns,
    estInputTokensPerRun,
    estOutputTokensPerRun,
    estUsd: Number(estUsd.toFixed(6)),
  };
}

function main(): void {
  const est = estimateEvalLiveCost();
  process.stdout.write(
    [
      '=== VaniMunim Live Eval Cost Estimate (Dry-Run) ===',
      `Model: ${process.env.GEMINI_LIVE_MODEL ?? 'gemini-live-2.5-flash-native-audio'}`,
      `Scenario runs (EVAL_MAX_RUNS): ${est.scenarioRuns}`,
      `Estimated tokens/run: ${est.estInputTokensPerRun} in / ${est.estOutputTokensPerRun} audio-out`,
      `Estimated total USD: $${est.estUsd.toFixed(4)} (Budget cap SPEND_CAP_USD=${process.env.SPEND_CAP_USD ?? '15'})`,
      '',
    ].join('\n'),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
