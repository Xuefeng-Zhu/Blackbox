import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
export const evidence = v.object({
  checkpoint: v.string(),
  agent: v.string(),
  commit: v.string(),
  created: v.string(),
  files: v.array(v.string()),
  intent: v.string(),
});
export const incident = v.object({
  id: v.string(),
  title: v.string(),
  service: v.string(),
  environment: v.string(),
  time: v.string(),
  error: v.string(),
  release: v.string(),
  counts: v.array(v.number()),
  times: v.array(v.number()),
  evidence: v.optional(evidence),
});
export default defineSchema({
  demoQuota: defineTable({
    timestamps: v.array(v.number()),
    recent: v.array(v.object({ time: v.number(), visitor: v.string() })),
  }),
  trials: defineTable({ room: v.string(), verified: v.boolean() }).index(
    "by_room",
    ["room"],
  ),
  cases: defineTable({ org: v.string(), data: incident }).index("by_org", [
    "org",
  ]),
});
