"use node";
import { AssemblyAI } from "assemblyai";
import { action } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import { requireTeam } from "./permissions";

export const transcribe = action({
  args: { audio: v.bytes() },
  handler: async (ctx, { audio }) => {
    await requireTeam(ctx);
    const apiKey = process.env.ASSEMBLYAI_API_KEY;
    if (!apiKey || audio.byteLength > 1500000 || !audio.byteLength)
      throw new ConvexError("Check your AssemblyAI key and audio length.");
    const client = new AssemblyAI({ apiKey });
    const transcript = await client.transcripts.transcribe(
      {
        audio: Buffer.from(audio),
        speech_models: ["universal-3-pro", "universal-2"],
        language_detection: true,
      },
      { pollingTimeout: 60000 },
    );
    if (transcript.status !== "completed" || !transcript.text)
      throw new ConvexError("No speech detected.");
    return transcript.text;
  },
});
