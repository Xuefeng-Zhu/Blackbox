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
