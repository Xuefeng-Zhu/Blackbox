"use node";
import { ConvexError, v } from "convex/values";
import { action } from "./_generated/server";
import { internal } from "./_generated/api";
import { transcribeClip, wav } from "../lib/transcription";
import { bytesPerSecond, maxSeconds } from "../lib/voiceClip";

export const transcribe = action({
  args: { visitor: v.string(), pcm: v.bytes() },
  handler: async (ctx, { visitor, pcm }): Promise<string> => {
    const key = process.env.ASSEMBLYAI_API_KEY;
    if (
      !key ||
      process.env.PUBLIC_DEMO_VOICE !== "enabled" ||
      process.env.PUBLIC_DEMO_QA !== "enabled"
    )
      throw new ConvexError(
        "Live transcription is off. Type a question or try the recorded investigation.",
      );
    if (
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
        visitor,
      ) ||
      pcm.byteLength % 2 ||
      pcm.byteLength < bytesPerSecond ||
      pcm.byteLength > maxSeconds * bytesPerSecond
    )
      throw new ConvexError("Record a question between 1 and 20 seconds.");
    if (!new Int16Array(pcm).some((sample) => Math.abs(sample) > 32))
      throw new ConvexError(
        "No audio detected. Check your microphone and try again.",
      );
    const status = await ctx.runMutation(internal.demoQuota.reserve, {
      visitor,
      service: "voice",
    });
    if (status !== "ok")
      throw new ConvexError(
        status === "busy"
          ? "Too many voice requests. Try again in a minute or type a question."
          : "Voice limit reached. You can still type your question.",
      );
    let text: string;
    try {
      text = await transcribeClip(key, wav(pcm));
    } catch {
      throw new ConvexError(
        "AssemblyAI could not transcribe this clip. Try again or type your question.",
      );
    }
    if (!text)
      throw new ConvexError(
        "No speech detected. Try again or type a question.",
      );
    return text;
  },
});
