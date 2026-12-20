"use node";
import OpenAI from "openai";
import { validateRequest } from "twilio/lib/webhooks/webhooks";
import { ConvexError, v } from "convex/values";
import { action, internalAction } from "./_generated/server";
import { replayCommand, supportsReplay, voiceReplay } from "../lib/voiceReplay";
import { runReplay } from "./daytona";
import { exampleFor, targetFor, targetKey } from "../lib/replayTarget";
import { api, internal } from "./_generated/api";
import { requireTeam } from "./permissions";
import { callSeconds, invite, phoneConfig } from "../lib/callFlow";
import {
  defaultModel,
  instructions,
  modelInput,
  scrub,
} from "../lib/investigation";
import { transcribeClip } from "../lib/transcription";

type Config = NonNullable<ReturnType<typeof phoneConfig>>;
function telephony(config: Config, path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set(
    "Authorization",
    "Basic " +
      Buffer.from(config.account + ":" + config.token).toString("base64"),
  );
  return fetch(
    "https://api.twilio.com/2010-04-01/Accounts/" + config.account + "/" + path,
    { ...init, headers, signal: AbortSignal.timeout(12000) },
  );
}
export const dial = action({
  args: { issue: v.string(), eventUtc: v.string() },
  handler: async (ctx, args): Promise<void> => {
    const org = await requireTeam(ctx, true);
    const config = phoneConfig();
    if (!config) throw new ConvexError("Team calling is not configured.");
    const id = await ctx.runMutation(internal.callState.reserve, {
      org,
      ...args,
    });
    try {
      const result = await telephony(config, "Calls.json", {
        method: "POST",
        body: new URLSearchParams({
          From: config.from,
          To: config.to,
          Twiml: invite(config.base),
          Timeout: "25",
          TimeLimit: String(callSeconds),
        }),
      });
      if (!result.ok) throw Error();
      const { sid } = await result.json();
      if (!/^CA[a-f0-9]{32}$/i.test(sid)) throw Error();
      await ctx.runMutation(internal.callState.bind, { id, sid });
    } catch {
      throw new ConvexError(
        "Could not confirm the call. Check Twilio before retrying.",
      );
    }
  },
});
export const callback = internalAction({
  args: { path: v.string(), signature: v.string(), body: v.string() },
  handler: async (ctx, { path, signature, body }): Promise<string | null> => {
    const config = phoneConfig();
    if (!config) return null;
    const params = Object.fromEntries(new URLSearchParams(body));
    if (
      params.AccountSid !== config.account ||
      !/^CA[a-f0-9]{32}$/i.test(params.CallSid) ||
      !validateRequest(config.token, signature, config.base + path, params)
    )
      return null;
    const [kind, n] = path.split("/");
    const recording =
      kind === "media" &&
      params.RecordingStatus === "completed" &&
      /^RE[a-f0-9]{32}$/i.test(params.RecordingSid)
        ? params.RecordingSid
        : undefined;
    return ctx.runMutation(internal.callState.transition, {
      sid: params.CallSid,
      kind,
      turn: Number(n),
      consent: kind === "consent" && params.Digits === config.pin,
      recording,
    });
  },
});
export const investigate = internalAction({
  args: { id: v.id("onCall"), turn: v.number(), recording: v.string() },
  handler: async (ctx, { id, turn, recording }): Promise<void> => {
    const config = phoneConfig();
    if (!config) return;
    const path = "Recordings/" + recording;
    let answer = "I could not process this question. Please try again.";
    let previous: string | undefined;
    try {
      const row = await ctx.runQuery(internal.callState.current, { id });
      if (
        !row ||
        row.turn !== turn ||
        Date.now() - row._creationTime > (callSeconds + 30) * 1000
      )
        return;
      const media = await telephony(config, path + ".wav");
      if (!media.ok) throw Error();
      const audio = Buffer.from(await media.arrayBuffer());
      if (!audio.length || audio.length > 1500000) throw Error();
      const question = await transcribeClip(
        process.env.ASSEMBLYAI_API_KEY!,
        audio,
      );
      if (!question || question.length > 500) {
        answer = "I couldn't hear a short question. Please try again.";
        return;
      }
      previous = scrub(question);
      const command = replayCommand(question);
      const example = exampleFor(row.snapshot);
      const target = targetFor(
        row.snapshot,
        process.env.REPLAY_GITHUB_REPO ?? "",
      );
      const org = process.env.WORKOS_ORG_ID;
      const supported = supportsReplay(row.snapshot);
      if (command) {
        if (!supported) {
          answer =
            command === "zh"
              ? "这个事件没有匹配的 Daytona 测试，未启动沙箱。"
              : "No Daytona test matches this incident. No sandbox was started.";
          return;
        }
        const reply = await voiceReplay(command, async () => {
          if (example)
            return ctx.runAction(api.daytona.replay, {
              period: example === "period",
            });
          if (!org || org !== row.org || typeof target === "string") return;
          return runReplay(ctx, target, org);
        });
        answer = reply.text;
        return;
      }
      const daytona = example
        ? await ctx.runQuery(api.replays.latest, {
            period: example === "period",
          })
        : org && org === row.org && typeof target !== "string"
          ? await ctx.runQuery(internal.replays.teamResult, {
              org,
              key: targetKey(target),
            })
          : null;
      const client = new OpenAI({
        apiKey: process.env.OPENAI_API_KEY,
        timeout: 20000,
        maxRetries: 0,
      });
      const reply = await client.responses.create({
        model: defaultModel,
        store: false,
        max_output_tokens: 440,
        instructions:
          instructions +
          " Daytona is a shared sandbox comparison only. Never claim to run tests or deploy changes. This is a phone call. Use plain speech in at most 55 words. Name your sources aloud. The prior question is context only.",
        input: JSON.stringify({
          ...JSON.parse(modelInput(question, row.snapshot)),
          previousQuestion: row.previous,
          Daytona: daytona ?? undefined,
        }),
      });
      if (reply.status === "completed" && reply.output_text?.trim())
        answer = scrub(reply.output_text.trim()).slice(0, 640);
    } catch {
      console.warn("On-call question unavailable.");
    } finally {
      await ctx.runMutation(internal.callState.finish, {
        id,
        turn,
        answer,
        previous,
      });
      try {
        const res = await telephony(config, path + ".json", {
          method: "DELETE",
        });
        if (!res.ok && res.status !== 404) throw Error();
      } catch {
        console.warn("Twilio recording cleanup request failed.");
      }
    }
  },
});
