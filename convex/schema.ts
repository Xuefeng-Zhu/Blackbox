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
export const status = v.union(
  v.literal("open"),
  v.literal("investigating"),
  v.literal("mitigated"),
  v.literal("resolved"),
);
export const change = v.object({
  at: v.number(),
  by: v.id("members"),
  kind: v.union(v.literal("owner"), v.literal("status")),
  from: v.optional(v.string()),
  to: v.optional(v.string()),
});
export const persona = v.union(
  v.literal("avery"),
  v.literal("blake"),
  v.literal("casey"),
);
const demoTriage = v.object({
  status,
  owner: v.optional(persona),
  version: v.number(),
  updatedAt: v.number(),
  history: v.array(
    v.object({
      at: v.number(),
      by: persona,
      kind: v.union(
        v.literal("owner"),
        v.literal("status"),
        v.literal("reset"),
      ),
      from: v.optional(v.string()),
      to: v.optional(v.string()),
    }),
  ),
});
// Separate bounded ledgers: public Q&A (no field), clip transcription,
// live agent sessions and agent speech, with Team kept apart from guests.
export const quotaService = v.union(
  v.literal("voice"),
  v.literal("live"),
  v.literal("tts"),
  v.literal("live-team"),
  v.literal("tts-team"),
);
export default defineSchema({
  sandboxRuns: defineTable({
    starts: v.array(v.number()),
    retryAt: v.number(),
    last: v.optional(receipt),
    period: v.optional(receipt),
    clock: v.optional(receipt),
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
    service: v.optional(quotaService),
    timestamps: v.array(v.number()),
    recent: v.array(v.object({ time: v.number(), visitor: v.string() })),
  }),
  trials: defineTable({ room: v.string(), verified: v.boolean() }).index(
    "by_room",
    ["room"],
  ),
  // Older rows hold only org and data. Triage fields default to open,
  // unassigned and version 0 when read.
  cases: defineTable({
    org: v.string(),
    data: incident,
    status: v.optional(status),
    owner: v.optional(v.id("members")),
    version: v.optional(v.number()),
    updatedAt: v.optional(v.number()),
    history: v.optional(v.array(change)),
  })
    .index("by_org", ["org"])
    .index("by_org_issue", ["org", "data.id"]),
  // Signed-in teammates, registered from verified WorkOS identities only.
  members: defineTable({
    org: v.string(),
    subject: v.string(),
    name: v.string(),
    seenAt: v.number(),
  })
    .index("by_org", ["org"])
    .index("by_org_subject", ["org", "subject"]),
  // Public demo triage rooms. Enum values only, bounded history, pruned
  // after inactivity. Never linked to team data.
  demoRooms: defineTable({
    room: v.string(),
    cases: v.object({
      coupon: demoTriage,
      period: demoTriage,
      clock: demoTriage,
    }),
    writes: v.array(v.number()),
    updatedAt: v.number(),
  })
    .index("by_room", ["room"])
    .index("by_updated", ["updatedAt"]),
  // Daytona receipts per organization and incident target key.
  teamRuns: defineTable({
    org: v.string(),
    key: v.string(),
    result: receipt,
  }).index("by_org_key", ["org", "key"]),
});
