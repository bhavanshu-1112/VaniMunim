/* global AudioWorkletProcessor, sampleRate, registerProcessor */
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;
    this.buffer = [];
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const channel = input[0];

    for (let i = 0; i < channel.length; i += this.ratio) {
      const idx = Math.floor(i);
      const s = Math.max(-1, Math.min(1, channel[idx] ?? 0));
      this.buffer.push(s < 0 ? s * 0x8000 : s * 0x7fff);
    }

    // Send ~40ms frames (640 samples @ 16kHz = 1280 bytes)
    while (this.buffer.length >= 640) {
      const chunk = this.buffer.splice(0, 640);
      const pcm = new Int16Array(chunk);
      let rmsSum = 0;
      for (let j = 0; j < pcm.length; j += 1) {
        const norm = (pcm[j] ?? 0) / 32768;
        rmsSum += norm * norm;
      }
      const rms = Math.sqrt(rmsSum / pcm.length);
      this.port.postMessage({ pcm: pcm.buffer, rms }, [pcm.buffer]);
    }
    return true;
  }
}

registerProcessor('pcm-capture-processor', PcmCaptureProcessor);
