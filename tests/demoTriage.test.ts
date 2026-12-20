import { afterEach, expect, test, vi } from "vitest";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import {
  caseHash,
  describeChange,
  initialRoom,
  newRoom,
  personaName,
  personas,
  readRoom,
  triageMarkdown,
  validRoom,
} from "../lib/demoTriage";
import { caseReport, demoCases, readCase } from "../lib/demoCases";
import { filterQueue, queueCounts, type QueueItem } from "../lib/triage";
const modules = import.meta.glob("../convex/**/*.ts");
const roomA = "0b9a6f4e-2c1d-4e8f-9a7b-3c2d1e0f9a8b";
const roomB = "7d6c5b4a-3e2f-4a1b-8c9d-0e1f2a3b4c5d";
afterEach(() => {
  vi.useRealTimers();
});
const status = (
  room: string,
  caseId: "coupon" | "period" | "clock",
  version: number,
  s: "open" | "investigating" | "mitigated" | "resolved",
  actor: "avery" | "blake" | "casey" = "avery",
) => ({
  room,
  caseId,
  version,
  actor,
  change: { kind: "status" as const, status: s },
});
const owner = (
  room: string,
  caseId: "coupon" | "period" | "clock",
  version: number,
  o: "avery" | "blake" | "casey" | "none",
  actor: "avery" | "blake" | "casey" = "avery",
) => ({
  room,
  caseId,
  version,
  actor,
  change: { kind: "owner" as const, owner: o },
});

test("reads never create rooms and defaults stand in until the first change", async () => {
  const t = convexTest(schema, modules);
  expect(await t.query(api.demoTriage.room, { room: roomA })).toBeNull();
  expect(await t.query(api.demoTriage.room, { room: "not-a-room" })).toBeNull();
  await t.mutation(api.demoTriage.reset, { room: roomA, actor: "avery" });
  expect(await t.run((ctx) => ctx.db.query("demoRooms").collect())).toEqual([]);
  expect(initialRoom()).toMatchObject({
    coupon: { status: "investigating", owner: "avery", version: 0 },
    period: { status: "open", owner: "blake", version: 0 },
    clock: { status: "open", version: 0 },
  });
  expect(initialRoom().clock.owner).toBeUndefined();
});

test("two tabs in one room see each other's handoffs; stale versions conflict", async () => {
  const t = convexTest(schema, modules);
  // Tab 1 (Avery) hands the clock to Blake; tab 2 (Blake) still holds version 0.
  const v1 = await t.mutation(
    api.demoTriage.act,
    owner(roomA, "clock", 0, "blake"),
  );
  expect(v1).toBe(1);
  await expect(
    t.mutation(
      api.demoTriage.act,
      status(roomA, "clock", 0, "investigating", "blake"),
    ),
  ).rejects.toThrow(/changed/);
  // After the live update arrives, Blake accepts and starts investigating.
  const seen = (await t.query(api.demoTriage.room, { room: roomA }))!;
  expect(seen.clock).toMatchObject({
    owner: "blake",
    version: 1,
    status: "open",
  });
  const v2 = await t.mutation(
    api.demoTriage.act,
    status(roomA, "clock", seen.clock.version, "investigating", "blake"),
  );
  const v3 = await t.mutation(
    api.demoTriage.act,
    status(roomA, "clock", v2, "resolved", "blake"),
  );
  await t.mutation(
    api.demoTriage.act,
    status(roomA, "clock", v3, "open", "casey"),
  );
  const room = (await t.query(api.demoTriage.room, { room: roomA }))!;
  expect(room.clock.history.map((h) => [h.by, h.kind, h.from, h.to])).toEqual([
    ["avery", "owner", "none", "blake"],
    ["blake", "status", "open", "investigating"],
    ["blake", "status", "investigating", "resolved"],
    ["casey", "status", "resolved", "open"],
  ]);
  // Other cases persist separately and keep their defaults.
  expect(room.coupon).toMatchObject({
    status: "investigating",
    owner: "avery",
    version: 0,
  });
  // A no-op keeps the version.
  expect(
    await t.mutation(api.demoTriage.act, owner(roomA, "coupon", 0, "avery")),
  ).toBe(0);
  expect(describeChange(room.clock.history[0])).toBe(
    "Avery (Demo) changed owner Unassigned → Blake (Demo)",
  );
});

test("rooms are isolated from each other and from team data", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(api.demoTriage.act, owner(roomA, "period", 0, "none"));
  expect(await t.query(api.demoTriage.room, { room: roomB })).toBeNull();
  await t.mutation(api.demoTriage.act, status(roomB, "period", 0, "mitigated"));
  const [a, b] = [
    (await t.query(api.demoTriage.room, { room: roomA }))!,
    (await t.query(api.demoTriage.room, { room: roomB }))!,
  ];
  expect([a.period.owner, a.period.status]).toEqual([undefined, "open"]);
  expect([b.period.owner, b.period.status]).toEqual(["blake", "mitigated"]);
  // No team rows, members or access come from demo triage.
  const tables = await t.run(async (ctx) => ({
    cases: await ctx.db.query("cases").collect(),
    members: await ctx.db.query("members").collect(),
  }));
  expect(tables).toEqual({ cases: [], members: [] });
  expect(await t.query(api.incidents.queue, {})).toBeNull();
});

test("reset restores defaults for all cases, bumps versions and leaves receipts alone", async () => {
  const t = convexTest(schema, modules);
  await t.run((ctx) =>
    ctx.db.insert("sandboxRuns", { starts: [1], retryAt: 0 }),
  );
  let v = await t.mutation(
    api.demoTriage.act,
    status(roomA, "coupon", 0, "resolved"),
  );
  v = await t.mutation(api.demoTriage.act, owner(roomA, "coupon", v, "casey"));
  await t.mutation(api.demoTriage.reset, { room: roomA, actor: "casey" });
  const room = (await t.query(api.demoTriage.room, { room: roomA }))!;
  expect(room.coupon).toMatchObject({
    status: "investigating",
    owner: "avery",
    version: 3,
  });
  expect(room.period.version).toBe(1);
  expect(room.coupon.history).toEqual([
    { at: expect.any(Number), by: "casey", kind: "reset" },
  ]);
  // A tab that missed the reset cannot overwrite it.
  await expect(
    t.mutation(api.demoTriage.act, status(roomA, "coupon", v, "mitigated")),
  ).rejects.toThrow(/changed/);
  await expect(
    t.mutation(api.demoTriage.act, status(roomA, "period", 0, "mitigated")),
  ).rejects.toThrow(/changed/);
  expect(
    await t.run((ctx) => ctx.db.query("sandboxRuns").collect()),
  ).toMatchObject([{ starts: [1], retryAt: 0 }]);
});

test("malformed rooms, cases, actors, actions and versions are rejected", async () => {
  const t = convexTest(schema, modules);
  const bad = [
    { ...owner(roomA, "clock", 0, "blake"), room: "1234" },
    { ...owner(roomA, "clock", 0, "blake"), room: roomA.replace("-4", "-1") },
    { ...owner(roomA, "clock", 0, "blake"), caseId: "team" },
    { ...owner(roomA, "clock", 0, "blake"), actor: "Ada Lovelace" },
    {
      ...owner(roomA, "clock", 0, "blake"),
      change: { kind: "owner", owner: "mallory" },
    },
    {
      ...owner(roomA, "clock", 0, "blake"),
      change: { kind: "note", text: "hi" },
    },
    {
      ...status(roomA, "clock", 0, "resolved"),
      change: { kind: "status", status: "closed" },
    },
    { ...owner(roomA, "clock", -1, "blake") },
    { ...owner(roomA, "clock", 0.5, "blake") },
    { ...owner(roomA, "clock", 0, "blake"), note: "free text" },
  ];
  for (const args of bad)
    await expect(
      t.mutation(api.demoTriage.act, args as never),
    ).rejects.toThrow();
  await expect(
    t.mutation(api.demoTriage.reset, { room: "nope", actor: "avery" }),
  ).rejects.toThrow(/Invalid/);
  expect(await t.run((ctx) => ctx.db.query("demoRooms").collect())).toEqual([]);
});

test("writes are rate limited, history is bounded, idle rooms expire and are pruned", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-20T00:00:00Z"));
  const t = convexTest(schema, modules);
  let v = 0;
  for (let i = 0; i < 30; i++)
    v = await t.mutation(
      api.demoTriage.act,
      status(roomA, "clock", v, i % 2 ? "open" : "investigating"),
    );
  await expect(
    t.mutation(api.demoTriage.act, status(roomA, "clock", v, "mitigated")),
  ).rejects.toThrow(/Too many/);
  vi.advanceTimersByTime(61_000);
  v = await t.mutation(
    api.demoTriage.act,
    status(roomA, "clock", v, "mitigated"),
  );
  const room = (await t.query(api.demoTriage.room, { room: roomA }))!;
  expect(room.clock.history).toHaveLength(20);
  expect(room.clock.history.at(-1)).toMatchObject({ to: "mitigated" });
  // After three idle days the room reads as fresh defaults (never the old
  // triage) and is pruned when someone else creates a room.
  vi.advanceTimersByTime(3 * 86_400_000 + 1);
  const expired = (await t.query(api.demoTriage.room, { room: roomA }))!;
  expect(expired.clock).toMatchObject({
    status: "open",
    version: v + 1,
    history: [],
  });
  expect(expired.clock.owner).toBeUndefined();
  await t.mutation(api.demoTriage.act, owner(roomB, "clock", 0, "casey"));
  const rows = await t.run((ctx) => ctx.db.query("demoRooms").collect());
  expect(rows.map((r) => r.room)).toEqual([roomB]);
  // Once pruned, the room reads as plain defaults that a write accepts.
  const pruned = await t.query(api.demoTriage.room, { room: roomA });
  expect(pruned).toBeNull();
  expect(
    await t.mutation(api.demoTriage.act, owner(roomA, "clock", 0, "avery")),
  ).toBe(1);
});

test("an expired room revives with higher versions so old tabs stay stale", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-20T00:00:00Z"));
  const t = convexTest(schema, modules);
  const before = await t.mutation(
    api.demoTriage.act,
    status(roomA, "clock", 0, "resolved"),
  );
  vi.advanceTimersByTime(3 * 86_400_000 + 1);
  // A returning browser reads the revived defaults and can edit at once,
  // using exactly the versions the query returned.
  const seen = (await t.query(api.demoTriage.room, { room: roomA }))!;
  expect(seen.clock).toMatchObject({ status: "open", version: 2 });
  expect(seen.coupon).toMatchObject({
    status: "investigating",
    owner: "avery",
    version: 1,
  });
  // An edit made before expiry is rejected.
  await expect(
    t.mutation(api.demoTriage.act, status(roomA, "clock", before, "open")),
  ).rejects.toThrow(/changed/);
  expect(
    await t.mutation(
      api.demoTriage.act,
      status(roomA, "clock", seen.clock.version, "mitigated"),
    ),
  ).toBe(3);
  expect(
    await t.mutation(
      api.demoTriage.act,
      owner(roomA, "coupon", seen.coupon.version, "casey"),
    ),
  ).toBe(2);
  const after = (await t.query(api.demoTriage.room, { room: roomA }))!;
  expect([
    after.clock.status,
    after.coupon.owner,
    after.period.version,
  ]).toEqual(["mitigated", "casey", 1]);
});

test("storage is capped: new rooms are refused when full, existing rooms still work", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(api.demoTriage.act, owner(roomA, "clock", 0, "casey"));
  const now = Date.now();
  await t.run(async (ctx) => {
    for (let i = 0; i < 499; i++)
      await ctx.db.insert("demoRooms", {
        room: newRoom(),
        cases: initialRoom(),
        writes: [],
        updatedAt: now,
      });
  });
  await expect(
    t.mutation(api.demoTriage.act, owner(roomB, "clock", 0, "casey")),
  ).rejects.toThrow(/busy/);
  expect(
    await t.mutation(api.demoTriage.act, owner(roomA, "clock", 1, "avery")),
  ).toBe(2);
});

test("hash, invite and export helpers keep the room out of shares and reports", () => {
  expect(caseHash("clock", roomA)).toBe("#case=clock&room=" + roomA);
  expect(caseHash("period")).toBe("#case=period");
  expect(caseHash("coupon", "bad")).toBe("#case=coupon");
  expect(readRoom("#case=clock&room=" + roomA)).toBe(roomA);
  expect(readRoom("#room=" + roomA.toUpperCase())).toBeNull();
  expect(readRoom("#case=clock")).toBeNull();
  expect(readCase("#case=clock&room=" + roomA)).toBe("clock");
  for (const c of Object.values(demoCases))
    expect(c.share).not.toContain("room");
  expect(validRoom(newRoom())).toBe(true);
  const uuid = crypto.randomUUID;
  try {
    Object.defineProperty(crypto, "randomUUID", {
      value: undefined,
      configurable: true,
    });
    expect(validRoom(newRoom())).toBe(true);
  } finally {
    Object.defineProperty(crypto, "randomUUID", {
      value: uuid,
      configurable: true,
    });
  }
  const t = {
    ...initialRoom().clock,
    status: "mitigated" as const,
    owner: "casey" as const,
    history: [
      {
        at: Date.UTC(2026, 11, 20, 9, 5),
        by: "blake" as const,
        kind: "owner" as const,
        from: "none",
        to: "casey",
      },
      {
        at: Date.UTC(2026, 11, 20, 9, 9),
        by: "casey" as const,
        kind: "status" as const,
        from: "open",
        to: "mitigated",
      },
    ],
  };
  const md = triageMarkdown(t);
  expect(md).toContain("Status Mitigated · Owner Casey (Demo)");
  expect(md).toContain("Casey (Demo) set status Open → Mitigated");
  expect(md).toContain("Blake (Demo) changed owner Unassigned → Casey (Demo)");
  expect(md).toContain("separate from Daytona verification");
  const report = caseReport(demoCases.clock, "", [], md);
  expect(report).toContain("## Demo triage");
  expect(report).not.toMatch(/room|[0-9a-f]{8}-[0-9a-f]{4}-4/);
  expect(personas.map((p) => personaName(p.id))).toEqual([
    "Avery (Demo)",
    "Blake (Demo)",
    "Casey (Demo)",
  ]);
});

test("demo queue filters use the acting persona for Mine and count every state", () => {
  const room = initialRoom();
  const items: QueueItem[] = (["coupon", "period", "clock"] as const).map(
    (id) => ({
      id,
      title: demoCases[id].title + " " + demoCases[id].issue,
      environment: demoCases[id].environment,
      error: demoCases[id].error,
      time: demoCases[id].time,
      status: room[id].status,
      owner: room[id].owner
        ? { id: room[id].owner!, name: personaName(room[id].owner) }
        : null,
      updatedAt: 0,
      version: 0,
      linked: false,
    }),
  );
  const ids = (f: Parameters<typeof filterQueue>[1], me: string) =>
    filterQueue(items, f, me)
      .map((i) => i.id)
      .sort();
  expect(ids({ search: "", status: "all", owner: "mine" }, "blake")).toEqual([
    "period",
  ]);
  expect(
    ids({ search: "", status: "all", owner: "unassigned" }, "avery"),
  ).toEqual(["clock"]);
  expect(
    ids({ search: "BB-CLOCK", status: "all", owner: "all" }, "avery"),
  ).toEqual(["clock"]);
  expect(
    ids({ search: "", status: "investigating", owner: "all" }, "avery"),
  ).toEqual(["coupon"]);
  expect(queueCounts(items, "avery")).toMatchObject({
    all: 3,
    active: 3,
    mine: 1,
    unassigned: 1,
    open: 2,
    investigating: 1,
  });
});
