import { ConvexError, v } from "convex/values";
import { action, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireTeam } from "./permissions";
import { scrub } from "../lib/investigation";

// Live on-call agent: AssemblyAI streaming STT → Luna and Blackbox tools →
// AssemblyAI TTS. The API key stays here. The browser only receives a
// short-lived streaming token and synthesized audio.
const uuid =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const mode = v.union(v.literal("team"), v.literal("demo"));
export const maxSessionSeconds = 120;
export const maxSpeechChars = 600;
const maxAudioBytes = 2_000_000;

async function admit(
  ctx: ActionCtx,
  args: { mode: "team" | "demo"; visitor?: string },
  kind: "live" | "tts",
) {
  if (args.mode === "team") {
    await requireTeam(ctx);
    return reserve(ctx, "team", kind === "live" ? "live-team" : "tts-team");
  }
  if (
    process.env.PUBLIC_DEMO_QA !== "enabled" ||
    process.env.PUBLIC_DEMO_VOICE !== "enabled"
  )
    throw new ConvexError(
      "The live agent is off. Use the recorded question flow instead.",
    );
  if (!args.visitor || !uuid.test(args.visitor))
    throw new ConvexError("Reload the page and try again.");
  return reserve(ctx, args.visitor, kind);
}
async function reserve(
  ctx: ActionCtx,
  visitor: string,
  service: "live" | "tts" | "live-team" | "tts-team",
) {
  const status = await ctx.runMutation(internal.demoQuota.reserve, {
    visitor,
    service,
  });
  if (status === "busy")
    throw new ConvexError("Too many live requests. Wait a minute, then retry.");
  if (status === "budget")
    throw new ConvexError(
      "The live agent limit has been reached. Use the recorded flow instead.",
    );
}
function key() {
  const k = process.env.ASSEMBLYAI_API_KEY;
  if (!k) throw new ConvexError("The live agent is not configured.");
  return k;
}

// Mints a streaming token: it can open sessions only during its 8 s
// lifetime, each session is capped at 120 s, and it has no TTS, S2S or LLM
// gateway access. The client opens one session right away. Returned to the
// browser only; never logged or stored.
export const session = action({
  args: { mode, visitor: v.optional(v.string()) },
  handler: async (ctx, args): Promise<{ token: string; seconds: number }> => {
    await admit(ctx, args, "live");
    let token: unknown;
    try {
      const res = await fetch("https://token.assemblyai.com/v1/token", {
        method: "POST",
        headers: { Authorization: key(), "Content-Type": "application/json" },
        body: JSON.stringify({
          product: "streaming",
          expires_in_seconds: 8,
          max_session_duration_seconds: maxSessionSeconds,
          access: {
            tts: { enabled: false },
            speech_to_speech: { enabled: false },
            llm_gateway: { enabled: false },
          },
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw Error();
      token = (await res.json())?.token;
    } catch {
      throw new ConvexError("Could not start the live agent. Try again later.");
    }
    if (
      typeof token !== "string" ||
      !token ||
      token.length > 4096 ||
      /\s/.test(token)
    )
      throw new ConvexError("Could not start the live agent. Try again later.");
    return { token, seconds: maxSessionSeconds };
  },
});

// Speech for one agent reply. Text is bounded and scrubbed again here.
export function speechText(text: string) {
  return scrub(text)
    .replace(/\[(?:Sentry|Entire|AssemblyAI|Inputs|Daytona|Simulation)\]/g, "")
    .replace(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
      "",
    )
    .replace(/[`*#>_]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
export const speak = action({
  args: {
    mode,
    visitor: v.optional(v.string()),
    text: v.string(),
    lang: v.union(v.literal("en"), v.literal("zh")),
  },
  handler: async (ctx, args): Promise<ArrayBuffer> => {
    const input = speechText(args.text);
    if (!input || args.text.length > maxSpeechChars)
      throw new ConvexError("Nothing to say.");
    await admit(ctx, args, "tts");
    try {
      const res = await fetch(
        "https://tts.us.assemblyai.com/v1/openai/audio/speech",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer " + key(),
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "assemblyai-tts-1-1",
            input,
            response_format: "mp3",
            ...(args.lang === "zh"
              ? { voice: "alloy", language: "zh" }
              : { voice: "aai-montgomery" }),
          }),
          signal: AbortSignal.timeout(20_000),
        },
      );
      if (
        !res.ok ||
        !res.headers.get("content-type")?.startsWith("audio/") ||
        Number(res.headers.get("content-length")) > maxAudioBytes
      )
        throw Error();
      const audio = await res.arrayBuffer();
      if (!audio.byteLength || audio.byteLength > maxAudioBytes) throw Error();
      return audio;
    } catch {
      throw new ConvexError("Speech unavailable. The reply is shown as text.");
    }
  },
});
