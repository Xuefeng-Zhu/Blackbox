import { ConvexError, v } from "convex/values";
import {
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { persona, status } from "./schema";
import {
  historyLimit,
  initialRoom,
  validRoom,
  type DemoChange,
  type DemoRoomState,
} from "../lib/demoTriage";

// Public demo triage. Rooms are unguessable v4 UUIDs from the URL fragment
// or browser storage. Reads never create rows; there is no room listing.
const ttl = 3 * 86_400_000;
const perMinute = 30;
const maxRooms = 500;
const caseId = v.union(
  v.literal("coupon"),
  v.literal("period"),
  v.literal("clock"),
);
const fresh = (row: Doc<"demoRooms"> | null, now: number) =>
  !!row && now - row.updatedAt < ttl;
const find = (ctx: Pick<QueryCtx, "db">, room: string) =>
  ctx.db
    .query("demoRooms")
    .withIndex("by_room", (q) => q.eq("room", room))
    .first();

// Defaults that an expired room restarts from. Versions rise above the old
// ones, so writes from old tabs are rejected. Reads and writes use the same
// values, so a returning browser can edit right away.
function revived(row: Doc<"demoRooms"> | null) {
  return initialRoom(
    row
      ? Object.fromEntries(
          Object.entries(row.cases).map(([k, c]) => [k, c.version + 1]),
        )
      : undefined,
  );
}
export const room = query({
  args: { room: v.string() },
  handler: async (ctx, { room }) => {
    if (!validRoom(room)) return null;
    const row = await find(ctx, room);
    if (!row) return null;
    // Expired rooms show fresh defaults, never their previous triage.
    return fresh(row, Date.now()) ? row.cases : revived(row);
  },
});

// Load or create a writable room, enforcing rate, capacity and expiry.
async function open(ctx: MutationCtx, room: string, now: number) {
  if (!validRoom(room)) throw new ConvexError("Invalid demo room.");
  const row = await find(ctx, room);
  if (row && fresh(row, now)) {
    const writes = row.writes.filter((t) => now - t < 60_000);
    if (writes.length >= perMinute)
      throw new ConvexError(
        "Too many demo changes. Wait a moment, then retry.",
      );
    return { row, cases: row.cases as DemoRoomState, writes };
  }
  // Prune a few inactive rooms before creating or reviving one.
  const stale = await ctx.db
    .query("demoRooms")
    .withIndex("by_updated", (q) => q.lt("updatedAt", now - ttl))
    .take(10);
  for (const s of stale) if (s._id !== row?._id) await ctx.db.delete(s._id);
  if (
    !row &&
    (await ctx.db.query("demoRooms").take(maxRooms)).length >= maxRooms
  )
    throw new ConvexError("Demo rooms are busy. Try again later.");
  // An expired room restarts from defaults with higher versions, so writes
  // from an old tab are still rejected.
  return { row, cases: revived(row), writes: [] as number[] };
}
async function save(
  ctx: MutationCtx,
  room: string,
  opened: Awaited<ReturnType<typeof open>>,
  now: number,
) {
  const doc = {
    room,
    cases: opened.cases,
    writes: [...opened.writes, now],
    updatedAt: now,
  };
  if (opened.row) await ctx.db.patch(opened.row._id, doc);
  else await ctx.db.insert("demoRooms", doc);
}
const stale = () =>
  new ConvexError(
    "This case changed. Review the latest owner and status, then retry.",
  );
function version(n: number) {
  if (!Number.isInteger(n) || n < 0) throw new ConvexError("Invalid version.");
  return n;
}

export const act = mutation({
  args: {
    room: v.string(),
    caseId,
    version: v.number(),
    actor: persona,
    change: v.union(
      v.object({ kind: v.literal("status"), status }),
      v.object({
        kind: v.literal("owner"),
        owner: v.union(persona, v.literal("none")),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const opened = await open(ctx, args.room, now);
    const current = opened.cases[args.caseId];
    if (version(args.version) !== current.version) throw stale();
    const owner =
      args.change.kind === "owner"
        ? args.change.owner === "none"
          ? undefined
          : args.change.owner
        : current.owner;
    const next =
      args.change.kind === "status" ? args.change.status : current.status;
    if (owner === current.owner && next === current.status)
      return current.version;
    const entry: DemoChange =
      args.change.kind === "status"
        ? {
            at: now,
            by: args.actor,
            kind: "status",
            from: current.status,
            to: next,
          }
        : {
            at: now,
            by: args.actor,
            kind: "owner",
            from: current.owner ?? "none",
            to: owner ?? "none",
          };
    opened.cases = {
      ...opened.cases,
      [args.caseId]: {
        status: next,
        ...(owner ? { owner } : {}),
        version: current.version + 1,
        updatedAt: now,
        history: [...current.history, entry].slice(-historyLimit),
      },
    };
    await save(ctx, args.room, opened, now);
    return current.version + 1;
  },
});

// Reset all three cases to their starting triage. Verification receipts and
// chat are untouched. Versions increase, so stale writes are rejected.
export const reset = mutation({
  args: { room: v.string(), actor: persona },
  handler: async (ctx, { room, actor }) => {
    const now = Date.now();
    if (!validRoom(room)) throw new ConvexError("Invalid demo room.");
    const existing = await find(ctx, room);
    if (!fresh(existing, now)) return;
    const opened = await open(ctx, room, now);
    const cases = initialRoom(
      Object.fromEntries(
        Object.entries(opened.cases).map(([k, c]) => [k, c.version + 1]),
      ),
    );
    for (const id of Object.keys(cases) as (keyof DemoRoomState)[])
      cases[id] = {
        ...cases[id],
        updatedAt: now,
        history: [{ at: now, by: actor, kind: "reset" }],
      };
    opened.cases = cases;
    await save(ctx, room, opened, now);
  },
});
