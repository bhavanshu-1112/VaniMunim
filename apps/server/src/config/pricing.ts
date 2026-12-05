/**
 * Configurable Gemini Live & Google Cloud pricing constants.
 * Source links:
 *   - https://ai.google.dev/gemini-api/docs/pricing
 *   - https://cloud.google.com/vertex-ai/generative-ai/pricing
 * NOTE: Verify current pricing in the Google Cloud Pricing Calculator before production runs.
 */
export interface PricingConfig {
  sourceNote: string;
  inputTokenPerMillionUsd: number;
  outputAudioTokenPerMillionUsd: number;
  audioInputPerMinuteUsd: number;
  audioOutputPerMinuteUsd: number;
  cloudRunVcpuPerSecUsd: number;
  cloudSqlDailyUsd: number;
}

export const PRICING_CONFIG: PricingConfig = {
  sourceNote: 'Verify current pricing at https://cloud.google.com/vertex-ai/generative-ai/pricing',
  inputTokenPerMillionUsd: Number(process.env.PRICE_INPUT_TOKEN_1M_USD ?? 0.35),
  outputAudioTokenPerMillionUsd: Number(process.env.PRICE_OUTPUT_AUDIO_1M_USD ?? 2.1),
  audioInputPerMinuteUsd: Number(process.env.PRICE_AUDIO_IN_MIN_USD ?? 0.004),
  audioOutputPerMinuteUsd: Number(process.env.PRICE_AUDIO_OUT_MIN_USD ?? 0.016),
  cloudRunVcpuPerSecUsd: Number(process.env.PRICE_CLOUD_RUN_VCPU_SEC_USD ?? 0.000024),
  cloudSqlDailyUsd: Number(process.env.PRICE_CLOUD_SQL_DAILY_USD ?? 0.35),
};

export function estimateUsageCostUsdMicros(params: {
  audioSeconds: number;
  inputTokens: number;
  outputTokens: number;
}): number {
  const tokenUsd =
    (params.inputTokens / 1_000_000) * PRICING_CONFIG.inputTokenPerMillionUsd +
    (params.outputTokens / 1_000_000) * PRICING_CONFIG.outputAudioTokenPerMillionUsd;
  const audioUsd =
    (params.audioSeconds / 60) *
    (PRICING_CONFIG.audioInputPerMinuteUsd + PRICING_CONFIG.audioOutputPerMinuteUsd);
  return Math.max(1, Math.round((tokenUsd + audioUsd) * 1_000_000));
}
