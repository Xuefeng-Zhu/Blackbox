import { v } from "convex/values";
import { internalMutation } from "./_generated/server";

const minute = 60_000;
const day = 24 * 60 * minute;

// One bounded ledger per deployment. A tab ID is only a fairness hint.
// The global limits apply even if a client supplies a different ID each time.
export const reserve = internalMutation({
  args: { visitor: v.string() },
  handler: async (ctx, { visitor }) => {
    const now = Date.now();
    const row = await ctx.db.query("demoQuota").unique();
    const timestamps = (row?.timestamps ?? []).filter(
      (t) => now - t < 30 * day,
    );
    const recent = (row?.recent ?? []).filter((r) => now - r.time < minute);
    if (
      timestamps.length >= 1000 ||
      timestamps.filter((t) => now - t < day).length >= 120
    )
      return "budget" as const;
    if (
      recent.length >= 12 ||
      recent.filter((r) => r.visitor === visitor).length >= 5
    )
      return "busy" as const;
    timestamps.push(now);
    recent.push({ visitor, time: now });
    if (row) await ctx.db.patch(row._id, { timestamps, recent });
    else await ctx.db.insert("demoQuota", { timestamps, recent });
    return "ok" as const;
  },
});
