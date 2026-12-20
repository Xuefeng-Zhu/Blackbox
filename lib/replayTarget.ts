import { checkpoint, event, controls } from "./publicRun";
import { matches, replayFile, type Incident } from "./incident";
import type { Infer } from "convex/values";
import type { receipt } from "../convex/schema";

export type Example = "coupon" | "period";
export type Receipt = Infer<typeof receipt>;
export const examples = {
  coupon: {
    ...event,
    label: "Coupon lookup",
    commit: checkpoint.commit,
    checkpoint: checkpoint.id,
    digest: "e67dbcc299cf79a08859ed28d433cf4ed3a7fdb3630c22622c7cdea713e6680b",
    // Recorded inputs are constraints, not expected output from the model.
    inputs: controls.map((c) => ({ amount_cents: 1200, code: c.code })),
  },
  period: {
    label: "Subscription period",
    issue: "BLACKBOX-TEST-2",
    time: "2026-12-20T04:15:18.797Z",
    environment: "blackbox-test",
    error: "ValueError",
    frame: "src/orbit/billing/proration.py",
    line: 33,
    method: "prorated_amount_cents",
    checkpoint: "ffbed540a910",
    commit: "8460b0c2c35356d21593009b2b0ef57c5e133b62",
    release: "orbit-billing@8460b0c2c35356d21593009b2b0ef57c5e133b62",
    digest: "121f8a730d432676a959a08e12e870735a2c9a7e098c5e40365b8f24b3536f41",
    inputs: [
      {
        old_amount_cents: 1000,
        new_amount_cents: 2000,
        period_start: "2026-01-01T00:00:00+00:00",
        period_end: "2026-01-01T00:00:00+00:00",
        changed_at: "2026-01-01T00:00:00+00:00",
      },
    ],
  },
};
export const demoRepo = "ffelten/orbit-billing";
// Cache key of the pinned public BB-CLOCK receipt. Safe placeholder only.
export const clockKey = "public:BB-CLOCK";
export type Target = {
  repo: string;
  issue: string;
  time: string;
  commit: string;
  checkpoint: string;
  error: string;
  frame: string;
  line: number;
  method: string;
  digest?: string;
  inputs?: Record<string, string | number>[];
};
export const publicTarget = (id: Example): Target => ({
  repo: demoRepo,
  ...examples[id],
});
export function exampleFor(d: Incident) {
  return (Object.keys(examples) as Example[]).find((key) => {
    const e = examples[key];
    return (
      d.id === e.issue &&
      d.time === e.time &&
      d.release === e.release &&
      d.environment === e.environment
    );
  });
}
export function targetFor(d: Incident, repo: string): Target | string {
  const e = d.evidence;
  if (!e || !matches(d.release, e.commit))
    return "Attach an Entire checkpoint matching the full release SHA.";
  if (!/^[a-z0-9_-]+\/[a-z0-9_-][a-z0-9_.-]*$/i.test(repo))
    return "Configure REPLAY_GITHUB_REPO on Convex for the team's public repository.";
  const known = exampleFor(d);
  if (
    !d.fault &&
    known &&
    repo === demoRepo &&
    examples[known].checkpoint === e.checkpoint
  )
    return publicTarget(known);
  if (!d.fault)
    return "Re-import a Sentry event with a Python or TypeScript exception, function and line number.";
  const { path, method, line, type } = d.fault;
  const files = e.files.filter(
    (f) =>
      replayFile(f) &&
      (f === path || path.endsWith("/" + f) || f.endsWith("/" + path)),
  );
  if (files.length !== 1)
    return "The failing frame must match exactly one file touched by the checkpoint.";
  return {
    repo,
    issue: d.id,
    time: d.time,
    commit: e.commit,
    checkpoint: e.checkpoint,
    frame: files[0],
    line,
    method,
    error: type,
  };
}
export function targetKey(t: Target) {
  return JSON.stringify([
    t.repo,
    t.issue,
    t.time,
    t.commit,
    t.checkpoint,
    t.frame,
    t.method,
    t.line,
    t.error,
  ]);
}
