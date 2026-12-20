// A fixed sample rate makes the public upload duration verifiable on the server.
export const sampleRate = 16000;
export const maxSeconds = 20;
export const bytesPerSecond = 2 * sampleRate;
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
