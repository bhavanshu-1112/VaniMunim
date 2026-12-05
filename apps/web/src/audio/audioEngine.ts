function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary);
}

function base64ToInt16(b64: string): Int16Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer);
}

export class VoiceAudioEngine {
  private ctx: AudioContext | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private stream: MediaStream | null = null;
  private nextPlayTime = 0;
  private activeSources: Set<AudioBufferSourceNode> = new Set();
  private seq = 0;

  async startMic(onFrame: (base64Pcm16k: string, seq: number, rms: number) => void): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('NO_MIC_DEVICE');
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
    });
    this.stream = stream;
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    await ctx.audioWorklet.addModule('/pcm-capture-processor.js');
    const source = ctx.createMediaStreamSource(stream);
    const worklet = new AudioWorkletNode(ctx, 'pcm-capture-processor');
    worklet.port.onmessage = (ev: MessageEvent<{ pcm: ArrayBuffer; rms: number }>) => {
      this.seq += 1;
      onFrame(bytesToBase64(new Uint8Array(ev.data.pcm)), this.seq, ev.data.rms);
    };
    source.connect(worklet);
    this.workletNode = worklet;
  }

  stopMic(): void {
    this.workletNode?.disconnect();
    this.workletNode = null;
    for (const t of this.stream?.getTracks() ?? []) {
      t.stop();
    }
    this.stream = null;
  }

  playPcm24k(base64Pcm24k: string): void {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const pcm16 = base64ToInt16(base64Pcm24k);
    const audioBuf = ctx.createBuffer(1, pcm16.length, 24_000);
    const out = audioBuf.getChannelData(0);
    for (let i = 0; i < pcm16.length; i += 1) {
      out[i] = (pcm16[i] ?? 0) / 32768;
    }
    const src = ctx.createBufferSource();
    src.buffer = audioBuf;
    src.connect(ctx.destination);
    const now = ctx.currentTime;
    const startAt = Math.max(now, this.nextPlayTime);
    this.nextPlayTime = startAt + audioBuf.duration;
    this.activeSources.add(src);
    src.onended = () => {
      this.activeSources.delete(src);
    };
    src.start(startAt);
  }

  flushPlayback(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // already ended
      }
    }
    this.activeSources.clear();
    if (this.ctx) {
      this.nextPlayTime = this.ctx.currentTime;
    }
  }

  dispose(): void {
    this.stopMic();
    this.flushPlayback();
    void this.ctx?.close();
    this.ctx = null;
  }

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
    }
    return this.ctx;
  }
}
