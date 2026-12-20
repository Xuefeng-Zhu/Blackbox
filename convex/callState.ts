import { ConvexError, v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import {
  briefing,
  callSeconds,
  end,
  listen,
  turnLimit,
  waiting,
} from "../lib/callFlow";

const lifetime = 10 * 60_000;
export const reserve = internalMutation({
  args: { org: v.string(), issue: v.string(), eventUtc: v.string() },
  handler: async (ctx, { org, issue, eventUtc }) => {
    const row = await ctx.db
      .query("cases")
      .withIndex("by_org", (q) => q.eq("org", org))
      .unique();
    if (!row || row.data.id !== issue || row.data.time !== eventUtc)
      throw new ConvexError("Reload the current team incident.");
    const last = await ctx.db.query("onCall").order("desc").first();
    if (last && Date.now() - last._creationTime < lifetime)
      throw new ConvexError("Allow ten minutes between calls.");
    const id = await ctx.db.insert("onCall", {
      org,
      snapshot: row.data,
      turn: 0,
    });
    await ctx.scheduler.runAfter(lifetime, internal.callState.expire, { id });
    return id;
  },
});
export const expire = internalMutation({
  args: { id: v.id("onCall") },
  handler: async (ctx, { id }) => {
    await ctx.db.delete(id);
  },
});
export const bind = internalMutation({
  args: { id: v.id("onCall"), sid: v.string() },
  handler: async (ctx, { id, sid }) => {
    await ctx.db.patch(id, { sid });
  },
});
export const transition = internalMutation({
  args: {
    sid: v.string(),
    kind: v.string(),
    turn: v.number(),
    consent: v.boolean(),
    recording: v.optional(v.string()),
  },
  handler: async (
    ctx,
    { sid, kind, turn, consent, recording },
  ): Promise<string> => {
    const call = await ctx.db
      .query("onCall")
      .withIndex("by_sid", (q) => q.eq("sid", sid))
      .unique();
    if (!call || call.turn !== turn || turn > turnLimit) return end;
    const base = process.env.CONVEX_SITE_URL + "/oncall/";
    const expired = Date.now() - call._creationTime > (callSeconds + 30) * 1000;
    if (kind === "consent" && turn === 0) {
      await ctx.db.patch(call._id, { turn: consent ? 1 : -1 });
      return consent && !expired
        ? listen(base, 1, briefing(call.snapshot))
        : end;
    }
    if (turn < 1) return end;
    if (kind === "media") {
      if (call.processing || call.answer) return end;
      if (!recording) {
        await ctx.db.patch(call._id, { answer: "No recording received." });
        return end;
      }
      await ctx.db.patch(call._id, { processing: true });
      await ctx.scheduler.runAfter(0, internal.phone.investigate, {
        id: call._id,
        turn,
        recording,
      });
      return end;
    }
    if (kind !== "wait" || expired) return end;
    if (!call.answer) return waiting(base, turn);
    await ctx.db.patch(call._id, {
      turn: turn + 1,
      answer: undefined,
      processing: false,
    });
    return listen(base, turn + 1, call.answer);
  },
});
export const finish = internalMutation({
  args: {
    id: v.id("onCall"),
    turn: v.number(),
    answer: v.string(),
    previous: v.optional(v.string()),
  },
  handler: async (ctx, { id, turn, answer, previous }) => {
    const row = await ctx.db.get(id);
    if (row?.turn === turn && row.processing)
      await ctx.db.patch(id, { answer, previous });
  },
});
export const current = internalQuery({
  args: { id: v.id("onCall") },
  handler: async (ctx, { id }) => ctx.db.get(id),
});
