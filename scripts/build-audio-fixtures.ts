import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

interface FixtureSpec {
  id: string;
  snrDb: number | null;
  text: string;
  langHint: 'hinglish' | 'tanglish' | 'en';
}

const SPECS: FixtureSpec[] = [
  {
    id: 's1-clean',
    snrDb: null,
    text: 'Sharma ji ko do kilo chawal udhaar likh do',
    langHint: 'hinglish',
  },
  {
    id: 's1-snr15',
    snrDb: 15,
    text: 'Sharma ji ko do kilo chawal udhaar likh do',
    langHint: 'hinglish',
  },
  {
    id: 's1-snr10',
    snrDb: 10,
    text: 'Sharma ji ko do kilo chawal udhaar likh do',
    langHint: 'hinglish',
  },
  {
    id: 's1-snr5',
    snrDb: 5,
    text: 'Sharma ji ko do kilo chawal udhaar likh do',
    langHint: 'hinglish',
  },
  {
    id: 's3-tanglish-clean',
    snrDb: null,
    text: 'Murugan Annan, toor dal stock evvalavu irukku?',
    langHint: 'tanglish',
  },
  {
    id: 's3-tanglish-snr10',
    snrDb: 10,
    text: 'Murugan Annan, toor dal stock evvalavu irukku?',
    langHint: 'tanglish',
  },
];

function nextRand(seed: number): number {
  return (seed * 1664525 + 1013904223) >>> 0;
}

function buildMixedWavBuffer(durationSec: number, snrDb: number | null): Buffer {
  const sampleRate = 16_000;
  const numSamples = Math.floor(sampleRate * durationSec);
  const pcm = Buffer.alloc(44 + numSamples * 2);

  // RIFF header (16kHz, 16-bit mono PCM)
  pcm.write('RIFF', 0);
  pcm.writeUInt32LE(36 + numSamples * 2, 4);
  pcm.write('WAVE', 8);
  pcm.write('fmt ', 12);
  pcm.writeUInt32LE(16, 16);
  pcm.writeUInt16LE(1, 20);
  pcm.writeUInt16LE(1, 22);
  pcm.writeUInt32LE(sampleRate, 24);
  pcm.writeUInt32LE(sampleRate * 2, 28);
  pcm.writeUInt16LE(2, 32);
  pcm.writeUInt16LE(16, 34);
  pcm.write('data', 36);
  pcm.writeUInt32LE(numSamples * 2, 40);

  const signalAmp = 9000;
  const noiseScale = snrDb === null ? 0 : signalAmp / Math.pow(10, snrDb / 20);
  let rand = 42;
  for (let i = 0; i < numSamples; i += 1) {
    rand = nextRand(rand);
    const white = (rand / 0xffffffff) * 2 - 1;
    const carrier = Math.sin((2 * Math.PI * 220 * i) / sampleRate);
    const sample = Math.max(
      -32767,
      Math.min(32767, Math.round(carrier * signalAmp + white * noiseScale)),
    );
    pcm.writeInt16LE(sample, 44 + i * 2);
  }
  return pcm;
}

function main(): void {
  const outDir = resolve('fixtures/audio');
  mkdirSync(outDir, { recursive: true });
  const entries = SPECS.map((spec) => {
    const file = `${spec.id}.wav`;
    writeFileSync(resolve(outDir, file), buildMixedWavBuffer(0.6, spec.snrDb));
    return { ...spec, file };
  });
  writeFileSync(resolve(outDir, 'manifest.json'), JSON.stringify({ fixtures: entries }, null, 2));
  process.stdout.write(`Generated ${entries.length} PCM/SNR fixtures in ${outDir}\n`);
}

main();
