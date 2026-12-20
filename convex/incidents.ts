import { query, mutation, internalMutation, action } from "./_generated/server";
import { internal } from "./_generated/api";
import { ConvexError, v } from "convex/values";
import { targetFor, targetKey } from "../lib/replayTarget";
import { requireTeam } from "./permissions";
import { evidence, incident } from "./schema";
import { phoneConfig } from "../lib/callFlow";
import {
  matches,
  normalize,
  reproduce,
  validCheckpoint,
} from "../lib/incident";
export const trial = query({
  args: { room: v.string() },
  handler: async (ctx, { room }) => {
    const row = await ctx.db
      .query("trials")
      .withIndex("by_room", (q) => q.eq("room", room))
      .unique();
    return row?.verified ? reproduce() : null;
  },
});
export const verify = mutation({
  args: { room: v.string(), reset: v.boolean() },
  handler: async (ctx, { room, reset }) => {
    if (!/^[a-f0-9-]{36}$/.test(room))
      throw new ConvexError("Invalid demo room.");
    const row = await ctx.db
      .query("trials")
      .withIndex("by_room", (q) => q.eq("room", room))
      .unique();
    if (reset) {
      if (row) await ctx.db.delete(row._id);
      return;
    }
    if (!row) await ctx.db.insert("trials", { room, verified: true });
  },
});
export const settings = query({
  args: {},
  handler: async () => ({
    sentry: !!(
      process.env.SENTRY_AUTH_TOKEN &&
      process.env.SENTRY_ORG &&
      process.env.SENTRY_PROJECT
    ),
    assembly: !!process.env.ASSEMBLYAI_API_KEY,
    openai: !!process.env.OPENAI_API_KEY,
    workos: !!(process.env.WORKOS_CLIENT_ID && process.env.WORKOS_ORG_ID),
  }),
});
export const team = query({
  args: {},
  handler: async (ctx) => {
    const user = await ctx.auth.getUserIdentity();
    if (
      !user ||
      !process.env.WORKOS_ORG_ID ||
      user.org_id !== process.env.WORKOS_ORG_ID
    )
      return null;
    const org = await requireTeam(ctx);
    const data =
      (
        await ctx.db
          .query("cases")
          .withIndex("by_org", (q) => q.eq("org", org))
          .unique()
      )?.data ?? null;
    const target = data
      ? targetFor(data, process.env.REPLAY_GITHUB_REPO ?? "")
      : null;
    const runs =
      target && typeof target !== "string"
        ? await ctx.db.query("sandboxRuns").unique()
        : null;
    return {
      admin: user.role === "admin",
      calling: user.role === "admin" && !!phoneConfig(),
      data,
      problem: typeof target === "string" ? target : null,
      target:
        target && typeof target !== "string"
          ? {
              path: target.frame,
              line: target.line,
              repo: target.repo,
              key: targetKey(target),
            }
          : null,
      verification:
        target &&
        typeof target !== "string" &&
        runs?.teamOrg === org &&
        runs.team?.detail?.key === targetKey(target)
          ? runs.team
          : null,
    };
  },
});
export const save = internalMutation({
  args: { org: v.string(), data: incident },
  handler: async (ctx, { org, data }) => {
    const row = await ctx.db
      .query("cases")
      .withIndex("by_org", (q) => q.eq("org", org))
      .unique();
    if (row) {
      if (row.data.evidence && matches(data.release, row.data.evidence.commit))
        data.evidence = row.data.evidence;
      await ctx.db.patch(row._id, { data });
    } else await ctx.db.insert("cases", { org, data });
  },
});
export const attach = mutation({
  args: { metadata: evidence },
  handler: async (ctx, { metadata }) => {
    const org = await requireTeam(ctx, true);
    const row = await ctx.db
      .query("cases")
      .withIndex("by_org", (q) => q.eq("org", org))
      .unique();
    if (!row || !matches(row.data.release, metadata.commit))
      throw new ConvexError(
        "Checkpoint commit must match the full SHA in the current Sentry release.",
      );
    if (
      JSON.stringify(metadata).length > 12000 ||
      !validCheckpoint(metadata.checkpoint) ||
      (metadata.created && !Number.isFinite(Date.parse(metadata.created)))
    )
      throw new ConvexError("Invalid Entire metadata.");
    await ctx.db.patch(row._id, { data: { ...row.data, evidence: metadata } });
  },
});
export const sync = action({
  args: { issueId: v.string() },
  handler: async (ctx, { issueId }): Promise<void> => {
    const org = await requireTeam(ctx, true);
    const {
      SENTRY_AUTH_TOKEN: token,
      SENTRY_ORG: slug,
      SENTRY_PROJECT: project,
    } = process.env;
    if (!token || !slug || !project || !/^\d{1,24}$/.test(issueId))
      throw new ConvexError(
        "Check the numeric issue ID and Sentry configuration.",
      );
    const read = async (path: string) => {
      const response = await fetch(
        "https://sentry.io/api/0/organizations/" +
          encodeURIComponent(slug) +
          "/issues/" +
          issueId +
          "/" +
          path,
        {
          headers: { Authorization: "Bearer " + token },
          signal: AbortSignal.timeout(12000),
        },
      );
      if (!response.ok)
        throw new ConvexError(
          "Sentry returned " +
            response.status +
            ". Check the issue and token scopes.",
        );
      return response.json();
    };
    const issue = await read("?statsPeriod=24h");
    if (issue.project?.slug !== project)
      throw new ConvexError("Issue outside the configured project.");
    const event = await read("events/latest/");
    await ctx.runMutation(internal.incidents.save, {
      org,
      data: normalize(issue, event, project),
    });
  },
});
