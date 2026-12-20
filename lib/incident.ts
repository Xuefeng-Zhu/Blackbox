// The demo uses simulated response times. No payment request ever leaves the app.
export const before = [
  0, 0, 1, 0, 0, 1, 2, 0, 0, 0, 0, 1, 0, 1, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1,
];
export const after = [
  18, 32, 36, 27, 28, 22, 19, 17, 20, 12, 14, 16, 17, 13, 8, 9, 4, 7, 8, 3, 8,
  11, 12, 8, 6, 6, 3, 3, 5, 4, 4, 6, 2, 3, 3, 2,
];
export const total = (a: number[]) => a.reduce((n, i) => n + i, 0);
export const deployed = { timeoutMs: 300, maxRetries: 0 };
export const patch = { timeoutMs: 1000, maxRetries: 1 };
export function checkout(attempts: number[], policy: typeof deployed) {
  // A timeout can be retried with the same simulated idempotency key.
  for (let i = 0; i <= policy.maxRetries; i++) {
    if (attempts[i] !== undefined && attempts[i] <= policy.timeoutMs)
      return true;
  }
  return false;
}
export function reproduce() {
  const requests = after.flatMap((count, slot) =>
    Array.from({ length: 40 }, (_, i) => {
      if (i >= count) return [120];
      if (i === 0 && slot % 6 === 0) return [1500, 1500];
      return i % 3 === 0 ? [1200, 180] : [560];
    }),
  );
  const failures = (policy: typeof deployed) =>
    requests.filter((r) => !checkout(r, policy)).length;
  return {
    requests: requests.length,
    broken: failures(deployed),
    fixed: failures(patch),
    timeoutOnly: failures({ ...deployed, timeoutMs: patch.timeoutMs }),
  };
}
export type Evidence = {
  checkpoint: string;
  agent: string;
  commit: string;
  created: string;
  files: string[];
  intent: string;
};
export function validCheckpoint(id: string) {
  return /^(?:[a-f0-9]{12}|[0-7][0-9A-HJKMNP-TV-Z]{25})$/i.test(id);
}
export function parseEntire(value: unknown): Evidence {
  const m = value as Record<string, unknown>;
  if (
    !m ||
    typeof m.checkpoint_id !== "string" ||
    !validCheckpoint(m.checkpoint_id) ||
    typeof m.commit_sha !== "string" ||
    !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(m.commit_sha) ||
    !Array.isArray(m.files_touched)
  )
    throw Error(
      "Choose Entire session metadata with checkpoint_id, commit_sha and files_touched.",
    );
  const summary = m.summary as { intent?: unknown } | undefined;
  return {
    checkpoint: m.checkpoint_id,
    commit: m.commit_sha.toLowerCase(),
    agent: typeof m.agent === "string" ? m.agent.slice(0, 60) : "Agent",
    created:
      typeof m.created_at === "string" &&
      Number.isFinite(Date.parse(m.created_at))
        ? new Date(m.created_at).toISOString()
        : "",
    files: m.files_touched
      .filter((s): s is string => typeof s === "string")
      .slice(0, 40)
      .map((s) => s.slice(0, 170)),
    intent:
      typeof summary?.intent === "string" ? summary.intent.slice(0, 500) : "",
  };
}
export function matches(release: string, commit: string) {
  return (
    /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(commit) &&
    release
      .toLowerCase()
      .split(/[^a-f0-9]/)
      .some((part) => part === commit.toLowerCase())
  );
}
export type Incident = {
  id: string;
  title: string;
  service: string;
  environment: string;
  time: string;
  error: string;
  release: string;
  counts: number[];
  times: number[];
  evidence?: Evidence;
  fault?: { type: string; path: string; method: string; line: number };
};
// Retain a single in-app location. Never retain stack locals, absolute paths,
// raw request fields, breadcrumbs or exception payloads.
export const replayFile = (name: string) =>
  name.length < 240 && /^(?:[a-zA-Z0-9_()-]+\/)*[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*\.(?:py|tsx?)$/.test(name);
function failureFrame(entries: unknown) {
  if (!Array.isArray(entries)) return;
  const values = entries.find((e) => e?.type === "exception")?.data?.values;
  if (!Array.isArray(values)) return;
  const exception = values.at(-1);
  const type = exception?.type;
  const frames = exception?.stacktrace?.frames;
  if (
    typeof type !== "string" ||
    !/^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(type) ||
    !Array.isArray(frames)
  )
    return;
  const frame = frames.at(-1);
  if (
    !frame ||
    frame.inApp === false ||
    typeof frame.filename !== "string" ||
    typeof frame.function !== "string"
  )
    return;
  const path = frame.filename
    .replaceAll("\\", "/")
    .replace(/^(?:webpack-internal|webpack|app):\/\/\/(?:\([^/]+\)\/)?(?:\.\/)?/, "")
    .replace(/^.*\/(?:site-packages|src)\//, "")
    .replace(/^(?:[A-Z]:)?\/.*\//i, "");
  const line = frame.lineNo;
  if (
    !replayFile(path) ||
    !/^[a-zA-Z][a-zA-Z0-9_]{0,79}$/.test(frame.function) ||
    !Number.isSafeInteger(line) ||
    line < 1
  )
    return;
  return { type, path, method: frame.function as string, line: line as number };
}
export function normalize(
  issue: Record<string, unknown>,
  event: Record<string, unknown>,
  project: string,
): Incident {
  const rows = (issue.stats as Record<string, unknown>)?.["24h"];
  const stats = Array.isArray(rows)
    ? rows
        .filter(
          (r) =>
            Array.isArray(r) &&
            Number.isFinite(r[0]) &&
            Number.isSafeInteger(r[1]) &&
            r[1] >= 0,
        )
        .slice(-24)
    : [];
  const tag = (key: string) =>
    Array.isArray(event.tags)
      ? event.tags.find((t) => t?.key === key)?.value
      : null;
  const release =
    typeof event.release === "string"
      ? event.release
      : (event.release as { version?: string })?.version;
  if (
    !event.dateCreated ||
    !Number.isFinite(Date.parse(String(event.dateCreated)))
  )
    throw Error("Invalid event date");
  return {
    fault: failureFrame(event.entries),
    id: String(issue.shortId ?? issue.id),
    title: String(issue.title).slice(0, 160),
    service: project,
    environment: String(tag("environment") ?? "unknown"),
    time: new Date(String(event.dateCreated)).toISOString(),
    error: String(event.title || issue.title).slice(0, 300),
    release: String(release ?? tag("release") ?? "unknown").slice(0, 200),
    counts: stats.map((r) => r[1]),
    times: stats.map((r) => r[0] * 1000),
  };
}
export const demo: Incident = {
  id: "INC-042",
  title: "Checkout failures after deploy",
  service: "checkout-api",
  environment: "production",
  time: "2026-12-19T14:32:00Z",
  error: "PaymentProviderError: request timed out",
  release: "d4e9f3b",
  counts: [...before, ...after],
  times: [...before, ...after].map(
    (_, i) => Date.UTC(2026, 11, 19, 14, 20) + i * 30000,
  ),
  evidence: {
    checkpoint: "47b0594b1a0c",
    agent: "Codex",
    commit: "d4e9f3b",
    created: "2026-12-19T14:28:17Z",
    files: ["src/payments/client.ts"],
    intent:
      "Reduce checkout latency by failing fast when the provider is slow.",
  },
};
export const clock = (time: string | number) => {
  const date = new Date(time);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(11, 19) : "—";
};
export function timeline(data: Incident) {
  const e = data.evidence;
  const list: {
    time: string;
    title: string;
    summary: string;
    detail: string;
    kind: "agent" | "commit" | "deploy" | "error";
  }[] = [];
  if (e)
    list.push({
      time: e.created ? clock(e.created) : "—",
      title: "Entire agent change",
      summary: e.intent || e.agent + " changed " + e.files.length + " files.",
      detail: [e.created, e.agent, "Checkpoint " + e.checkpoint, ...e.files]
        .filter(Boolean)
        .join(" · "),
      kind: "agent",
    });
  if (data === demo)
    list.push(
      {
        time: "14:30:09",
        title: "Git commit",
        summary: "d4e9f3b   Update payment timeout and retry policy",
        detail:
          "The timeout dropped from 1,000 ms to 300 ms. The client lost its single retry. See the diff in Investigation.",
        kind: "commit",
      },
      {
        time: "14:32:00",
        title: "Deployment",
        summary: "Deployed d4e9f3b to production",
        detail:
          "The sample release replaced the previous policy on checkout-api. The latency distribution is held constant for verification.",
        kind: "deploy",
      },
    );
  list.push({
    time: data === demo ? "14:32:11" : clock(data.time),
    title: data === demo ? "Sentry alert" : "Latest Sentry event",
    summary: data.error,
    detail:
      data === demo
        ? "First post-deploy timeout, 11 seconds after release. All demo events and development records are synthetic."
        : data.time + " · " + data.environment + " · Release " + data.release,
    kind: "error",
  });
  return list;
}
export function answer(q: string, d: Incident, verified: boolean) {
  const e = d.evidence;
  if (/before|volume|many|impact|events|多少|影响|变化|数量/i.test(q))
    return d === demo
      ? total(before) +
          " errors in the 12 minutes before deploy and " +
          total(after) +
          " in the next 18 minutes. That’s " +
          (total(before) / 12).toFixed(1) +
          " vs " +
          (total(after) / 18).toFixed(1) +
          " errors per minute."
      : d.counts.length
        ? total(d.counts) +
          " events across " +
          d.counts.length +
          " hourly Sentry buckets."
        : "Sentry did not supply hourly counts.";
  if (/when|first|time of|什么时候|时间/i.test(q))
    return d === demo
      ? "The release went live at 14:32:00 UTC. The first subsequent timeout arrived 11 seconds later."
      : "Latest observed event at " + d.time;
  if (/fix|verify|test|repair|修复|验证/i.test(q)) {
    if (d !== demo)
      return "No replay fixture exists for this service. Reproduce the failure against the previous and current release before drawing conclusions.";
    const r = reproduce();
    return verified
      ? "The patch avoided " +
          (r.broken - r.fixed) +
          " of " +
          r.broken +
          " simulated timeouts. " +
          r.fixed +
          " persisted across both attempts."
      : "Run Verify fix to compare the two policies against identical simulated requests.";
  }
  if (d === demo && /latency|延迟/i.test(q))
    return "The trace shows the client policy changed. It has no provider telemetry to explain upstream latency.";
  if (d === demo && /why|cause|fail|原因|为什么|故障/i.test(q))
    return (
      "With a 300 ms limit and no retry, a response at 560 ms fails on the new client but succeeds under the old policy. " +
      (verified
        ? "The controlled replay reproduced that difference."
        : "Use Verify fix to test this explanation.")
    );
  if (
    /change|why|agent|commit|release|who|cause|timeout|fail|what|原因|为什么|谁|修改|变更|出错|故障/i.test(
      q,
    )
  )
    return e
      ? [
          e.agent + " · " + e.commit.slice(0, 8),
          e.intent,
          e.files.slice(0, 3).join(", "),
          d === demo
            ? "The new policy rejects responses over 300 ms without retrying."
            : "A release match alone cannot prove causation.",
        ]
          .filter(Boolean)
          .join(" · ")
      : "Release " +
          d.release +
          ". No matching Entire checkpoint has been imported.";
  return "I can look up the change, event count, timing and verification results. Try “What changed?”";
}
