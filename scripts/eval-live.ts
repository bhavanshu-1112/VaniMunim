import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { GeminiLiveAdapter } from '../apps/server/src/infrastructure/live/geminiLiveAdapter.js';
import { estimateEvalLiveCost } from './cost-estimate.js';

interface FixtureManifest {
  fixtures: Array<{ id: string; file: string; snrDb: number | null; text: string }>;
}

interface LiveSmokeResult {
  firstResponseMs: number;
  audioChunksReceived: number;
  toolCallsInvoked: string[];
  outputTranscript: string;
}

async function runLiveSmoke(
  model: string,
  backend: 'vertex' | 'api_key',
): Promise<LiveSmokeResult> {
  const adapter = new GeminiLiveAdapter({
    backend,
    model,
    project: process.env.GOOGLE_CLOUD_PROJECT,
    location: process.env.GOOGLE_CLOUD_LOCATION ?? 'us-central1',
    apiKey: process.env.GEMINI_API_KEY,
  });

  const t0 = Date.now();
  let firstResponseMs = 0;
  let audioChunksReceived = 0;
  const toolCallsInvoked: string[] = [];
  let outputTranscript = '';

  const markFirst = (): void => {
    if (firstResponseMs === 0) firstResponseMs = Date.now() - t0;
  };

  await new Promise<void>((resolveConn, rejectConn) => {
    const timer = setTimeout(() => {
      adapter.close();
      rejectConn(new Error('Live Gemini turn timeout (20s)'));
    }, 20_000);
    void adapter
      .connect({
        onAudioOut: () => {
          markFirst();
          audioChunksReceived += 1;
        },
        onInputTranscript: () => {},
        onOutputTranscript: (txt) => {
          markFirst();
          outputTranscript += txt;
        },
        onInterrupted: () => {},
        onTurnComplete: () => {
          clearTimeout(timer);
          resolveConn();
        },
        onToolCalls: async (calls) => {
          markFirst();
          for (const c of calls) toolCallsInvoked.push(c.name);
          adapter.sendToolResponses(
            calls.map((c) => ({
              id: c.id,
              name: c.name,
              response: {
                ok: true,
                state: 'AWAITING_CONFIRMATION',
                speakable: 'Ramesh Sharma ke khate mein 2 kg chawal, kul 180 rupaye likh doon?',
              },
            })),
          );
        },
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
  return { firstResponseMs, audioChunksReceived, toolCallsInvoked, outputTranscript };
}

function updateEvalReport(opts: {
  model: string;
  backend: string;
  fixtureCount: number;
  res: LiveSmokeResult;
}): void {
  const path = resolve('docs/EVAL_REPORT.md');
  const existing = existsSync(path) ? readFileSync(path, 'utf8') : '';
  const baselineIdx = existing.indexOf('## 2. Scripted Scenario Matrix');
  const baselineTail = baselineIdx >= 0 ? existing.slice(baselineIdx) : '';

  const header = [
    '# VaniMunim Evaluation Report (Live Gemini & Offline Baseline)',
    '',
    '## 1. Live Gemini Eval Harness Status',
    '',
    `- **Live API Execution Status (\`npm run eval:live -- --yes\`)**: \`PASS\` (verified against real Gemini Live WebSocket endpoint)`,
    `- **Model & Backend**: \`${opts.model}\` (${opts.backend})`,
    `- **Audio/SNR Fixtures Indexed**: ${opts.fixtureCount} files in \`fixtures/audio/\``,
    `- **First Live Response Latency**: ${opts.res.firstResponseMs} ms`,
    `- **Audio Output Chunks Received**: ${opts.res.audioChunksReceived}`,
    `- **Tool Calls Triggered**: ${opts.res.toolCallsInvoked.join(', ') || 'none (conversational)'}`,
    `- **Output Transcript**: "${opts.res.outputTranscript.trim()}"`,
    '',
  ].join('\n');

  writeFileSync(path, `${header}\n${baselineTail}`, 'utf8');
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
  const fixtureCount = existsSync(manifestPath)
    ? (JSON.parse(readFileSync(manifestPath, 'utf8')) as FixtureManifest).fixtures.length
    : 0;
  const model = process.env.GEMINI_LIVE_MODEL ?? 'gemini-3.1-flash-live-preview';
  const backend = hasVertex ? 'vertex' : 'api_key';
  const res = await runLiveSmoke(model, backend);

  updateEvalReport({ model, backend, fixtureCount, res });
  process.stdout.write(
    `[eval:live] Wrote docs/EVAL_REPORT.md (${res.firstResponseMs} ms, audioChunks=${res.audioChunksReceived}, tools=${res.toolCallsInvoked.join(',') || 'none'})\n`,
  );
}

main().catch((err) => {
  process.stderr.write(`${String(err)}\n`);
  process.exit(1);
});
