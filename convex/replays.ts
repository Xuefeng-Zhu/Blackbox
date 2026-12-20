import { v } from "convex/values";
import { internalMutation, internalQuery, query } from "./_generated/server";
import { publicTarget, targetKey } from "../lib/replayTarget";
import { receipt } from "./schema";

const minute = 60_000;
const day = 1440 * minute;
const scope = {
  key: v.optional(v.string()),
  org: v.optional(v.string()),
  period: v.optional(v.boolean()),
};

// A single launch budget, with separate receipts for each public example and
// the active team. No public caller chooses an organization or cache key.
export const reserve = internalMutation({
  args: scope,
  handler: async (ctx, { key, org, period }) => {
    const row = await ctx.db.query("sandboxRuns").unique();
    const now = Date.now();
    const last = org
      ? row?.teamOrg === org
        ? row.team
        : undefined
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
  handler: async (ctx, { startedAt, org, period, result }) => {
    const row = await ctx.db.query("sandboxRuns").unique();
    if (!row || row.starts.at(-1) !== startedAt) return;
    if (!result) return ctx.db.patch(row._id, { retryAt: Date.now() + 15000 });
    await ctx.db.patch(row._id, {
      retryAt: 0,
      ...(org
        ? { team: result, teamOrg: org }
        : period
          ? { period: result }
          : { last: result }),
    });
  },
});
export const latest = query({
  args: { period: v.optional(v.boolean()) },
  handler: async (ctx, { period }) => {
    const row = await ctx.db.query("sandboxRuns").unique();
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
    const row = await ctx.db.query("sandboxRuns").unique();
    return row?.teamOrg === org && row.team?.detail?.key === key
      ? row.team
      : null;
  },
});
