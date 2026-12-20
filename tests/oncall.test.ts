import { afterEach, beforeEach, test, vi, expect } from "vitest";
import { convexTest } from "convex-test";
import { getExpectedTwilioSignature } from "twilio/lib/webhooks/webhooks";
import schema from "../convex/schema";
import { api } from "../convex/_generated/api";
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
      return Response.json({ status: "completed", text: "Which file?" });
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
async function setup() {
  vi.useFakeTimers();
  const t = convexTest(schema, modules);
  await t.run((ctx) => ctx.db.insert("cases", { org: "test", data: demo }));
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
