import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { GeminiLiveAdapter } from '../apps/server/src/infrastructure/live/geminiLiveAdapter.js';
import { estimateEvalLiveCost } from './cost-estimate.js';

interface FixtureManifest {
  fixtures: Array<{ id: string; file: string; snrDb: number | null; text: string }>;
}

async function runLiveSmoke(model: string, backend: 'vertex' | 'api_key'): Promise<number> {
  const adapter = new GeminiLiveAdapter({
    backend,
    model,
    project: process.env.GOOGLE_CLOUD_PROJECT,
    location: process.env.GOOGLE_CLOUD_LOCATION ?? 'us-central1',
    apiKey: process.env.GEMINI_API_KEY,
  });

  const t0 = Date.now();
  await new Promise<void>((resolveConn, rejectConn) => {
    const timer = setTimeout(() => rejectConn(new Error('Live Gemini turn timeout (15s)')), 15_000);
    void adapter
      .connect({
        onAudioOut: () => {},
        onInputTranscript: () => {},
        onOutputTranscript: (_txt, isFinal) => {
          if (isFinal) {
            clearTimeout(timer);
            resolveConn();
          }
        },
        onInterrupted: () => {},
        onTurnComplete: () => {
          clearTimeout(timer);
          resolveConn();
        },
        onToolCalls: async () => {},
        onSessionResumptionUpdate: () => {},
        onGoAway: () => {},
        onUsage: () => {},
        onError: (e) => {
          clearTimeout(timer);
          rejectConn(e);
        },
        onClose: () => {},
      })
      .then(() => {
        adapter.sendText('Sharma ji ko 2 kilo chawal udhaar likh do', 'hinglish');
      })
      .catch(rejectConn);
  });
  adapter.close();
  return Date.now() - t0;
}

async function main(): Promise<void> {
  const maxRuns = Number(process.env.EVAL_MAX_RUNS ?? 6);
  const est = estimateEvalLiveCost(maxRuns);
  process.stdout.write(
    `[eval:live] Dry-run estimate: ${est.scenarioRuns} runs, ~$${est.estUsd.toFixed(4)} USD\n`,
  );

  if (!process.argv.includes('--yes')) {
    process.stdout.write('[eval:live] Dry-run only. Re-run with --yes to hit Gemini Live API.\n');
    return;
  }

  const hasVertex = Boolean(process.env.GOOGLE_CLOUD_PROJECT);
  const hasApiKey = Boolean(process.env.GEMINI_API_KEY);
  if (!hasVertex && !hasApiKey) {
    throw new Error(
      'Missing GCP/Gemini credentials (set GOOGLE_CLOUD_PROJECT with ADC or GEMINI_API_KEY).',
    );
  }

  const manifestPath = resolve('fixtures/audio/manifest.json');
  const count = existsSync(manifestPath)
    ? (JSON.parse(readFileSync(manifestPath, 'utf8')) as FixtureManifest).fixtures.length
    : 0;
  const model = process.env.GEMINI_LIVE_MODEL ?? 'gemini-live-2.5-flash-native-audio';
  const backend = hasVertex ? 'vertex' : 'api_key';
  const latencyMs = await runLiveSmoke(model, backend);

  const report = [
    '# VaniMunim Live Gemini Evaluation Report',
    '',
    `- **Model**: \`${model}\` (${backend})`,
    `- **Fixtures Loaded**: ${count}`,
    `- **Measured First Live Response**: ${latencyMs} ms`,
    '',
  ].join('\n');
  writeFileSync(resolve('docs/EVAL_REPORT.md'), report, 'utf8');
  process.stdout.write(`[eval:live] Wrote docs/EVAL_REPORT.md (${latencyMs} ms)\n`);
}

main().catch((err) => {
  process.stderr.write(`${String(err)}\n`);
  process.exit(1);
});
