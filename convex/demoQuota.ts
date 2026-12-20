import { v, type Infer } from "convex/values";
import { internalMutation } from "./_generated/server";
import { quotaService } from "./schema";
const minute = 60_000;
const day = 24 * 60 * minute;
type Service = Infer<typeof quotaService>;
// Limits per ledger: 30-day total, daily total, global per minute and per
// visitor per minute. Q&A keeps its original values.
export const limits: Record<Service | "qa", [number, number, number, number]> =
  {
    qa: [1000, 120, 12, 5],
    voice: [360, 60, 6, 3],
    live: [360, 60, 6, 3],
    "live-team": [360, 60, 6, 3],
    tts: [2400, 400, 40, 15],
    "tts-team": [2400, 400, 40, 15],
  };
// One bounded ledger per service. A tab ID is only a fairness hint.
// The global limits apply even if a client supplies a different ID each time.
export const reserve = internalMutation({
  args: { visitor: v.string(), service: v.optional(quotaService) },
  handler: async (ctx, { visitor, service }) => {
    const now = Date.now();
    const [month, daily, global, each] = limits[service ?? "qa"];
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
      timestamps.length >= month ||
      timestamps.filter((t) => now - t < day).length >= daily
    )
      return "budget" as const;
    if (
      recent.length >= global ||
      recent.filter((r) => r.visitor === visitor).length >= each
    )
      return "busy" as const;
    timestamps.push(now);
    recent.push({ visitor, time: now });
    if (row) await ctx.db.patch(row._id, { timestamps, recent });
    else await ctx.db.insert("demoQuota", { service, timestamps, recent });
    return "ok" as const;
  },
});
