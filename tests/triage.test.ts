import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { demo, type Incident } from "../lib/incident";
import {
  filterQueue,
  pickSelection,
  queueCounts,
  safeName,
  selection,
  type QueueItem,
} from "../lib/triage";
import { teamReport } from "../lib/teamReport";
const modules = import.meta.glob("../convex/**/*.ts");
const generate = vi.hoisted(() => vi.fn());
vi.mock("openai", () => ({
  default: class {
    responses = { create: generate };
  },
}));
const sha = (c: string) => c.repeat(40);
const evidence = (commit: string) => ({
  checkpoint: "abcabcabcabc",
  agent: "agent",
  commit,
  created: "",
  files: ["src/a.py"],
  intent: "",
});
const incident = (id: string, c = "a", extra: Partial<Incident> = {}) => ({
  ...demo,
  id,
  title: "Fault " + id,
  release: "svc@" + sha(c),
  time: "2026-12-19T0" + id.length + ":00:00.000Z",
  evidence: undefined,
  ...extra,
});
function setup() {
  const t = convexTest(schema, modules);
  const who = (subject: string, role: string, org = "org", name?: string) =>
    t.withIdentity({ subject, org_id: org, role, name });
  return {
    t,
    admin: who("u-admin", "admin", "org", "Ada Admin"),
    viewer: who("u-viewer", "member", "org", "vic@example.com"),
    other: who("u-other", "member", "org", "Grace Hopper"),
    outsider: who("u-out", "admin", "elsewhere", "Mallory"),
  };
}
beforeEach(() => {
  vi.stubEnv("WORKOS_ORG_ID", "org");
  vi.stubEnv("OPENAI_API_KEY", "test-only");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

test("imports upsert per issue and refresh keeps owner, status and only a matching checkpoint", async () => {
  const { t, admin, viewer } = setup();
  await t.mutation(internal.incidents.save, {
    org: "org",
    data: incident("A"),
  });
  await t.mutation(internal.incidents.save, {
    org: "org",
    data: incident("BB"),
  });
  let queue = (await viewer.query(api.incidents.queue, {}))!.items;
  expect(queue.map((i) => i.id).sort()).toEqual(["A", "BB"]);
  expect(queue.every((i) => i.status === "open" && i.owner === null)).toBe(
    true,
  );
  expect(
    (await viewer.query(api.incidents.team, { issue: "A" }))?.data?.id,
  ).toBe("A");
  expect(
    (await viewer.query(api.incidents.team, { issue: "missing" }))?.data,
  ).toBeNull();
  await admin.mutation(api.incidents.attach, {
    metadata: evidence(sha("a")),
    issue: "A",
  });
  // Attaching to A never touches BB, even with the same SHA.
  expect(
    (await viewer.query(api.incidents.team, { issue: "BB" }))?.data?.evidence,
  ).toBeUndefined();
  const a = (await viewer.query(api.incidents.team, { issue: "A" }))!;
  await viewer.mutation(api.incidents.assign, {
    issue: "A",
    version: a.triage!.version,
    owner: "me",
  });
  const v1 = (await viewer.query(api.incidents.team, { issue: "A" }))!.triage!
    .version;
  await viewer.mutation(api.incidents.setStatus, {
    issue: "A",
    version: v1,
    status: "investigating",
  });
  // Refresh with the same SHA keeps triage and checkpoint.
  await t.mutation(internal.incidents.save, {
    org: "org",
    data: incident("A", "a", { title: "Renamed" }),
  });
  let refreshed = (await viewer.query(api.incidents.team, { issue: "A" }))!;
  expect(refreshed.data?.title).toBe("Renamed");
  expect(refreshed.data?.evidence?.checkpoint).toBe("abcabcabcabc");
  expect(refreshed.triage).toMatchObject({
    status: "investigating",
    owner: { name: safeName({ subject: "u-viewer" }) },
  });
  // A new release SHA drops the checkpoint but still keeps triage.
  await t.mutation(internal.incidents.save, {
    org: "org",
    data: incident("A", "b"),
  });
  refreshed = (await viewer.query(api.incidents.team, { issue: "A" }))!;
  expect(refreshed.data?.evidence).toBeUndefined();
  expect(refreshed.triage?.status).toBe("investigating");
  queue = (await viewer.query(api.incidents.queue, {}))!.items;
  expect(queue).toHaveLength(2);
  const rows = await t.run((ctx) => ctx.db.query("cases").collect());
  expect(rows).toHaveLength(2);
});

test("changed event, release or checkpoint bumps the version and rejects stale triage", async () => {
  const { t, admin, viewer } = setup();
  await t.mutation(internal.incidents.save, {
    org: "org",
    data: incident("A"),
  });
  const version = async () =>
    (await viewer.query(api.incidents.team, { issue: "A" }))!.triage!.version;
  // Same evidence: no bump.
  await t.mutation(internal.incidents.save, {
    org: "org",
    data: incident("A", "a", { title: "Same event, new title" }),
  });
  expect(await version()).toBe(0);
  // New event time.
  await t.mutation(internal.incidents.save, {
    org: "org",
    data: incident("A", "a", { time: "2026-12-20T00:00:00.000Z" }),
  });
  expect(await version()).toBe(1);
  await expect(
    viewer.mutation(api.incidents.setStatus, {
      issue: "A",
      version: 0,
      status: "resolved",
    }),
  ).rejects.toThrow(/changed/);
  // Attaching a checkpoint changes the evidence too; re-attaching the same does not.
  await admin.mutation(api.incidents.attach, {
    metadata: evidence(sha("a")),
    issue: "A",
  });
  expect(await version()).toBe(2);
  await admin.mutation(api.incidents.attach, {
    metadata: evidence(sha("a")),
    issue: "A",
  });
  expect(await version()).toBe(2);
  // A new release drops the checkpoint and bumps again.
  await t.mutation(internal.incidents.save, {
    org: "org",
    data: incident("A", "b", { time: "2026-12-20T00:00:00.000Z" }),
  });
  expect(await version()).toBe(3);
  await expect(
    viewer.mutation(api.incidents.assign, {
      issue: "A",
      version: 2,
      owner: "me",
    }),
  ).rejects.toThrow(/changed/);
  await viewer.mutation(api.incidents.assign, {
    issue: "A",
    version: 3,
    owner: "me",
  });
  // Legacy rows without a version start at 0 and bump on change.
  await t.run((ctx) =>
    ctx.db.insert("cases", { org: "org", data: incident("OLD") }),
  );
  await t.mutation(internal.incidents.save, {
    org: "org",
    data: incident("OLD", "c"),
  });
  expect(
    (await viewer.query(api.incidents.team, { issue: "OLD" }))!.triage!.version,
  ).toBe(1);
});

test("legacy single-case rows read with defaults and older clients keep working", async () => {
  const { t, admin, viewer } = setup();
  await t.run((ctx) =>
    ctx.db.insert("cases", { org: "org", data: incident("OLD") }),
  );
  const team = (await viewer.query(api.incidents.team, {}))!;
  expect(team.data?.id).toBe("OLD");
  expect(team.triage).toMatchObject({
    status: "open",
    owner: null,
    version: 0,
    history: [],
  });
  expect((await viewer.query(api.incidents.queue, {}))!.items[0]).toMatchObject(
    {
      id: "OLD",
      status: "open",
      version: 0,
    },
  );
  // Legacy attach without an issue accepts a single SHA match only.
  await admin.mutation(api.incidents.attach, { metadata: evidence(sha("a")) });
  expect(
    (await viewer.query(api.incidents.team, {}))?.data?.evidence,
  ).toBeTruthy();
  await t.mutation(internal.incidents.save, {
    org: "org",
    data: incident("NEW"),
  });
  await expect(
    admin.mutation(api.incidents.attach, { metadata: evidence(sha("a")) }),
  ).rejects.toThrow(/SHA/);
  await viewer.mutation(api.incidents.assign, {
    issue: "OLD",
    version: 1, // the legacy attach changed the evidence
    owner: "me",
  });
  expect(
    (await viewer.query(api.incidents.team, { issue: "OLD" }))?.triage?.version,
  ).toBe(2);
});

test("assignment uses registered teammates of the same org with safe names", async () => {
  const { t, admin, viewer, other, outsider } = setup();
  await t.mutation(internal.incidents.save, {
    org: "org",
    data: incident("A"),
  });
  await admin.mutation(api.incidents.join, {});
  await viewer.mutation(api.incidents.join, {});
  const grace = await other.mutation(api.incidents.join, {});
  const foreign = await outsider
    .mutation(api.incidents.join, {})
    .catch(() => null);
  expect(foreign).toBeNull();
  const list = (await viewer.query(api.incidents.members, {}))!;
  expect(list.map((m) => m.name)).toContain("Grace Hopper");
  expect(JSON.stringify(list)).not.toMatch(/@|u-viewer|u-admin|subject/);
  expect(list.filter((m) => m.me)).toHaveLength(1);
  let version = 0;
  version = await viewer.mutation(api.incidents.assign, {
    issue: "A",
    version,
    owner: grace,
  });
  expect(
    (await admin.query(api.incidents.team, { issue: "A" }))?.triage?.owner
      ?.name,
  ).toBe("Grace Hopper");
  version = await viewer.mutation(api.incidents.assign, {
    issue: "A",
    version,
    owner: "me",
  });
  version = await viewer.mutation(api.incidents.assign, {
    issue: "A",
    version,
    owner: "none",
  });
  const team = (await admin.query(api.incidents.team, { issue: "A" }))!;
  expect(team.triage?.owner).toBeNull();
  expect(team.triage?.history.map((h) => [h.kind, h.from, h.to])).toEqual([
    ["owner", null, "Grace Hopper"],
    ["owner", "Grace Hopper", expect.stringMatching(/^Teammate /)],
    ["owner", expect.stringMatching(/^Teammate /), null],
  ]);
  expect(JSON.stringify(team.triage)).not.toMatch(/@example/);
  // A member ID from another organization is rejected.
  const stranger = await t.run((ctx) =>
    ctx.db.insert("members", {
      org: "elsewhere",
      subject: "x",
      name: "X",
      seenAt: 0,
    }),
  );
  await expect(
    viewer.mutation(api.incidents.assign, {
      issue: "A",
      version,
      owner: stranger,
    }),
  ).rejects.toThrow(/teammate/);
  await expect(
    viewer.mutation(api.incidents.assign, {
      issue: "A",
      version,
      owner: "u-other" as never,
    }),
  ).rejects.toThrow();
});

test("status changes, reopen and stale versions are enforced", async () => {
  const { t, viewer, other } = setup();
  await t.mutation(internal.incidents.save, {
    org: "org",
    data: incident("A"),
  });
  let v = await viewer.mutation(api.incidents.setStatus, {
    issue: "A",
    version: 0,
    status: "investigating",
  });
  // A second viewer acting on the old version is rejected.
  await expect(
    other.mutation(api.incidents.assign, {
      issue: "A",
      version: 0,
      owner: "me",
    }),
  ).rejects.toThrow(/changed/);
  await expect(
    other.mutation(api.incidents.setStatus, {
      issue: "A",
      version: 0,
      status: "resolved",
    }),
  ).rejects.toThrow(/changed/);
  v = await other.mutation(api.incidents.setStatus, {
    issue: "A",
    version: v,
    status: "mitigated",
  });
  v = await other.mutation(api.incidents.setStatus, {
    issue: "A",
    version: v,
    status: "resolved",
  });
  v = await viewer.mutation(api.incidents.setStatus, {
    issue: "A",
    version: v,
    status: "open",
  });
  const team = (await viewer.query(api.incidents.team, { issue: "A" }))!;
  expect(team.triage?.status).toBe("open");
  expect(team.triage?.history.map((h) => h.to)).toEqual([
    "investigating",
    "mitigated",
    "resolved",
    "open",
  ]);
  await expect(
    viewer.mutation(api.incidents.setStatus, {
      issue: "A",
      version: v,
      status: "closed" as never,
    }),
  ).rejects.toThrow();
  await expect(
    viewer.mutation(api.incidents.setStatus, {
      issue: "nope",
      version: 0,
      status: "open",
    }),
  ).rejects.toThrow(/missing/);
});

test("tenant and role boundaries: no cross-org reads, members triage, admins import", async () => {
  const { t, viewer, outsider } = setup();
  await t.mutation(internal.incidents.save, {
    org: "org",
    data: incident("A"),
  });
  await t.run((ctx) =>
    ctx.db.insert("cases", { org: "elsewhere", data: incident("SECRET") }),
  );
  for (const who of [t, outsider]) {
    expect(await who.query(api.incidents.queue, {})).toBeNull();
    expect(await who.query(api.incidents.team, { issue: "A" })).toBeNull();
    expect(await who.query(api.incidents.members, {})).toBeNull();
    await expect(
      who.mutation(api.incidents.setStatus, {
        issue: "A",
        version: 0,
        status: "resolved",
      }),
    ).rejects.toThrow(/WorkOS/);
  }
  const queue = (await viewer.query(api.incidents.queue, {}))!.items;
  expect(queue.map((i) => i.id)).toEqual(["A"]);
  expect(
    (await viewer.query(api.incidents.team, { issue: "SECRET" }))?.data,
  ).toBeNull();
  await expect(
    viewer.action(api.incidents.sync, { issueId: "1" }),
  ).rejects.toThrow(/WorkOS/);
  await expect(
    viewer.mutation(api.incidents.attach, {
      metadata: evidence(sha("a")),
      issue: "A",
    }),
  ).rejects.toThrow(/WorkOS/);
  await expect(
    viewer.action(api.daytona.replay, {
      team: { issue: "A", time: "t", checkpoint: "c" },
    }),
  ).rejects.toThrow(/WorkOS/);
  // Public demo receipts never include team data.
  expect(await t.query(api.replays.latest, {})).toBeNull();
  expect(await t.query(api.replays.latest, { clock: true })).toBeNull();
});

test("receipts, Q&A and call reservations route to the selected incident", async () => {
  const { t, admin, viewer } = setup();
  vi.stubEnv("REPLAY_GITHUB_REPO", "example/sample");
  const fault = { path: "src/a.py", method: "f", line: 3, type: "ValueError" };
  for (const id of ["A", "BB"]) {
    await t.mutation(internal.incidents.save, {
      org: "org",
      data: incident(id, "a", { fault, evidence: evidence(sha("a")) }),
    });
  }
  const keyOf = async (issue: string) =>
    (await viewer.query(api.incidents.team, { issue }))!.target!.key;
  const [ka, kb] = [await keyOf("A"), await keyOf("BB")];
  expect(ka).not.toBe(kb);
  const receipt = (key: string, issue: string) => ({
    commit: sha("a"),
    finishedAt: Date.now(),
    elapsedMs: 1,
    results: [],
    detail: {
      key,
      issue,
      checkpoint: "abcabcabcabc",
      repo: "example/sample",
      frame: "src/a.py",
      method: "f",
      line: 3,
      model: "m",
      candidate: "c",
      tests: "t",
      digest: "d",
      observed: false,
    },
  });
  await t.run(async (ctx) => {
    await ctx.db.insert("teamRuns", {
      org: "org",
      key: ka,
      result: receipt(ka, "A"),
    });
    // A receipt with the same key in another org is never served.
    await ctx.db.insert("teamRuns", {
      org: "elsewhere",
      key: kb,
      result: receipt(kb, "BB"),
    });
  });
  expect(
    (await viewer.query(api.incidents.team, { issue: "A" }))?.verification
      ?.detail?.issue,
  ).toBe("A");
  expect(
    (await viewer.query(api.incidents.team, { issue: "BB" }))?.verification,
  ).toBeNull();
  // Legacy single-slot receipt still applies to its own key.
  await t.run((ctx) =>
    ctx.db.insert("sandboxRuns", {
      starts: [],
      retryAt: 0,
      team: receipt(kb, "BB"),
      teamOrg: "org",
    }),
  );
  expect(
    (await viewer.query(api.incidents.team, { issue: "BB" }))?.verification
      ?.detail?.issue,
  ).toBe("BB");
  // A fresh cached check is per key.
  expect(
    (await t.mutation(internal.replays.reserve, { org: "org", key: ka }))
      .status,
  ).toBe("cached");
  // Q&A reads only the selected incident.
  generate.mockResolvedValue({
    status: "completed",
    model: "m",
    output_text: "ok [Sentry]",
  });
  await viewer.action(api.investigate.ask, {
    question: "What failed?",
    source: {
      issue: "BB",
      eventUtc: incident("BB").time,
      checkpoint: "abcabcabcabc",
    },
  });
  const input = generate.mock.calls[0][0].input as string;
  expect(input).toContain('"issue":"BB"');
  expect(input).not.toContain('"issue":"A"');
  await expect(
    viewer.action(api.investigate.ask, {
      question: "What failed?",
      source: {
        issue: "BB",
        eventUtc: incident("A").time,
        checkpoint: "abcabcabcabc",
      },
    }),
  ).rejects.toThrow(/evidence changed/);
  // Daytona rejects a stale selection before any network or sandbox use.
  await expect(
    admin.action(api.daytona.replay, {
      team: {
        issue: "BB",
        time: incident("A").time,
        checkpoint: "abcabcabcabc",
      },
    }),
  ).rejects.toThrow(/changed/);
  // On-call reservations snapshot the selected incident.
  vi.useFakeTimers();
  const id = await t.mutation(internal.callState.reserve, {
    org: "org",
    issue: "BB",
    eventUtc: incident("BB").time,
  });
  const call = await t.run((ctx) => ctx.db.get(id));
  expect(call?.snapshot.id).toBe("BB");
  await expect(
    t.mutation(internal.callState.reserve, {
      org: "org",
      issue: "A",
      eventUtc: "stale",
    }),
  ).rejects.toThrow(/Reload/);
  vi.useRealTimers();
});

test("queue filters, stable selection, safe names and export include triage", () => {
  const item = (
    id: string,
    status: QueueItem["status"],
    owner: string | null,
    updatedAt: number,
  ): QueueItem => ({
    id,
    title: "T " + id,
    environment: "prod",
    error: "E",
    time: "",
    status,
    owner: owner ? { id: owner, name: owner === "me1" ? "Me" : "Other" } : null,
    updatedAt,
    version: 0,
    linked: false,
  });
  const items = [
    item("A", "open", null, 1),
    item("B", "investigating", "me1", 3),
    item("C", "resolved", "o1", 5),
  ];
  const ids = (f: Parameters<typeof filterQueue>[1]) =>
    filterQueue(items, f, "me1").map((i) => i.id);
  expect(ids({ search: "", status: "active", owner: "all" })).toEqual([
    "B",
    "A",
  ]);
  expect(ids({ search: "", status: "all", owner: "all" })).toEqual([
    "B",
    "A",
    "C",
  ]);
  expect(ids({ search: "", status: "all", owner: "mine" })).toEqual(["B"]);
  expect(ids({ search: "", status: "all", owner: "unassigned" })).toEqual([
    "A",
  ]);
  expect(ids({ search: "other", status: "all", owner: "all" })).toEqual(["C"]);
  expect(
    filterQueue(items, { search: "", status: "all", owner: "mine" }, null),
  ).toEqual([]);
  // A pinned selection survives reordering and filters; it is never replaced.
  const reordered = [items[2], items[0], items[1]];
  const active = filterQueue(
    reordered,
    { search: "", status: "active", owner: "all" },
    "me1",
  );
  expect(selection(reordered, active, "A")).toMatchObject({
    current: "A",
    hidden: false,
    missing: false,
  });
  expect(selection(reordered, active, "C")).toMatchObject({
    current: "C",
    hidden: true,
  });
  expect(selection(reordered, active, "gone")).toMatchObject({
    current: null,
    missing: true,
    initial: "B",
  });
  expect(selection(reordered, [], null)).toMatchObject({
    current: null,
    missing: false,
    initial: "C",
  });
  expect(selection([], [], null).initial).toBeNull();
  expect(queueCounts(items, "me1")).toMatchObject({
    all: 3,
    active: 2,
    mine: 1,
    unassigned: 1,
    open: 1,
    investigating: 1,
    resolved: 1,
    mitigated: 0,
  });
  expect(pickSelection(items, "C")).toBe("C");
  expect(pickSelection(items, "gone")).toBe("A");
  expect(pickSelection([], "A")).toBeNull();
  expect(safeName({ subject: "s", name: "  Ada\nLovelace " })).toBe(
    "Ada Lovelace",
  );
  for (const name of ["ada@example.com", "https://x.y", "+15551234567", "<>"])
    expect(safeName({ subject: "s", name })).toMatch(
      /^Teammate [0-9A-Z]{1,4}$/,
    );
  expect(
    safeName({ subject: "s", givenName: "Grace", familyName: "Hopper" }),
  ).toBe("Grace Hopper");
  const text = teamReport(incident("A"), null, [], {
    status: "mitigated",
    owner: { name: "Grace Hopper" },
    history: [
      {
        at: 0,
        kind: "status",
        by: "Grace Hopper",
        from: "open",
        to: "mitigated",
      },
    ],
  });
  expect(text).toContain("Status Mitigated · Owner Grace Hopper");
  expect(text).toContain("status Open → Mitigated");
});
