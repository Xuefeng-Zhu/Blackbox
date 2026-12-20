import { checkpoint, controls, event, publicReport, repository } from "./publicRun";
import { examples, type Example } from "./replayTarget";
import { matches } from "./incident";

// The only two public incidents: reviewed, sanitized Sentry test events linked
// to public Entire checkpoints. Each recorded exactly one controlled event.
// Never add generated traffic or a third public case here.
export type CaseId = Example;
export type Turn = { question: string; text: string; model: string };
type Milestone = { at?: string; source: "Entire" | "Sentry"; title: string; detail: string };
export type DemoCase = {
  id: CaseId;
  label: string;
  issue: string;
  question: string;
  summary: string;
  error: string;
  message: string;
  environment: string;
  time: string;
  release: string;
  commit: string;
  checkpoint: string;
  agent?: string;
  created?: string;
  files?: string[];
  frame: string;
  line: number;
  method: string;
  language: "Python";
  share: "/demo" | "/demo/period";
  matched: boolean;
  timeline: Milestone[];
};
const p = examples.period;
export const demoCases: Record<CaseId, DemoCase> = {
  coupon: {
    id: "coupon",
    label: "Coupon lookup",
    issue: event.issue,
    question: "Why did the coupon fail?",
    summary:
      "A controlled checkout sent an unrecognized coupon to Orbit Billing. Sentry captured one exception.",
    error: event.error,
    message: "unknown coupon code: '" + event.coupon + "'",
    environment: event.environment,
    time: event.time,
    release: event.release,
    commit: checkpoint.commit,
    checkpoint: checkpoint.id,
    agent: checkpoint.agent,
    created: checkpoint.created,
    files: checkpoint.files,
    frame: event.frame,
    line: event.line,
    method: event.method,
    language: "Python",
    share: "/demo",
    matched: matches(event.release, checkpoint.commit),
    timeline: [
      {
        at: checkpoint.created,
        source: "Entire",
        title: "Checkpoint " + checkpoint.id,
        detail:
          checkpoint.agent +
          " changed " +
          checkpoint.files.length +
          " files, including the coupon lookup and its tests.",
      },
      {
        at: event.time,
        source: "Sentry",
        title: event.error,
        detail:
          "One controlled event in " +
          event.environment +
          " at " +
          event.frame +
          ":" +
          event.line +
          ".",
      },
    ],
  },
  period: {
    id: "period",
    label: p.label,
    issue: p.issue,
    question: "Why did proration fail?",
    summary:
      "A controlled subscription change used identical start and end dates. Can we reject it before calculating a charge?",
    error: p.error,
    message: "period_end must be at least one whole day after period_start",
    environment: p.environment,
    time: p.time,
    release: p.release,
    commit: p.commit,
    checkpoint: p.checkpoint,
    frame: p.frame,
    line: p.line,
    method: p.method,
    language: "Python",
    share: "/demo/period",
    matched: matches(p.release, p.commit),
    timeline: [
      {
        source: "Entire",
        title: "Checkpoint " + p.checkpoint,
        detail:
          "Linked through the full release commit " + p.commit.slice(0, 8) + ".",
      },
      {
        at: p.time,
        source: "Sentry",
        title: p.error,
        detail:
          "One controlled event in " +
          p.environment +
          " at " +
          p.frame +
          ":" +
          p.line +
          ".",
      },
    ],
  },
};
export const caseIds = Object.keys(demoCases) as CaseId[];
export const sourceUrl = (c: DemoCase, file = c.frame) =>
  repository + "/blob/" + c.commit + "/" + file;
// Recorded inputs at the pinned revision. Null cents marks the incident.
export function recordedInputs(id: CaseId) {
  return id === "coupon"
    ? controls.map((c) => ({
        label: c.code,
        args: { amount_cents: 1200, code: c.code },
        outcome:
          c.cents === null ? event.error : "$" + (c.cents / 100).toFixed(2),
        incident: c.cents === null,
      }))
    : (p.inputs ?? []).map((args) => ({
        label: "Incident",
        args,
        outcome: p.error,
        incident: true,
      }));
}
export function qaMarkdown(turns: Turn[]) {
  if (!turns.length) return "";
  return [
    "## Live questions in this session",
    ...turns.map(
      (t) =>
        "**" +
        t.question.replace(/\s+/g, " ") +
        "**\n\n" +
        t.text +
        "\n\n_" +
        (t.model === "Daytona" ? "Daytona · Voice command" : t.model) +
        "_",
    ),
  ].join("\n\n");
}
// Case-scoped Markdown: only this case's evidence, sandbox receipt and Q&A.
export function caseReport(c: DemoCase, sandbox: string, turns: Turn[]) {
  const body =
    c.id === "coupon"
      ? publicReport("en").trimEnd()
      : [
          "# Blackbox · " + c.issue,
          "Recorded investigation of a controlled test event. No customer traffic.",
          "## Sentry",
          [c.time, c.environment, c.error, c.message].join(" · "),
          c.release,
          "[" +
            c.method +
            " at line " +
            c.line +
            "](" +
            sourceUrl(c) +
            "#L" +
            c.line +
            ")",
          "## Entire",
          c.checkpoint +
            " · [" +
            c.commit +
            "](" +
            repository +
            "/commit/" +
            c.commit +
            ")",
          c.matched
            ? "The Sentry release matches the full checkpoint commit. A match alone cannot establish causation."
            : "The release does not match the checkpoint commit.",
          "## Incident input",
          recordedInputs(c.id)
            .map((r) => "- `" + JSON.stringify(r.args) + "` → " + r.outcome)
            .join("\n"),
        ].join("\n\n");
  return (
    [
      body,
      sandbox.trim() || "## Daytona verification\n\nNot run in this session.",
      qaMarkdown(turns),
    ]
      .filter(Boolean)
      .join("\n\n") + "\n"
  );
}
export function downloadMarkdown(name: string, text: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([text], { type: "text/markdown;charset=utf-8" }),
  );
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
