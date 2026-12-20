import { describe, test, beforeEach, afterEach, vi, expect } from "vitest";
import { convexTest } from "convex-test";
import { readFileSync } from "node:fs";
import schema from "../convex/schema";
import { api } from "../convex/_generated/api";
import { parseEntire } from "../lib/incident";
import { modelInput, scrub } from "../lib/investigation";
import { demo } from "../lib/incident";

const modules = import.meta.glob("../convex/**/*.ts");
const recorded = process.env.BLACKBOX_TEST_METADATA;
const evidence = parseEntire(
  recorded
    ? JSON.parse(readFileSync(recorded, "utf8"))
    : {
        checkpoint_id: "abcdefabcdef",
        commit_sha: "a".repeat(40),
        files_touched: ["src/example.ts"],
        agent: "Sample agent",
      },
);
const release = "sample@" + evidence.commit;
const source = {
  issue: "TEST-1",
  eventUtc: "2026-12-19T15:00:00.000Z",
  checkpoint: evidence.checkpoint,
};
function setup() {
  const t = convexTest(schema, modules);
  return {
    t,
    admin: t.withIdentity({
      subject: "owner",
      org_id: "test-team",
      role: "admin",
    }),
    viewer: t.withIdentity({
      subject: "viewer",
      org_id: "test-team",
      role: "member",
    }),
    outsider: t.withIdentity({
      subject: "outside",
      org_id: "other",
      role: "admin",
    }),
  };
}
const fetchStub = vi.fn();
beforeEach(() => {
  vi.stubGlobal("fetch", fetchStub);
  for (const [key, value] of Object.entries({
    WORKOS_ORG_ID: "test-team",
    SENTRY_ORG: "demo",
    SENTRY_PROJECT: "example",
    SENTRY_AUTH_TOKEN: "example",
    ASSEMBLYAI_API_KEY: "example",
    OPENAI_API_KEY: "example",
    OPENAI_MODEL: "test-model",
  }))
    vi.stubEnv(key, value);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fetchStub.mockReset();
});
describe("in-memory Convex plus simulated HTTP providers", () => {
  test("an admin imports a Sentry issue, links Entire, then a member transcribes and asks", async () => {
    const { admin, viewer, outsider } = setup();
    let sent = "";
    fetchStub.mockImplementation(async (url: string, options: RequestInit) => {
      if (
        url ===
        "https://sentry.io/api/0/organizations/demo/issues/42/?statsPeriod=24h"
      )
        return Response.json({
          shortId: source.issue,
          title: "Simulated fault",
          project: { slug: "example" },
          stats: { "24h": [[1700000000, 3]] },
        });
      if (
        url ===
        "https://sentry.io/api/0/organizations/demo/issues/42/events/latest/"
      )
        return Response.json({
          release: { version: release },
          dateCreated: source.eventUtc,
          title: "Test fault for synthetic@example.com",
          user: "PRIVATE",
        });
      if (url.endsWith("/v2/upload"))
        return Response.json({ upload_url: "https://example.invalid/clip" });
      if (url.endsWith("/v2/transcript"))
        return Response.json({ id: "testclip" });
      if (url.endsWith("/v2/transcript/testclip"))
        return Response.json({ status: "completed", text: "What changed?" });
      if (url === "https://api.openai.com/v1/responses") {
        sent = String(options.body);
        return Response.json({
          object: "response",
          model: "test-model",
          status: "completed",
          output: [
            {
              type: "message",
              role: "assistant",
              content: [
                { type: "output_text", text: "Sample answer [Entire]" },
              ],
            },
          ],
        });
      }
      throw Error("Unexpected HTTP route");
    });
    await admin.action(api.incidents.sync, { issueId: "42" });
    await expect(
      admin.mutation(api.incidents.attach, {
        metadata: { ...evidence, commit: "b".repeat(40) },
      }),
    ).rejects.toThrow(/SHA/);
    await admin.mutation(api.incidents.attach, { metadata: evidence });
    expect(
      (await viewer.query(api.incidents.team, {}))?.data?.evidence?.checkpoint,
    ).toBe(evidence.checkpoint);
    expect(await outsider.query(api.incidents.team, {})).toBeNull();
    const question = await viewer.action(api.voice.transcribe, {
      audio: new Uint8Array([1, 2, 3]).buffer,
    });
    const r = await viewer.action(api.investigate.ask, { question, source });
    expect(r.text).toBe("Sample answer [Entire]");
    expect(fetchStub).toHaveBeenCalledTimes(6);
    expect(JSON.parse(sent).store).toBe(false);
    expect(sent).toContain(evidence.checkpoint);
    expect(sent).toContain("What changed?");
    expect(sent).not.toContain("synthetic@example.com");
    expect(sent).not.toContain("PRIVATE");
  });
  test("guest, member and cross-organization access checked before any network I/O", async () => {
    const { t, viewer, outsider } = setup();
    await expect(
      t.action(api.investigate.ask, { source, question: "test" }),
    ).rejects.toThrow(/WorkOS/);
    await expect(
      viewer.action(api.incidents.sync, { issueId: "42" }),
    ).rejects.toThrow(/WorkOS/);
    await expect(
      outsider.action(api.voice.transcribe, { audio: new ArrayBuffer(1) }),
    ).rejects.toThrow(/WorkOS/);
    await expect(
      outsider.mutation(api.incidents.attach, { metadata: evidence }),
    ).rejects.toThrow(/WorkOS/);
    await expect(
      viewer.action(api.investigate.ask, { source, question: "test" }),
    ).rejects.toThrow(/evidence changed/);
    expect(fetchStub).not.toHaveBeenCalled();
  });
  test("model context omits irrelevant fields and common sensitive strings", () => {
    expect(scrub("token=abc me@example.com https://example.com/priv")).toBe(
      "[redacted] [email] [URL]",
    );
    expect(scrub("sntryu_sample sntrys_sample")).toBe("[redacted] [redacted]");
    expect(modelInput("Why?", demo, null)).toContain("Synthetic example");
    expect(modelInput("Why?", demo)).not.toContain("Simulation");
  });
});

describe("public demo questions", () => {
  const request = {
    visitor: "82df1291-f36c-4074-8b9d-fdc6191a08be",
    question: "What is the error?",
  };
  const success = () =>
    Response.json({
      object: "response",
      status: "completed",
      model: "gpt-6-luna",
      output: [
        {
          type: "message",
          role: "assistant",
          content: [
            { type: "output_text", text: "UnknownCouponError [Sentry]" },
          ],
        },
      ],
    });
  beforeEach(() => {
    vi.stubEnv("PUBLIC_DEMO_QA", "enabled");
  });
  test("any guest can ask Luna about the fixed case, without reading team data or sending identity", async () => {
    const { t } = setup();
    fetchStub.mockImplementation(success);
    const answer = await t.action(api.demoAsk.ask, {
      ...request,
      previousQuestion: "Email me at example@example.com",
    });
    expect(answer.model).toBe("gpt-6-luna");
    expect(answer.text).toContain("[Sentry]");
    const [url, options] = fetchStub.mock.calls[0];
    expect(url).toBe("https://api.openai.com/v1/responses");
    const body = JSON.parse(options.body);
    expect(body).toMatchObject({
      model: "gpt-6-luna",
      store: false,
      max_output_tokens: 640,
    });
    expect(body.input).not.toContain(request.visitor);
    expect(body.input).not.toContain("example@example.com");
    const { evidence } = JSON.parse(body.input);
    expect(evidence.Sentry.issue).toBe("BLACKBOX-TEST-1");
    expect(evidence.Entire.files).toHaveLength(7);
    expect(
      evidence.Entire.decisionReplay.frames.map(
        (f: { record: number }) => f.record,
      ),
    ).toEqual([20, 22, 23, 25]);
    expect(evidence.Entire.decisionReplay.frames[1].detail).toContain("NOPE");
    expect(evidence.Inputs.results[1].resultCents).toBe(1080);
    expect(evidence.AssemblyAI.transcript).toContain("How many files");
    const ledger = await t.run((ctx) => ctx.db.query("demoQuota").collect());
    expect(JSON.stringify(ledger)).not.toContain(request.question);
    expect(await t.query(api.incidents.team, {})).toBeNull();
  });
  test("disabled, invalid and oversized requests fail before billing", async () => {
    const { t } = setup();
    for (const change of [
      { question: " " },
      { question: "x".repeat(501) },
      { visitor: "bad" },
      { previousQuestion: "x".repeat(501) },
    ]) {
      await expect(
        t.action(api.demoAsk.ask, { ...request, ...change }),
      ).rejects.toThrow();
    }
    vi.stubEnv("PUBLIC_DEMO_QA", "disabled");
    await expect(t.action(api.demoAsk.ask, request)).rejects.toThrow(
      /unavailable/,
    );
    expect(fetchStub).not.toHaveBeenCalled();
  });
  test("throttles one tab and caps the global minute regardless of tab IDs", async () => {
    const { t } = setup();
    fetchStub.mockImplementation(success);
    for (let i = 0; i < 5; i++) await t.action(api.demoAsk.ask, request);
    await expect(t.action(api.demoAsk.ask, request)).rejects.toThrow(/minute/);
    for (let i = 0; i < 7; i++)
      await t.action(api.demoAsk.ask, {
        ...request,
        visitor: crypto.randomUUID(),
      });
    await expect(
      t.action(api.demoAsk.ask, { ...request, visitor: crypto.randomUUID() }),
    ).rejects.toThrow(/minute/);
    expect(fetchStub).toHaveBeenCalledTimes(12);
  });
  test("rejects daily and monthly overages, ages out attempts and hides provider diagnostics", async () => {
    const { t } = setup();
    const day = 86400000;
    const id = await t.run((ctx) =>
      ctx.db.insert("demoQuota", {
        timestamps: Array(120).fill(Date.now()),
        recent: [],
      }),
    );
    await expect(t.action(api.demoAsk.ask, request)).rejects.toThrow(/limit/);
    await t.run((ctx) =>
      ctx.db.patch(id, { timestamps: Array(1000).fill(Date.now() - day * 2) }),
    );
    await expect(t.action(api.demoAsk.ask, request)).rejects.toThrow(/limit/);
    expect(fetchStub).not.toHaveBeenCalled();
    await t.run((ctx) =>
      ctx.db.patch(id, { timestamps: Array(1000).fill(Date.now() - day * 31) }),
    );
    fetchStub.mockImplementation(() =>
      Response.json(
        { error: { message: "private diagnostic" } },
        { status: 429 },
      ),
    );
    await expect(t.action(api.demoAsk.ask, request)).rejects.toThrow(
      /Luna could not answer/,
    );
    expect(fetchStub).toHaveBeenCalledTimes(1);
    expect((await t.run((ctx) => ctx.db.get(id)))?.timestamps).toHaveLength(1);
  });
});
