import type { Auth } from "convex/server";
import { ConvexError } from "convex/values";
export async function requireTeam(ctx: { auth: Auth }, admin = false) {
  const user = await ctx.auth.getUserIdentity();
  const org = process.env.WORKOS_ORG_ID;
  if (!org || !user || user.org_id !== org || (admin && user.role !== "admin"))
    throw new ConvexError(
      "WorkOS organization or role does not allow this action.",
    );
  return org;
}
