import { v } from "convex/values";
import { internalMutation } from "./_generated/server";

const minute = 60_000;
const day = 24 * 60 * minute;

// One bounded ledger per service. A tab ID is only a fairness hint.
// The global limits apply even if a client supplies a different ID each time.
export const reserve = internalMutation({
  args: { visitor: v.string(), service: v.optional(v.literal("voice")) },
  handler: async (ctx, { visitor, service }) => {
    const now = Date.now();
    // Existing Q&A ledgers have no service field.
    const row = await ctx.db
      .query("demoQuota")
      .filter((q) => q.eq(q.field("service"), service))
      .unique();
    const timestamps = (row?.timestamps ?? []).filter(
      (t) => now - t < 30 * day,
    );
    const recent = (row?.recent ?? []).filter((r) => now - r.time < minute);
    if (
      timestamps.length >= (service ? 360 : 1000) ||
      timestamps.filter((t) => now - t < day).length >= (service ? 60 : 120)
    )
      return "budget" as const;
    if (
      recent.length >= (service ? 6 : 12) ||
      recent.filter((r) => r.visitor === visitor).length >= (service ? 3 : 5)
    )
      return "busy" as const;
    timestamps.push(now);
    recent.push({ visitor, time: now });
    if (row) await ctx.db.patch(row._id, { timestamps, recent });
    else await ctx.db.insert("demoQuota", { service, timestamps, recent });
    return "ok" as const;
  },
});
