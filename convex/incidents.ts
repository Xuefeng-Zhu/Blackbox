import {
  query,
  mutation,
  internalMutation,
  action,
  type MutationCtx,
} from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { ConvexError, v, type Infer } from "convex/values";
import { targetFor, targetKey } from "../lib/replayTarget";
import { requireTeam } from "./permissions";
import { change, evidence, incident, status } from "./schema";
import {
  caseFor,
  casesFor,
  latestCase,
  memberFor,
  memberName,
  registerMember,
  stale,
  teamReceipt,
  triageOf,
} from "./teamCases";
import { sortQueue, type QueueItem } from "../lib/triage";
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
// Selected team incident. Older clients send no issue and get the most
// recently updated case, matching the previous single-case behaviour.
export const team = query({
  args: { issue: v.optional(v.string()) },
  handler: async (ctx, { issue }) => {
    const user = await ctx.auth.getUserIdentity();
    if (
      !user ||
      !process.env.WORKOS_ORG_ID ||
      user.org_id !== process.env.WORKOS_ORG_ID
    )
      return null;
    const org = await requireTeam(ctx);
    const row =
      issue === undefined
        ? await latestCase(ctx, org)
        : await caseFor(ctx, org, issue);
    const data = row?.data ?? null;
    const target = data
      ? targetFor(data, process.env.REPLAY_GITHUB_REPO ?? "")
      : null;
    const key = target && typeof target !== "string" ? targetKey(target) : null;
    const me = await memberFor(ctx, org, user.subject);
    const triage = row ? triageOf(row) : null;
    return {
      admin: user.role === "admin",
      calling: user.role === "admin" && !!phoneConfig(),
      data,
      me: me?._id ?? null,
      triage: row
        ? {
            ...triage!,
            owner: await memberName(ctx, org, triage!.owner),
            history: await Promise.all(
              (row.history ?? []).slice(-12).map(async (h) => ({
                at: h.at,
                kind: h.kind,
                by:
                  (await memberName(ctx, org, h.by))?.name ?? "Former teammate",
                from:
                  h.kind === "owner"
                    ? ((await memberName(ctx, org, h.from))?.name ?? null)
                    : (h.from ?? null),
                to:
                  h.kind === "owner"
                    ? ((await memberName(ctx, org, h.to))?.name ?? null)
                    : (h.to ?? null),
              })),
            ),
          }
        : null,
      problem: typeof target === "string" ? target : null,
      target:
        target && typeof target !== "string"
          ? {
              path: target.frame,
              line: target.line,
              repo: target.repo,
              key: key!,
            }
          : null,
      verification: key ? await teamReceipt(ctx, org, key) : null,
    };
  },
});
// Org-scoped live queue. Display fields only.
export const queue = query({
  args: {},
  handler: async (ctx): Promise<{ items: QueueItem[] } | null> => {
    const user = await ctx.auth.getUserIdentity();
    if (
      !user ||
      !process.env.WORKOS_ORG_ID ||
      user.org_id !== process.env.WORKOS_ORG_ID
    )
      return null;
    const org = await requireTeam(ctx);
    const rows = await casesFor(ctx, org);
    const items = await Promise.all(
      rows.map(async (row) => {
        const t = triageOf(row);
        return {
          id: row.data.id,
          title: row.data.title,
          environment: row.data.environment,
          error: row.data.error,
          time: row.data.time,
          status: t.status,
          owner: await memberName(ctx, org, t.owner),
          updatedAt: t.updatedAt,
          version: t.version,
          linked: !!row.data.evidence,
        };
      }),
    );
    return { items: sortQueue(items) };
  },
});
// Known teammates of this organization. Display names only.
export const members = query({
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
    const rows = await ctx.db
      .query("members")
      .withIndex("by_org", (q) => q.eq("org", org))
      .collect();
    return rows
      .map((m) => ({ id: m._id, name: m.name, me: m.subject === user.subject }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});
export const join = mutation({
  args: {},
  handler: async (ctx) => (await registerMember(ctx)).member,
});
async function triageRow(
  ctx: MutationCtx,
  org: string,
  issue: string,
  version: number,
) {
  const row = await caseFor(ctx, org, issue);
  if (!row)
    throw new ConvexError("Reload the team queue. The incident is missing.");
  if (triageOf(row).version !== version) throw stale();
  return row;
}
function record(
  row: Doc<"cases">,
  entry: Infer<typeof change>,
  patch: Partial<Doc<"cases">>,
) {
  return {
    ...patch,
    version: triageOf(row).version + 1,
    updatedAt: entry.at,
    history: [...(row.history ?? []), entry].slice(-50),
  };
}
// Members triage. Owners must be registered teammates of the same org.
export const assign = mutation({
  args: {
    issue: v.string(),
    version: v.number(),
    owner: v.union(v.literal("me"), v.literal("none"), v.id("members")),
  },
  handler: async (ctx, { issue, version, owner }) => {
    const { org, member } = await registerMember(ctx);
    const row = await triageRow(ctx, org, issue, version);
    const next =
      owner === "me"
        ? member
        : owner === "none"
          ? undefined
          : (await memberName(ctx, org, owner))?.id;
    if (owner !== "none" && !next)
      throw new ConvexError("Choose a teammate from this organization.");
    if ((row.owner ?? undefined) === next) return triageOf(row).version;
    const patch = record(
      row,
      { at: Date.now(), by: member, kind: "owner", from: row.owner, to: next },
      { owner: next },
    );
    await ctx.db.patch(row._id, patch);
    return patch.version;
  },
});
export const setStatus = mutation({
  args: { issue: v.string(), version: v.number(), status },
  handler: async (ctx, args) => {
    const { org, member } = await registerMember(ctx);
    const row = await triageRow(ctx, org, args.issue, args.version);
    const from = triageOf(row).status;
    if (from === args.status) return triageOf(row).version;
    const patch = record(
      row,
      { at: Date.now(), by: member, kind: "status", from, to: args.status },
      { status: args.status },
    );
    await ctx.db.patch(row._id, patch);
    return patch.version;
  },
});
// Upsert by org and Sentry issue ID. A refresh keeps owner, status and
// history, and keeps the checkpoint only while the release SHA matches.
export const save = internalMutation({
  args: { org: v.string(), data: incident },
  handler: async (ctx, { org, data }) => {
    const row = await caseFor(ctx, org, data.id);
    const now = Date.now();
    if (row) {
      const evidence =
        row.data.evidence && matches(data.release, row.data.evidence.commit)
          ? row.data.evidence
          : data.evidence;
      // A changed event, release or checkpoint invalidates pending triage
      // updates made against the previous evidence.
      const changed =
        row.data.time !== data.time ||
        row.data.release !== data.release ||
        (row.data.evidence?.checkpoint ?? "") !== (evidence?.checkpoint ?? "");
      await ctx.db.patch(row._id, {
        data: { ...data, evidence },
        updatedAt: now,
        ...(changed ? { version: triageOf(row).version + 1 } : {}),
      });
    } else
      await ctx.db.insert("cases", {
        org,
        data,
        status: "open",
        version: 0,
        updatedAt: now,
      });
    return data.id;
  },
});
export const attach = mutation({
  args: { metadata: evidence, issue: v.optional(v.string()) },
  handler: async (ctx, { metadata, issue }) => {
    const org = await requireTeam(ctx, true);
    // Older clients omit the issue: accept only a single SHA match.
    const candidates =
      issue === undefined
        ? (await casesFor(ctx, org)).filter((r) =>
            matches(r.data.release, metadata.commit),
          )
        : [await caseFor(ctx, org, issue)].filter((r) => !!r);
    const row = candidates.length === 1 ? candidates[0] : null;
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
    const changed =
      row.data.evidence?.checkpoint !== metadata.checkpoint ||
      row.data.evidence?.commit !== metadata.commit;
    await ctx.db.patch(row._id, {
      data: { ...row.data, evidence: metadata },
      updatedAt: Date.now(),
      ...(changed ? { version: triageOf(row).version + 1 } : {}),
    });
    return row.data.id;
  },
});
export const sync = action({
  args: { issueId: v.string() },
  handler: async (ctx, { issueId }): Promise<string> => {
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
    // Returns the Sentry issue ID so the client can select it.
    return await ctx.runMutation(internal.incidents.save, {
      org,
      data: normalize(issue, event, project),
    });
  },
});
