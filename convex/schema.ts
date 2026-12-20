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
  fault: v.optional(
    v.object({
      type: v.string(),
      path: v.string(),
      line: v.number(),
      method: v.string(),
    }),
  ),
});
export const receipt = v.object({
  commit: v.string(),
  detail: v.optional(
    v.object({
      key: v.string(),
      issue: v.string(),
      checkpoint: v.string(),
      repo: v.string(),
      frame: v.string(),
      method: v.string(),
      line: v.number(),
      model: v.string(),
      candidate: v.string(),
      tests: v.string(),
      digest: v.string(),
      observed: v.boolean(),
    }),
  ),
  finishedAt: v.number(),
  elapsedMs: v.number(),
  results: v.array(
    v.object({
      code: v.string(),
      original: v.string(),
      candidate: v.string(),
    }),
  ),
});
export default defineSchema({
  sandboxRuns: defineTable({
    starts: v.array(v.number()),
    retryAt: v.number(),
    last: v.optional(receipt),
    period: v.optional(receipt),
    team: v.optional(receipt),
    teamOrg: v.optional(v.string()),
  }),
  onCall: defineTable({
    org: v.optional(v.string()),
    sid: v.optional(v.string()),
    snapshot: incident,
    turn: v.number(),
    processing: v.optional(v.boolean()),
    previous: v.optional(v.string()),
    answer: v.optional(v.string()),
  }).index("by_sid", ["sid"]),
  demoQuota: defineTable({
    service: v.optional(v.literal("voice")),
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
