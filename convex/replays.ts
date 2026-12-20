import { v } from "convex/values";
import { internalMutation, query } from "./_generated/server";
import { checkpoint } from "../lib/publicRun";
import { receipt } from "./schema";

const minute = 60_000;
const day = 1440 * minute;

// The public replay has one fixed input set. Serialize runs across all visitors.
export const reserve = internalMutation({
  args: {},
  handler: async (ctx) => {
    const row = await ctx.db.query("sandboxRuns").unique();
    const now = Date.now();
    const last = row?.last;
    if (
      last?.commit === checkpoint.commit &&
      now - last.finishedAt < 10 * minute
    )
      return { status: "cached", last } as const;
    const starts = (row?.starts ?? []).filter((t) => now - t < 30 * day);
    if (row && now < row.retryAt) return { status: "busy" } as const;
    if (
      starts.length >= 300 ||
      starts.filter((t) => now - t < day).length >= 24
    )
      return { status: "limit" } as const;
    const state = { starts: [...starts, now], retryAt: now + 2 * minute };
    if (row) await ctx.db.patch(row._id, state);
    else await ctx.db.insert("sandboxRuns", state);
    return { status: "run", startedAt: now } as const;
  },
});

export const finish = internalMutation({
  args: { startedAt: v.number(), result: v.optional(receipt) },
  handler: async (ctx, { startedAt, result }) => {
    const row = await ctx.db.query("sandboxRuns").unique();
    if (!row || row.starts.at(-1) !== startedAt) return;
    if (result) await ctx.db.patch(row._id, { last: result, retryAt: 0 });
    else await ctx.db.patch(row._id, { retryAt: Date.now() + 15_000 });
  },
});

export const latest = query({
  args: {},
  handler: async (ctx) => {
    const last = (await ctx.db.query("sandboxRuns").unique())?.last;
    return last?.commit === checkpoint.commit ? last : null;
  },
});
