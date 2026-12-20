"use node";
import { AssemblyAI } from "assemblyai";
import { bytesPerSecond, sampleRate } from "./voiceClip";

// Never let an anonymous client name the media URL, codec, or sample rate.
export function wav(pcm: ArrayBuffer) {
  const header = Buffer.alloc(44);
  header.write("RIFF");
  header.writeUInt32LE(36 + pcm.byteLength, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(bytesPerSecond, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.byteLength, 40);
  return Buffer.concat([header, Buffer.from(pcm)]);
}

export async function transcribeClip(apiKey: string, audio: Buffer) {
  const client = new AssemblyAI({ apiKey });
  const job = await client.transcripts.submit({
    audio,
    speech_models: ["universal-3-pro", "universal-2"],
    language_detection: true,
  });
  try {
    const result = await client.transcripts.waitUntilReady(job.id, {
      pollingInterval: 1000,
      pollingTimeout: 45000,
    });
    if (result.status !== "completed") throw new Error("Transcription failed");
    return result.text?.trim() || "";
  } finally {
    // Only delete the disposable job created for this turn.
    try {
      await client.transcripts.delete(job.id);
    } catch {
      console.warn("AssemblyAI cleanup request failed.");
    }
  }
}
