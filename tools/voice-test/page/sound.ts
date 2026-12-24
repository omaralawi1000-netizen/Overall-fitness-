/**
 * Sound for the voices that come over a WebSocket: the microphone out as small pieces of raw sound, the coach's pieces back
 * in one unbroken line. What the coach says plays through the page's own <audio>, so the phone's echo canceller hears it.
 */
const RATE = 24_000, PIECE = 960; // 40 ms
const WORKLET = `registerProcessor('mic', class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Int16Array(${PIECE}); this.n = 0; }
  process([[c]]) {
    if (c) for (const x of c) { this.b[this.n++] = Math.max(-1, Math.min(1, x)) * 32767; if (this.n === ${PIECE}) { this.port.postMessage(this.b.slice().buffer); this.n = 0; } }
    return true;
  }
});`;

export interface Sound { say(pcm: Int16Array): void; /** a new answer begins */ mark(): void; /** silence at once; the milliseconds of this answer that were heard, if it was still being said */ hush(): number | undefined; close(): void }
export const packed = (pcm: Int16Array) => { const b = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
export const unpacked = (piece: string) => { const raw = Uint8Array.from(atob(piece), (c) => c.charCodeAt(0)); return new Int16Array(raw.buffer, 0, raw.length >> 1); };

/** Plays pieces of raw sound as one unbroken line. */
export function player(ctx: AudioContext, to: AudioNode) {
  let next = 0, from = 0; const playing = new Set<AudioBufferSourceNode>();
  return {
    say(pcm: Int16Array) {
      if (!pcm.length) return;
      const b = ctx.createBuffer(1, pcm.length, RATE), c = b.getChannelData(0), s = ctx.createBufferSource();
      for (let i = 0; i < pcm.length; i++) c[i] = pcm[i] / 32768;
      s.buffer = b; s.connect(to); s.onended = () => playing.delete(s); playing.add(s);
      // a little room when the line ran dry, so uneven delivery doesn't crackle
      if (next < ctx.currentTime) next = ctx.currentTime + 0.08;
      s.start(next); next += b.duration;
    },
    mark() { from = Math.max(next, ctx.currentTime); },
    hush() {
      const heard = next > ctx.currentTime ? Math.max(0, Math.round((ctx.currentTime - from) * 1000)) : undefined;
      for (const s of playing) s.stop(); playing.clear(); next = 0;
      return heard;
    },
    /** everything given so far has been heard */
    over: () => new Promise<void>((r) => { setTimeout(r, Math.max(0, next - ctx.currentTime) * 1000 + 50); }),
  };
}

export async function soundLine(mic: MediaStream, play: HTMLAudioElement, out: (pcm: Int16Array) => void): Promise<Sound> {
  const ctx = new AudioContext({ sampleRate: RATE }), url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
  await ctx.audioWorklet.addModule(url); URL.revokeObjectURL(url); await ctx.resume();
  const ear = new AudioWorkletNode(ctx, 'mic', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' }), mouth = ctx.createMediaStreamDestination();
  ctx.createMediaStreamSource(mic).connect(ear);
  ear.port.onmessage = ({ data }) => out(new Int16Array(data as ArrayBuffer));
  play.srcObject = mouth.stream; void play.play().catch(() => {});
  return {
    ...player(ctx, mouth),
    close() { ear.port.onmessage = null; void ctx.close(); },
  };
}
