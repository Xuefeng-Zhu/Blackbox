import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { convexTest } from "convex-test";
import { readFileSync } from "node:fs";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import {
  TurnTracker,
  Utterances,
  Voice,
  answersPreview,
  changeSpeech,
  frameSamples,
  isEcho,
  liveSamples,
  noopSpeech,
  rejectionSpeech,
  sampleReady,
  spokenReply,
  streamUrl,
  workletSource,
} from "../lib/liveAgent";
import { parseTriage, planChange, rejectionText } from "../lib/voiceTriage";
import { limits } from "../convex/demoQuota";
import { speechText } from "../convex/liveVoice";
const modules = import.meta.glob("../convex/**/*.ts");
const visitor = "6f1c2a4e-8b3d-4c5e-9a7b-1b2c3d4e5f60";
const fetchStub = vi.fn();
beforeEach(() => {
  vi.stubGlobal("fetch", fetchStub);
  vi.stubEnv("ASSEMBLYAI_API_KEY", "server-key");
  vi.stubEnv("PUBLIC_DEMO_QA", "enabled");
  vi.stubEnv("PUBLIC_DEMO_VOICE", "enabled");
  vi.stubEnv("WORKOS_ORG_ID", "org");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  fetchStub.mockReset();
});

test("session mints a short streaming token with the exact tested request", async () => {
  const t = convexTest(schema, modules);
  fetchStub.mockResolvedValue(
    Response.json({ token: "tok.abc-1", expires_in_seconds: 8 }),
  );
  const { token, seconds } = await t.action(api.liveVoice.session, {
    mode: "demo",
    visitor,
  });
  expect([token, seconds]).toEqual(["tok.abc-1", 120]);
  const [url, init] = fetchStub.mock.calls[0];
  expect(url).toBe("https://token.assemblyai.com/v1/token");
  expect(init.method).toBe("POST");
  expect(init.headers).toMatchObject({
    Authorization: "server-key",
    "Content-Type": "application/json",
  });
  expect(JSON.parse(init.body)).toEqual({
    product: "streaming",
    expires_in_seconds: 8,
    max_session_duration_seconds: 120,
    access: {
      tts: { enabled: false },
      speech_to_speech: { enabled: false },
      llm_gateway: { enabled: false },
    },
  });
  // Nothing about the token is stored.
  const rows = await t.run((ctx) => ctx.db.query("demoQuota").collect());
  expect(JSON.stringify(rows)).not.toContain("tok.abc-1");
  expect(rows.map((r) => r.service)).toEqual(["live"]);
});

test("session and speech enforce flags, visitor IDs, team auth and hide provider errors", async () => {
  const t = convexTest(schema, modules);
  await expect(
    t.action(api.liveVoice.session, { mode: "demo", visitor: "bad" }),
  ).rejects.toThrow(/Reload/);
  await expect(
    t.action(api.liveVoice.session, { mode: "demo" }),
  ).rejects.toThrow(/Reload/);
  await expect(
    t.action(api.liveVoice.session, { mode: "team" }),
  ).rejects.toThrow(/WorkOS/);
  await expect(
    t
      .withIdentity({ subject: "x", org_id: "other", role: "admin" })
      .action(api.liveVoice.session, { mode: "team" }),
  ).rejects.toThrow(/WorkOS/);
  vi.stubEnv("PUBLIC_DEMO_VOICE", "disabled");
  await expect(
    t.action(api.liveVoice.session, { mode: "demo", visitor }),
  ).rejects.toThrow(/off/);
  await expect(
    t.action(api.liveVoice.speak, {
      mode: "demo",
      visitor,
      text: "Hi",
      lang: "en",
    }),
  ).rejects.toThrow(/off/);
  expect(fetchStub).not.toHaveBeenCalled();
  vi.stubEnv("PUBLIC_DEMO_VOICE", "enabled");
  fetchStub.mockResolvedValue(
    Response.json({ error: "private diagnostic" }, { status: 401 }),
  );
  const err = await t
    .action(api.liveVoice.session, { mode: "demo", visitor })
    .catch((e) => e);
  expect(String(err)).toMatch(/Could not start/);
  expect(String(err)).not.toMatch(/private|server-key/);
  // Team members (not only admins) can start a team session.
  fetchStub.mockResolvedValue(Response.json({ token: "team-tok" }));
  const member = t.withIdentity({
    subject: "m",
    org_id: "org",
    role: "member",
  });
  expect(
    (await member.action(api.liveVoice.session, { mode: "team" })).token,
  ).toBe("team-tok");
  const services = (await t.run((ctx) => ctx.db.query("demoQuota").collect()))
    .map((r) => r.service)
    .sort();
  expect(services).toEqual(["live", "live-team"]);
});

test("live sessions are capped per visitor and globally; existing ledgers keep their limits", async () => {
  const t = convexTest(schema, modules);
  fetchStub.mockImplementation(async () => Response.json({ token: "tok" }));
  for (let i = 0; i < 3; i++)
    await t.action(api.liveVoice.session, { mode: "demo", visitor });
  await expect(
    t.action(api.liveVoice.session, { mode: "demo", visitor }),
  ).rejects.toThrow(/Too many/);
  for (let i = 0; i < 3; i++)
    await t.action(api.liveVoice.session, {
      mode: "demo",
      visitor: crypto.randomUUID(),
    });
  await expect(
    t.action(api.liveVoice.session, {
      mode: "demo",
      visitor: crypto.randomUUID(),
    }),
  ).rejects.toThrow(/Too many/);
  expect(fetchStub).toHaveBeenCalledTimes(6);
  expect(limits).toMatchObject({
    qa: [1000, 120, 12, 5],
    voice: [360, 60, 6, 3],
    live: [360, 60, 6, 3],
    tts: [2400, 400, 40, 15],
  });
  // Daily budget.
  await t.run((ctx) =>
    ctx.db.insert("demoQuota", {
      service: "tts",
      timestamps: Array(400).fill(Date.now()),
      recent: [],
    }),
  );
  await expect(
    t.action(api.liveVoice.speak, {
      mode: "demo",
      visitor,
      text: "Hello",
      lang: "en",
    }),
  ).rejects.toThrow(/limit/);
});

test("speech uses the tested TTS request, bounded audio, and scrubbed bounded text", async () => {
  const t = convexTest(schema, modules);
  const mp3 = new Uint8Array([73, 68, 51, 1, 2, 3]);
  fetchStub.mockImplementation(
    async () =>
      new Response(mp3, { headers: { "content-type": "audio/mpeg" } }),
  );
  const audio = await t.action(api.liveVoice.speak, {
    mode: "demo",
    visitor,
    text: "Status [Sentry] is open. Email me at a@b.co, room 0b9a6f4e-2c1d-4e8f-9a7b-3c2d1e0f9a8b",
    lang: "en",
  });
  expect(new Uint8Array(audio)).toEqual(mp3);
  const [url, init] = fetchStub.mock.calls[0];
  expect(url).toBe("https://tts.us.assemblyai.com/v1/openai/audio/speech");
  expect(init.headers.Authorization).toBe("Bearer server-key");
  const body = JSON.parse(init.body);
  expect(body).toMatchObject({
    model: "assemblyai-tts-1-1",
    voice: "aai-montgomery",
    response_format: "mp3",
  });
  expect(body.input).not.toMatch(/\[Sentry\]|a@b\.co|0b9a6f4e/);
  await t.action(api.liveVoice.speak, {
    mode: "demo",
    visitor,
    text: "已保存。",
    lang: "zh",
  });
  expect(JSON.parse(fetchStub.mock.calls[1][1].body)).toMatchObject({
    voice: "alloy",
    language: "zh",
  });
  await expect(
    t.action(api.liveVoice.speak, {
      mode: "demo",
      visitor,
      text: "x".repeat(601),
      lang: "en",
    }),
  ).rejects.toThrow(/Nothing/);
  await expect(
    t.action(api.liveVoice.speak, {
      mode: "demo",
      visitor,
      text: "  ",
      lang: "en",
    }),
  ).rejects.toThrow(/Nothing/);
  fetchStub.mockResolvedValue(
    new Response("not audio", {
      headers: { "content-type": "application/json" },
    }),
  );
  await expect(
    t.action(api.liveVoice.speak, {
      mode: "demo",
      visitor,
      text: "Hi",
      lang: "en",
    }),
  ).rejects.toThrow(/Speech unavailable/);
  fetchStub.mockResolvedValue(
    new Response(new Uint8Array(2_000_001), {
      headers: { "content-type": "audio/mpeg" },
    }),
  );
  await expect(
    t.action(api.liveVoice.speak, {
      mode: "demo",
      visitor,
      text: "Hi",
      lang: "en",
    }),
  ).rejects.toThrow(/Speech unavailable/);
  expect(speechText("**Done** [Daytona] `x`")).toBe("Done x");
});

test("turn tracker dispatches each non-empty end_of_turn exactly once", () => {
  const tr = new TurnTracker();
  expect(tr.handle('{"type":"Begin","id":"s"}')).toEqual({ kind: "begin" });
  expect(tr.handle({ type: "SpeechStarted" })).toEqual({ kind: "speech" });
  expect(
    tr.handle(
      {
        type: "Turn",
        turn_order: 0,
        transcript: "Assign this",
        end_of_turn: false,
      },
      100,
    ),
  ).toEqual({
    kind: "partial",
    order: 0,
    text: "Assign this",
    first: true,
  });
  expect(
    tr.handle(
      {
        type: "Turn",
        turn_order: 0,
        transcript: "Assign this incident to me",
        end_of_turn: true,
      },
      200,
    ),
  ).toMatchObject({
    kind: "final",
    order: 0,
    first: false,
  });
  // Duplicate or formatted repeats of the same turn never dispatch again.
  expect(
    tr.handle({
      type: "Turn",
      turn_order: 0,
      transcript: "Assign this incident to me.",
      end_of_turn: true,
    }),
  ).toBeNull();
  expect(tr.startedAt(0)).toBe(100);
  // Empty finals never dispatch; an empty first message only starts the turn.
  expect(
    tr.handle({
      type: "Turn",
      turn_order: 1,
      transcript: "  ",
      end_of_turn: true,
    }),
  ).toEqual({ kind: "start", order: 1 });
  expect(
    tr.handle({
      type: "Turn",
      turn_order: 1,
      transcript: "",
      end_of_turn: true,
    }),
  ).toBeNull();
  expect(
    tr.handle(
      { type: "Turn", turn_order: 1, transcript: "Confirm", end_of_turn: true },
      300,
    ),
  ).toMatchObject({ kind: "final", order: 1 });
  for (const bad of [
    "not json",
    { type: "Turn", turn_order: -1, transcript: "x", end_of_turn: true },
    { type: "Turn", turn_order: 1.5, transcript: "x" },
    null,
  ])
    expect(tr.handle(bad)).toBeNull();
  expect(tr.handle({ type: "Termination" })).toEqual({ kind: "end" });
});

test("echo guard, spoken replies and team-safe change speech", () => {
  expect(
    isEcho(
      "Say confirm or cancel",
      "Change the status to Resolved? Say Confirm or Cancel.",
    ),
  ).toBe(true);
  expect(
    isEcho("What changed in the checkpoint", "Saved. The owner was updated."),
  ).toBe(false);
  expect(
    spokenReply("Observed **7 files** [Entire]. See https://x.y/z now."),
  ).toBe("Observed 7 files . See now.");
  expect(spokenReply("A. ".repeat(300)).length).toBeLessThanOrEqual(421);
  const plan = {
    kind: "owner" as const,
    from: "Ada",
    to: "Grace Hopper",
    change: { kind: "owner" as const, owner: "m3" },
    ask: "Assign X-1 to Grace Hopper? Say Confirm or Cancel.",
    done: "Done. X-1 is now assigned to Grace Hopper.",
  };
  // Team speech never names people; Demo uses fictional personas.
  expect(changeSpeech(plan, true, "en", "ask")).not.toMatch(/Grace|Ada|X-1/);
  expect(changeSpeech(plan, true, "zh", "done")).toBe("已保存。负责人已更新。");
  expect(changeSpeech(plan, false, "en", "ask")).toBe(plan.ask);
  const status = {
    ...plan,
    kind: "status" as const,
    change: { kind: "status" as const, status: "resolved" as const },
  };
  expect(changeSpeech(status, true, "en", "done")).toBe(
    "Saved. The status is now Resolved.",
  );
});

test("stream URL, worklet framing and fixed live samples", () => {
  expect(streamUrl("a b+c")).toBe(
    "wss://streaming.assemblyai.com/v3/ws?speech_model=assemblyai-stt-3-7-realtime-agent&sample_rate=16000&encoding=pcm_s16le&token=a%20b%2Bc",
  );
  expect(frameSamples).toBe(1600);
  // Run the worklet against a fake scope: 48 kHz input → 100 ms 16 kHz frames.
  const posted: ArrayBuffer[] = [];
  let Proc: new () => {
    process: (i: Float32Array[][]) => boolean;
    port: { postMessage: (b: ArrayBuffer) => void };
  } = undefined!;
  new Function(
    "AudioWorkletProcessor",
    "registerProcessor",
    "sampleRate",
    workletSource,
  )(
    class {
      port = { postMessage: (b: ArrayBuffer) => posted.push(b) };
    },
    (_: string, c: typeof Proc) => (Proc = c),
    48000,
  );
  const p = new Proc();
  const block = new Float32Array(128).fill(0.5);
  for (let i = 0; i < 1500; i++) p.process([[block]]);
  // 1500 × 128 samples at 48 kHz = 4 s = 40 frames of 100 ms.
  expect(posted.length).toBe(40);
  expect(new Int16Array(posted[0])).toHaveLength(1600);
  expect(new Int16Array(posted[0])[10]).toBe(16383);
  // No input streams silence.
  posted.length = 0;
  for (let i = 0; i < 400; i++) p.process([[]]);
  expect(new Int16Array(posted[0]).every((v) => v === 0)).toBe(true);
  expect(liveSamples.map((s) => s.url)).toEqual([
    "/demo/claim.mp3",
    "/demo/handoff.mp3",
    "/demo/resolve.mp3",
    "/demo/question.wav",
  ]);
  const src = readFileSync("app/demo/LiveAgent.tsx", "utf8");
  for (const s of ["/demo/confirm.mp3"])
    expect(readFileSync("lib/liveAgent.ts", "utf8")).toContain(s);
  // Lifecycle: Terminate on cleanup, tracks/context/worklet/timers released.
  for (const s of [
    'JSON.stringify({ type: "Terminate" })',
    "getTracks().forEach((t) => t.stop())",
    "r.ctx?.close()",
    "URL.revokeObjectURL(r.url)",
    "clearTimeout(t)",
    '"pagehide"',
    "echoCancellation: true",
  ])
    expect(src).toContain(s);
  // Paid session only after the click and microphone permission.
  expect(src.indexOf("getUserMedia")).toBeLessThan(src.indexOf("await mint("));
  // A fresh, separate turn after the question is required to confirm.
  expect(src).toContain("answersPreview(at, askEnd.current)");
  expect(src).not.toMatch(/localStorage|sessionStorage/);
  const oncall = readFileSync("app/demo/OnCall.tsx", "utf8");
  expect(oncall).toContain("const liveFirst = call && triage !== undefined;");
  expect(oncall).toContain("Prefer recording one question at a time?");
});

test("SpeechStarted freezes the snapshot for the next turn, even if its first message is empty", () => {
  const u = new Utterances<string>(3000);
  let snap = "v1";
  u.speech(1000, () => snap);
  snap = "v2";
  // Later SpeechStarted events within the same utterance keep the first.
  u.speech(1200, () => snap);
  const tr = new TurnTracker();
  const ev = tr.handle(
    { type: "Turn", turn_order: 0, transcript: "", end_of_turn: false },
    1500,
  );
  expect(ev).toEqual({ kind: "start", order: 0 });
  expect(u.bind(0, 1500, () => snap)).toEqual({ at: 1000, value: "v1" });
  snap = "v3";
  // Later messages of the same turn keep the frozen value.
  expect(u.bind(0, 1800, () => snap)).toEqual({ at: 1000, value: "v1" });
  expect(u.take(0)).toEqual({ at: 1000, value: "v1" });
  expect(u.take(0)).toBeNull();
  // Without a (recent) SpeechStarted the first message is the start.
  expect(u.bind(1, 2000, () => snap)).toEqual({ at: 2000, value: "v3" });
  u.speech(3000, () => "old");
  expect(u.bind(2, 7000, () => "fresh")).toEqual({ at: 7000, value: "fresh" });
  u.speech(8000, () => "x");
  u.clear();
  expect(u.bind(3, 8100, () => "y")).toEqual({ at: 8100, value: "y" });
});

test("one voice at a time: new speech, clicks and barge-in supersede pending TTS", () => {
  const v = new Voice();
  const stopped: string[] = [];
  const a = v.start("first", () => stopped.push("a-resolve"));
  expect(v.speaking).toBe(true);
  expect(v.until).toBe(Infinity);
  expect(v.live(a)).toBe(true);
  // A second reply supersedes the first while its TTS fetch is pending.
  const b = v.start("second", () => stopped.push("b-resolve"));
  expect(stopped).toEqual(["a-resolve"]);
  expect(v.live(a)).toBe(false);
  expect(v.live(b)).toBe(true);
  // The late first fetch registers playback: it is stopped at once, never
  // played, and cannot finish (no late phase or busy updates).
  v.onStop(a, () => stopped.push("a-play-stopped"));
  expect(stopped).toEqual(["a-resolve", "a-play-stopped"]);
  expect(v.finish(a, 5)).toBe(false);
  // Stop speaking (click or barge-in) ends b and records when.
  v.onStop(b, () => stopped.push("b-play-stopped"));
  v.stop(100);
  expect(stopped).toEqual([
    "a-resolve",
    "a-play-stopped",
    "b-resolve",
    "b-play-stopped",
  ]);
  expect(v.speaking).toBe(false);
  expect(v.until).toBe(100);
  expect(v.finish(b, 200)).toBe(false);
  expect(v.until).toBe(100);
  // A normal end finishes only the live speech.
  const c = v.start("third");
  expect(v.finish(c, 300)).toBe(true);
  expect(v.until).toBe(300);
  // A thrown stop never blocks the others.
  const d = v.start("fourth");
  v.onStop(d, () => {
    throw Error("x");
  });
  v.onStop(d, () => stopped.push("d"));
  v.stop(400);
  expect(stopped.at(-1)).toBe("d");
  v.reset();
  expect([v.text, v.until, v.speaking]).toEqual(["", 0, false]);
});

test("samples wait until the agent is ready; a preview allows only Confirm after the question", () => {
  const idle = {
    listening: true,
    sample: "idle" as const,
    preview: false,
    asked: false,
  };
  expect(sampleReady(idle, false)).toBe(true);
  expect(sampleReady(idle, true)).toBe(false);
  for (const sample of ["loading", "playing", "hearing"] as const)
    expect(sampleReady({ ...idle, sample }, false), sample).toBe(false);
  // Thinking, saving, speaking or connecting.
  expect(sampleReady({ ...idle, listening: false }, false)).toBe(false);
  const open = { ...idle, preview: true };
  expect(sampleReady(open, false)).toBe(false);
  expect(sampleReady(open, true)).toBe(false);
  expect(sampleReady({ ...open, asked: true }, true)).toBe(true);
  expect(sampleReady({ ...open, asked: true }, false)).toBe(false);
  expect(sampleReady({ ...open, asked: true, sample: "loading" }, true)).toBe(
    false,
  );
});

test("echo and barge-in turns cannot confirm; only a turn after the question can", () => {
  const v = new Voice();
  v.start("Mark X-1 as Resolved? Say Confirm or Cancel.");
  // Utterance that began while the question played (echo or barge-in).
  const echoAt = 1000;
  expect(echoAt <= v.until + 300).toBe(true);
  expect(isEcho("Say confirm", v.text)).toBe(true);
  v.stop(1500);
  const askEnd = v.until;
  expect(answersPreview(echoAt, askEnd)).toBe(false);
  expect(answersPreview(askEnd, askEnd)).toBe(false);
  expect(answersPreview(askEnd + 1, askEnd)).toBe(true);
  // Until the question ends nothing can confirm.
  expect(answersPreview(Date.now(), Infinity)).toBe(false);
});

test("Team rejection and no-op speech never names people or incidents", () => {
  const roster = [
    { id: "g", name: "Grace Hopper" },
    { id: "g2", name: "Grace Kelly" },
  ];
  for (const text of [
    "Assign this incident to Mallory",
    "Assign this incident to Grace",
    "把这个事件转派给 Mallory",
  ]) {
    const parsed = parseTriage(text, roster);
    expect(parsed && !parsed.ok, text).toBe(true);
    if (!parsed || parsed.ok) continue;
    const r = rejectionText(parsed);
    const team = rejectionSpeech(parsed.reason, r.speech, true, parsed.lang);
    expect(team, text).not.toMatch(/Mallory|Grace/);
    expect(rejectionSpeech(parsed.reason, r.speech, false, parsed.lang)).toBe(
      r.speech,
    );
  }
  const snap = {
    issue: "ACME-42",
    actor: roster[0],
    status: "open" as const,
    owner: roster[0],
  };
  const noop = planChange({ kind: "owner", owner: roster[0] }, snap, "en");
  expect(noop.ok).toBe(false);
  if (noop.ok) return;
  expect(noop.message).toMatch(/Grace Hopper/);
  for (const lang of ["en", "zh"])
    expect(noopSpeech(noop.message, true, lang)).not.toMatch(/Grace|ACME-42/);
  expect(noopSpeech(noop.message, false, "en")).toBe(noop.message);
});

test("live agent lifecycle: stable preview, Begin timeout, mic disconnect, no overlapping capture", () => {
  const src = readFileSync("app/demo/LiveAgent.tsx", "utf8");
  // The preview object is never replaced after its question (button clicks
  // during TTS keep matching it); the question end is tracked separately.
  expect(src).not.toMatch(/shownAt/);
  expect(src).toContain("askEnd.current = Date.now();");
  // Superseded speech never plays; one Voice owns playback.
  expect(src).toContain("if (!voice.current.live(v)) return;");
  expect(src).toContain("if (voice.current.live(v)) src.start();");
  // Busy jobs are released only by their owner.
  expect(src).toContain("if (busy.current === job) busy.current = 0;");
  // Freeze at SpeechStarted.
  expect(src).toContain("utter.current.speech(Date.now(), snapshot);");
  // Begin timeout and microphone disconnect end the session.
  expect(src).toContain("beginTimeoutMs");
  expect(src).toMatch(/addEventListener\("ended"/);
  expect(src).toMatch(/if \(!alive\(\)\) return stream\.getTracks\(\)/);
  // Samples blocked during fetch, playback, transcript and processing.
  expect(src).toContain('setSample("loading");');
  expect(src).toContain("disabled={!canSample(false)}");
  expect(src).toContain("disabled={!canSample(true) || stale}");
  // Unambiguous controls.
  expect(src).toContain("End live agent");
  expect(src).toContain("Try saying");
  const oncall = readFileSync("app/demo/OnCall.tsx", "utf8");
  expect(oncall).toContain("liveFirst && recorded && ready && !preview");
  expect(oncall).toContain("stopOther={stopRecorded}");
  expect(oncall).toContain('"End call and close"');
  // Token comments match AssemblyAI: usable for 8 s, not single-session.
  const server = readFileSync("convex/liveVoice.ts", "utf8");
  expect(server).not.toMatch(/single-session/);
});
