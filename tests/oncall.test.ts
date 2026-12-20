import { afterEach, beforeEach, test, vi, expect } from "vitest";
import { convexTest } from "convex-test";
import { getExpectedTwilioSignature } from "twilio/lib/webhooks/webhooks";
import schema from "../convex/schema";
import { api } from "../convex/_generated/api";
import { readFileSync } from "node:fs";
import { targetKey, publicTarget } from "../lib/replayTarget";
import spoken from "../app/demo/spoken.json";
import { event, checkpoint } from "../lib/publicRun";
import {
  replayCommand,
  replayPhrase,
  supportsReplay,
  voiceReplay,
} from "../lib/voiceReplay";
import { demo } from "../lib/incident";
import { pcm16 } from "../lib/voiceClip";
import { capture } from "../app/demo/capture";

const modules = import.meta.glob("../convex/**/*.ts");
const site = "https://test.convex.site",
  account = "AC" + "a".repeat(32),
  sid = "CA" + "b".repeat(32);
const media = "RE" + "c".repeat(32);
const visitor = crypto.randomUUID();
const pcm = new Int16Array(16000).fill(100).buffer;
const fake = vi.fn();
let transcript = "Which file?";
const args = { issue: demo.id, eventUtc: demo.time };
const env = {
  WORKOS_ORG_ID: "test",
  CONVEX_SITE_URL: site,
  TWILIO_ACCOUNT_SID: account,
  TWILIO_AUTH_TOKEN: "test",
  TWILIO_FROM_NUMBER: "+12025550101",
  ONCALL_TO_NUMBER: "+12025550102",
  ONCALL_PIN: "123456",
  ONCALL_ENABLED: "enabled",
  PUBLIC_DEMO_QA: "enabled",
  PUBLIC_DEMO_VOICE: "enabled",
  ASSEMBLYAI_API_KEY: "example",
  OPENAI_API_KEY: "example",
};
beforeEach(() => {
  transcript = "Which file?";
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  vi.stubGlobal("fetch", fake);
  fake.mockImplementation((url: string, options: RequestInit) => {
    if (url.endsWith("/Calls.json")) return Response.json({ sid });
    if (url.endsWith(media + ".wav")) return new Response(pcm);
    if (url.endsWith(media + ".json"))
      return new Response(null, { status: 204 });
    if (url.endsWith("/v2/upload"))
      return Response.json({ upload_url: "https://example.invalid/test" });
    if (url.endsWith("/v2/transcript")) return Response.json({ id: "clip" });
    if (url.endsWith("/v2/transcript/clip"))
      return Response.json({ status: "completed", text: transcript });
    if (url.endsWith("/v1/responses"))
      return Response.json({
        object: "response",
        status: "completed",
        model: "gpt-6-luna",
        output: [
          {
            type: "message",
            role: "assistant",
            content: [
              {
                type: "output_text",
                text: "Check payments <first> & confirm.",
              },
            ],
          },
        ],
      });
    throw Error("Unexpected route: " + url + " " + options.method);
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  fake.mockReset();
});

test("public PCM is bounded, wrapped as WAV, deleted at provider and separately throttled", async () => {
  const t = convexTest(schema, modules);
  for (const len of [0, 31999, 32001, 640002, 32000])
    await expect(
      t.action(api.demoVoice.transcribe, {
        visitor,
        pcm: new ArrayBuffer(len),
      }),
    ).rejects.toThrow();
  vi.stubEnv("PUBLIC_DEMO_VOICE", "off");
  await expect(
    t.action(api.demoVoice.transcribe, { visitor, pcm }),
  ).rejects.toThrow(/off/);
  expect(fake).not.toHaveBeenCalled();
  vi.stubEnv("PUBLIC_DEMO_VOICE", "enabled");
  for (let i = 0; i < 3; i++)
    expect(await t.action(api.demoVoice.transcribe, { visitor, pcm })).toBe(
      "Which file?",
    );
  const wav = fake.mock.calls[0][1].body as Buffer;
  expect(wav.toString("ascii", 0, 4)).toBe("RIFF");
  expect(wav.readUInt32LE(24)).toBe(16000);
  expect(wav.readUInt32LE(40)).toBe(32000);
  expect(fake.mock.calls[3][1].method).toBe("DELETE");
  await expect(
    t.action(api.demoVoice.transcribe, { visitor, pcm }),
  ).rejects.toThrow(/minute/);
  await t.action(api.demoAsk.ask, { question: "Which file?", visitor });
  const input = JSON.parse(JSON.parse(fake.mock.calls.at(-1)![1].body).input);
  expect(input.evidence.Entire.changedFileCount).toBe(7);
  const rows = await t.run((ctx) => ctx.db.query("demoQuota").collect());
  expect(rows).toHaveLength(2);
  expect(JSON.stringify(rows)).not.toContain("Which file?");
});
test("microphone permission arriving after cancel stops the stream and never submits", async () => {
  const stopped = vi.fn(),
    transcribe = vi.fn(),
    failed = vi.fn();
  const stream = { getTracks: () => [{ stop: stopped }] };
  const getUserMedia = vi.fn(async () => stream);
  vi.stubGlobal("window", {
    MediaRecorder: class {},
    OfflineAudioContext: class {},
    clearTimeout,
  });
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  const session = capture(false, { started: vi.fn(), transcribe, failed });
  session.cancel();
  await Promise.resolve();
  expect(getUserMedia).toHaveBeenCalledOnce();
  expect(stopped).toHaveBeenCalledOnce();
  expect(transcribe).not.toHaveBeenCalled();
  expect(failed).not.toHaveBeenCalled();
  const samples = new Float32Array(400000).fill(0.5);
  expect(
    pcm16({
      sampleRate: 16000,
      numberOfChannels: 1,
      length: samples.length,
      getChannelData: () => samples,
    }).byteLength,
  ).toBe(640000);
});
async function setup(data = demo) {
  vi.useFakeTimers();
  const t = convexTest(schema, modules);
  await t.run((ctx) => ctx.db.insert("cases", { org: "test", data }));
  const admin = t.withIdentity({
    subject: "admin",
    org_id: "test",
    role: "admin",
  });
  const post = async (
    path: string,
    fields: Record<string, string>,
    bad = false,
  ) => {
    const params = { AccountSid: account, CallSid: sid, ...fields };
    const sig = getExpectedTwilioSignature(
      bad ? "incorrect" : "test",
      site + "/oncall/" + path,
      params,
    );
    return t.fetch("/oncall/" + path, {
      method: "POST",
      headers: {
        "X-Twilio-Signature": sig,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams(params).toString(),
    });
  };
  return { t, admin, post };
}
test("only configured team admins can call a fixed number and PIN consent gates the incident", async () => {
  const { t, admin, post } = await setup();
  await expect(t.action(api.phone.dial, args)).rejects.toThrow(/WorkOS/);
  await expect(
    t
      .withIdentity({ subject: "member", org_id: "test", role: "member" })
      .action(api.phone.dial, args),
  ).rejects.toThrow(/WorkOS/);
  vi.stubEnv("ONCALL_ENABLED", "off");
  await expect(admin.action(api.phone.dial, args)).rejects.toThrow(
    /configured/,
  );
  vi.stubEnv("ONCALL_ENABLED", "enabled");
  await expect(
    admin.action(api.phone.dial, { ...args, issue: "other" }),
  ).rejects.toThrow(/Reload/);
  expect(fake).not.toHaveBeenCalled();
  await admin.action(api.phone.dial, args);
  const body = fake.mock.calls[0][1].body as URLSearchParams;
  expect(body.get("To")).toBe(env.ONCALL_TO_NUMBER);
  expect(body.get("Twiml")).not.toContain(demo.id);
  expect(body.get("Twiml")).toContain("six digit");
  await expect(admin.action(api.phone.dial, args)).rejects.toThrow(
    /ten minutes/,
  );
  expect(
    (await post("consent/0", { Digits: env.ONCALL_PIN }, true)).status,
  ).toBe(403);
  expect(
    await (await post("consent/0", { Digits: "000000" })).text(),
  ).toContain("<Hangup");
  expect(
    await (await post("consent/0", { Digits: env.ONCALL_PIN })).text(),
  ).not.toContain(demo.id);
});
test("signed phone recording, async transcription, spoken follow-up, cleanup and expiry", async () => {
  const { t, admin, post } = await setup();
  await admin.action(api.phone.dial, args);
  const opening = await (
    await post("consent/0", { Digits: env.ONCALL_PIN })
  ).text();
  expect(opening).toContain(demo.id);
  expect(opening).toContain("media/1");
  expect(await (await post("wait/1", {})).text()).toContain("Redirect");
  for (let step = 1; step <= 3; step++) {
    const fields = { RecordingSid: media, RecordingStatus: "completed" };
    await post("media/" + step, fields);
    await post("media/" + step, fields);
    await vi.advanceTimersByTimeAsync(1);
    await t.finishInProgressScheduledFunctions();
    const spoken = await (await post("wait/" + step, {})).text();
    expect(spoken).toContain("Check payments &lt;first&gt; &amp; confirm.");
    expect(spoken).toContain(step === 3 ? "<Hangup" : "media/" + (step + 1));
  }
  const calls = fake.mock.calls.filter(([url]) =>
    url.endsWith("/v1/responses"),
  );
  expect(calls).toHaveLength(3);
  expect(calls[1][1].body).toContain("previousQuestion");
  expect(calls[1][1].body).not.toContain(env.ONCALL_TO_NUMBER);
  expect(fake.mock.calls.filter(([, o]) => o.method === "DELETE")).toHaveLength(
    6,
  );
  await vi.advanceTimersByTimeAsync(610000);
  await t.finishInProgressScheduledFunctions();
  expect(await t.run((ctx) => ctx.db.query("onCall").collect())).toEqual([]);
});
test("a microphone stream stops at 20 seconds and sends one mono clip", async () => {
  vi.useFakeTimers();
  const track = { stop: vi.fn() };
  const getUserMedia = vi.fn(async () => ({
    getTracks: () => [track],
    getAudioTracks: () => [track],
  }));
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  class Recorder {
    state = "inactive";
    ondataavailable!: (event: { data: Blob }) => void;
    onstop!: () => void;
    start() {
      this.state = "recording";
    }
    stop() {
      this.state = "inactive";
      this.ondataavailable({ data: new Blob(["sample"]) });
      this.onstop();
    }
  }
  class Decoder {
    async decodeAudioData() {
      return {
        length: 320000,
        sampleRate: 16000,
        numberOfChannels: 1,
        getChannelData: () => new Float32Array(320000).fill(0.2),
      };
    }
  }
  vi.stubGlobal("MediaRecorder", Recorder);
  vi.stubGlobal("OfflineAudioContext", Decoder);
  vi.stubGlobal("window", {
    MediaRecorder: Recorder,
    OfflineAudioContext: Decoder,
    setTimeout,
    clearTimeout,
  });
  const handlers = { started: vi.fn(), transcribe: vi.fn(), failed: vi.fn() };
  capture(false, handlers);
  await vi.advanceTimersByTimeAsync(19999);
  expect(handlers.started).toHaveBeenCalledOnce();
  expect(handlers.transcribe).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(track.stop).toHaveBeenCalled();
  expect(handlers.failed).not.toHaveBeenCalled();
  expect(handlers.transcribe).toHaveBeenCalledOnce();
  expect(handlers.transcribe.mock.calls[0][0].byteLength).toBe(640000);
});

const matched = {
  ...demo,
  id: event.issue,
  time: event.time,
  environment: event.environment,
  release: event.release,
  error: event.error,
};
const replayResult = {
  detail: {
    key: targetKey(publicTarget("coupon")),
    issue: event.issue,
    checkpoint: checkpoint.id,
    repo: "ffelten/orbit-billing",
    frame: event.frame,
    method: event.method,
    line: event.line,
    model: "gpt-6-luna",
    candidate: "test",
    tests: "test",
    digest: "abc",
    observed: true,
  },
  commit: checkpoint.commit,
  finishedAt: Date.now(),
  elapsedMs: 1280,
  results: [
    {
      code: event.coupon,
      original: "UnknownCouponError L23",
      candidate: "Ask for another code",
    },
    { code: "WELCOME10", original: "$10.80", candidate: "$10.80" },
    { code: "ANNUAL20", original: "$9.60", candidate: "$9.60" },
  ],
};

test("voice commands require an affirmative, complete instruction in English or Chinese", () => {
  for (const text of [
    replayPhrase,
    "Can you please reproduce the incident and then verify the fix in Daytona?",
    "Run Daytona.",
    "Verify the proposed fix!",
    "Reproduce this issue.",
  ]) {
    expect(replayCommand(text)).toBe("en");
  }
  for (const text of [
    "请用 Daytona 复现故障并验证修复。",
    "复现一下这个错误，验证修复方案",
    "帮我验证一下修复",
    "复现故障",
  ]) {
    expect(replayCommand(text)).toBe("zh");
  }
  for (const text of [
    "不要复现故障",
    "修复验证通过了吗？",
    "What did Daytona find?",
    "Did you verify the fix?",
    "Don't run Daytona",
    "Run Daytona and deploy the patch",
    "Explain how to reproduce the incident",
    "run daytona" + " ".repeat(500),
    "",
  ]) {
    expect(replayCommand(text)).toBeNull();
  }
  for (const key of ["id", "release", "time", "environment"])
    expect(supportsReplay({ ...matched, [key]: "other" })).toBe(false);
});

test("spoken results distinguish cache and failure and use the verified numbers", async () => {
  const fresh = await voiceReplay("en", async () => ({
    result: replayResult,
    cached: false,
  }));
  expect(fresh.text).toMatch(
    /New Daytona.*6 checks.*line 23.*\$10.80.*\$9.60.*No fix was deployed/,
  );
  const shared = await voiceReplay("zh", async () => ({
    result: replayResult,
    cached: true,
  }));
  expect(shared.text).toMatch(/共享结果.*第 23 行.*未部署/);
  const failed = await voiceReplay("en", async () => {
    throw Error("private message");
  });
  expect(failed.ok).toBe(false);
  expect(failed.text).not.toMatch(/private|passed|\$10/);
  expect((await voiceReplay("zh", async () => undefined)).text).toContain(
    "未能完成",
  );
});

test.each([true, false])(
  "signed voice replay only uses the matching incident (matches = %s)",
  async (match) => {
    const data = match ? matched : demo;
    const { t, admin, post } = await setup(data);
    vi.stubEnv("DAYTONA_API_KEY", "test");
    await t.run((ctx) =>
      ctx.db.insert("sandboxRuns", {
        retryAt: 0,
        starts: [],
        last: replayResult,
      }),
    );
    await admin.action(api.phone.dial, { issue: data.id, eventUtc: data.time });
    const opening = await (
      await post("consent/0", { Digits: env.ONCALL_PIN })
    ).text();
    expect(opening.includes(replayPhrase)).toBe(match);
    transcript = replayPhrase;
    await post("media/1", {
      RecordingSid: media,
      RecordingStatus: "completed",
    });
    await vi.advanceTimersByTimeAsync(1);
    await t.finishInProgressScheduledFunctions();
    const spoken = await (await post("wait/1", {})).text();
    expect(spoken).toContain(
      match ? "shared Daytona result" : "No sandbox was started",
    );
    expect(spoken.includes("6 checks passed")).toBe(match);
    expect(spoken).toContain("media/2");
    expect(fake.mock.calls.some(([url]) => url.endsWith("/v1/responses"))).toBe(
      false,
    );
    expect(
      fake.mock.calls.filter(([, o]) => o.method === "DELETE"),
    ).toHaveLength(2);
    transcript = "What do the tests prove?";
    await post("media/2", {
      RecordingSid: media,
      RecordingStatus: "completed",
    });
    await vi.advanceTimersByTimeAsync(1);
    await t.finishInProgressScheduledFunctions();
    const followUp = fake.mock.calls.find(([url]) =>
      url.endsWith("/v1/responses"),
    );
    expect(JSON.parse(JSON.parse(followUp![1].body).input).Daytona).toEqual(
      match ? replayResult : undefined,
    );
  },
);

test("both command samples are mono PCM and every outcome has matching narration", async () => {
  for (const lang of ["en", "zh"] as const) {
    const suffix = lang === "zh" ? "-zh" : "";
    const wav = readFileSync("public/demo/daytona" + suffix + ".wav");
    expect(wav.toString("ascii", 36, 40)).toBe("data");
    expect(wav.readUInt16LE(22)).toBe(1);
    expect(wav.readUInt32LE(24)).toBe(16000);
    expect(wav.readUInt16LE(34)).toBe(16);
    for (const state of ["shared", "new", "failed"]) {
      const { text } = await voiceReplay(lang, async () =>
        state === "failed"
          ? undefined
          : { result: replayResult, cached: state === "shared" },
      );
      const filename = spoken[text as keyof typeof spoken];
      expect(filename).toBe("replay" + suffix + "-" + state + ".mp3");
      expect(readFileSync("public/demo/" + filename).length).toBeGreaterThan(
        10000,
      );
    }
  }
});
