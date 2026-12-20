import type { Auth } from "convex/server";
import { ConvexError } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { requireTeam } from "./permissions";
import { safeName, type Status } from "../lib/triage";

// Helpers for multi-incident team cases. Every lookup is scoped by org and
// Sentry issue ID. Older rows default to open, unassigned, version 0.
type Reader = Pick<QueryCtx, "db">;
export const triageOf = (row: Doc<"cases">) => ({
  status: (row.status ?? "open") as Status,
  owner: row.owner ?? null,
  version: row.version ?? 0,
  updatedAt: row.updatedAt ?? row._creationTime,
});
export async function casesFor(ctx: Reader, org: string) {
  return ctx.db
    .query("cases")
    .withIndex("by_org", (q) => q.eq("org", org))
    .collect();
}
export async function caseFor(ctx: Reader, org: string, issue: string) {
  return ctx.db
    .query("cases")
    .withIndex("by_org_issue", (q) => q.eq("org", org).eq("data.id", issue))
    .first();
}
// Default selection for older clients that send no issue: most recent update.
export async function latestCase(ctx: Reader, org: string) {
  const rows = await casesFor(ctx, org);
  return (
    rows.sort((a, b) => triageOf(b).updatedAt - triageOf(a).updatedAt)[0] ??
    null
  );
}
export async function memberFor(ctx: Reader, org: string, subject: string) {
  return ctx.db
    .query("members")
    .withIndex("by_org_subject", (q) => q.eq("org", org).eq("subject", subject))
    .first();
}
// Register or refresh the caller from the verified WorkOS identity.
export async function registerMember(ctx: MutationCtx & { auth: Auth }) {
  const org = await requireTeam(ctx);
  const user = (await ctx.auth.getUserIdentity())!;
  const name = safeName(user);
  const existing = await memberFor(ctx, org, user.subject);
  const now = Date.now();
  if (existing) {
    if (existing.name !== name || now - existing.seenAt > 60_000)
      await ctx.db.patch(existing._id, { name, seenAt: now });
    return { org, member: existing._id };
  }
  const member = await ctx.db.insert("members", {
    org,
    subject: user.subject,
    name,
    seenAt: now,
  });
  return { org, member };
}
export async function memberName(ctx: Reader, org: string, id?: string | null) {
  const key = id ? ctx.db.normalizeId("members", id) : null;
  const row = key ? await ctx.db.get(key) : null;
  return row && row.org === org
    ? { id: row._id as Id<"members">, name: row.name }
    : null;
}
// Team receipts are stored per org and target key. A legacy single-slot
// receipt is still honoured when its org and key match.
export async function teamReceipt(ctx: Reader, org: string, key: string) {
  const row = await ctx.db
    .query("teamRuns")
    .withIndex("by_org_key", (q) => q.eq("org", org).eq("key", key))
    .first();
  if (row) return row.result;
  const legacy = await ctx.db.query("sandboxRuns").first();
  return legacy?.teamOrg === org && legacy.team?.detail?.key === key
    ? legacy.team
    : null;
}
export function stale() {
  return new ConvexError(
    "This incident changed. Review the latest owner and status, then try again.",
  );
}
