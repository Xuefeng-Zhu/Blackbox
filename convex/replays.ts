import { v } from "convex/values";
import { internalMutation, internalQuery, query } from "./_generated/server";
import { clockKey, publicTarget, targetKey } from "../lib/replayTarget";
import { receipt } from "./schema";
import { teamReceipt } from "./teamCases";

const minute = 60_000;
const day = 1440 * minute;
const scope = {
  key: v.optional(v.string()),
  org: v.optional(v.string()),
  period: v.optional(v.boolean()),
  clock: v.optional(v.boolean()),
};

// A single launch budget, with separate receipts for each public example and
// each team incident (per org and target key). No public caller chooses an
// organization or cache key.
export const reserve = internalMutation({
  args: scope,
  handler: async (ctx, { key, org, period, clock }) => {
    const row = await ctx.db.query("sandboxRuns").unique();
    const now = Date.now();
    const last = org
      ? key
        ? await teamReceipt(ctx, org, key)
        : undefined
      : clock
        ? row?.clock
        : period
          ? row?.period
          : row?.last;
    if (key && last?.detail?.key === key && now - last.finishedAt < 10 * minute)
      return { status: "cached", last } as const;
    const starts = (row?.starts ?? []).filter((t) => now - t < 30 * day);
    if (row && now < row.retryAt) return { status: "busy" } as const;
    if (
      starts.length >= 300 ||
      starts.filter((t) => now - t < day).length >= 24
    )
      return { status: "limit" } as const;
    const state = { starts: [...starts, now], retryAt: now + 3 * minute };
    if (row) await ctx.db.patch(row._id, state);
    else await ctx.db.insert("sandboxRuns", state);
    return { status: "run", startedAt: now } as const;
  },
});
export const finish = internalMutation({
  args: { ...scope, startedAt: v.number(), result: v.optional(receipt) },
  handler: async (ctx, { startedAt, org, period, clock, result }) => {
    const row = await ctx.db.query("sandboxRuns").unique();
    if (!row || row.starts.at(-1) !== startedAt) return;
    if (!result) return ctx.db.patch(row._id, { retryAt: Date.now() + 15000 });
    if (org) {
      const key = result.detail?.key;
      if (!key) return;
      const prior = await ctx.db
        .query("teamRuns")
        .withIndex("by_org_key", (q) => q.eq("org", org).eq("key", key))
        .first();
      if (prior) await ctx.db.patch(prior._id, { result });
      else await ctx.db.insert("teamRuns", { org, key, result });
      return ctx.db.patch(row._id, { retryAt: 0 });
    }
    await ctx.db.patch(row._id, {
      retryAt: 0,
      ...(clock
        ? { clock: result }
        : period
          ? { period: result }
          : { last: result }),
    });
  },
});
export const latest = query({
  args: { period: v.optional(v.boolean()), clock: v.optional(v.boolean()) },
  handler: async (ctx, { period, clock }) => {
    const row = await ctx.db.query("sandboxRuns").unique();
    if (clock) return row?.clock?.detail?.key === clockKey ? row.clock : null;
    const last = period ? row?.period : row?.last;
    return last?.detail?.key ===
      targetKey(publicTarget(period ? "period" : "coupon"))
      ? last
      : null;
  },
});

export const teamResult = internalQuery({
  args: { org: v.string(), key: v.string() },
  handler: async (ctx, { org, key }) => {
    return teamReceipt(ctx, org, key);
  },
});
