// A fixed sample rate makes the public upload duration verifiable on the server.
export const sampleRate = 16000;
export const maxSeconds = 20;
export const bytesPerSecond = 2 * sampleRate;
// Browser-safe WAV container for a mono 16-bit clip from pcm16.
export function wavBytes(pcm: ArrayBuffer) {
  const out = new ArrayBuffer(44 + pcm.byteLength);
  const view = new DataView(out);
  const text = (at: number, s: string) =>
    [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + pcm.byteLength, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, bytesPerSecond, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, pcm.byteLength, true);
  new Uint8Array(out, 44).set(new Uint8Array(pcm));
  return out;
}
export function pcm16(
  buffer: Pick<
    AudioBuffer,
    "length" | "numberOfChannels" | "getChannelData" | "sampleRate"
  >,
) {
  if (buffer.sampleRate !== sampleRate) throw new Error("Invalid sample rate");
  const count = Math.min(buffer.length, sampleRate * maxSeconds);
  const pcm = new DataView(new ArrayBuffer(count * 2));
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
    buffer.getChannelData(i),
  );
  for (let i = 0; i < count; i++) {
    let sum = 0;
    for (const samples of channels) sum += samples[i];
    pcm.setInt16(
      i * 2,
      Math.round(Math.min(1, Math.max(-1, sum / channels.length)) * 32767),
      true,
    );
  }
  return pcm.buffer;
}
