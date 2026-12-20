import {
  checkpoint,
  controls,
  event,
  publicReport,
  repository,
} from "./publicRun";
import { examples } from "./replayTarget";
import { matches } from "./incident";
import {
  caseVolume,
  demoVolume,
  repeatSentence,
  volumeMarkdown,
  type VolumeData,
} from "./demoVolume";

// The three public incidents. Coupon and period are reviewed Sentry test
// events linked to public Entire checkpoints. BB-CLOCK is Blackbox's own
// controlled RangeError: browser data uses safe aliases and the event date
// only. Its source extract stays on the server.
export type CaseId = "coupon" | "period" | "clock";
export type Turn = { question: string; text: string; model: string };
export type Entry = {
  time: string;
  title: string;
  summary: string;
  detail: string;
  kind: "agent" | "commit" | "deploy" | "error" | "verify";
};
export type DemoCase = {
  id: CaseId;
  label: string;
  issue: string;
  title: string;
  summary: string;
  finding: string;
  evidence: string[];
  prompts: string[];
  service: string;
  error: string;
  message: string;
  environment: string;
  // Full UTC timestamp when public, otherwise a date.
  time: string;
  dateOnly: boolean;
  frame: string;
  line: number;
  method: string;
  language: "Python" | "TypeScript";
  // Homepage share URL. Legacy guided pages stay available separately.
  share: string;
  guide?: "/demo" | "/demo/period";
  source: "entire" | "extract";
  release?: string;
  commit?: string;
  checkpoint?: string;
  agent?: string;
  created?: string;
  files?: string[];
  matched: boolean;
  timeline: Entry[];
};
const p = examples.period;
// Appends the later controlled repeats, when loaded, to incident text.
const repeats = (id: CaseId, text: string) =>
  [text, repeatSentence(caseVolume(id))].filter(Boolean).join(" ");
export const demoCases: Record<CaseId, DemoCase> = {
  coupon: {
    id: "coupon",
    label: "Coupon lookup",
    issue: event.issue,
    title: "Unknown coupon at checkout",
    summary: repeats(
      "coupon",
      "A controlled checkout sent an unrecognized coupon to Orbit Billing. Sentry captured the original exception.",
    ),
    finding:
      "apply_coupon raised UnknownCouponError at line 23 because the code was missing from the coupon table. The recorded tests expected that exception, so checkout never handled it.",
    evidence: [
      repeats(
        "coupon",
        "Sentry captured the original `UnknownCouponError` for `" +
          event.coupon +
          "` in `" +
          event.environment +
          "`.",
      ),
      "Release `orbit-billing@" +
        checkpoint.commit.slice(0, 8) +
        "` matches Entire checkpoint `" +
        checkpoint.id +
        "` from " +
        checkpoint.agent +
        ".",
      "The checkpoint's new test requires the exception, so the suite passed while checkout had no handling.",
    ],
    prompts: [
      "Why did the coupon fail?",
      "What changed in the checkpoint?",
      "Does this prove causation?",
    ],
    service: "orbit-billing",
    error: event.error,
    message: "unknown coupon code: '" + event.coupon + "'",
    environment: event.environment,
    time: event.time,
    dateOnly: false,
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
    share: "/#case=coupon",
    guide: "/demo",
    source: "entire",
    matched: matches(event.release, checkpoint.commit),
    timeline: [
      {
        kind: "agent",
        time: checkpoint.created,
        title: "Entire checkpoint " + checkpoint.id,
        summary:
          checkpoint.agent + " changed " + checkpoint.files.length + " files.",
        detail:
          "Aug 18, 2026 · Coupon lookup and its tests, including " +
          event.frame +
          ".",
      },
      {
        kind: "commit",
        time: "—",
        title: "Release matches commit",
        summary: "orbit-billing@" + checkpoint.commit.slice(0, 8),
        detail:
          "All 40 characters of the Sentry release match the checkpoint commit. A match alone cannot establish deployment time or causation.",
      },
      {
        kind: "error",
        time: event.time,
        title: "Sentry event · original",
        summary: event.error,
        detail: repeats(
          "coupon",
          "Dec 19, 2026 · The original controlled event in " +
            event.environment +
            " at " +
            event.frame +
            ":" +
            event.line +
            ".",
        ),
      },
    ],
  },
  period: {
    id: "period",
    label: p.label,
    issue: p.issue,
    title: "Invalid subscription period",
    summary:
      "A controlled subscription change used identical start and end dates. Can we reject it before calculating a charge?",
    finding:
      "prorated_amount_cents raised ValueError at line 33 because the billing period was shorter than one whole day. A caller-side check can reject it before any charge is calculated.",
    evidence: [
      repeats(
        "period",
        "Sentry captured the original `ValueError` in `" +
          p.environment +
          "` at `proration.py` line " +
          p.line +
          ".",
      ),
      "Release matches Entire checkpoint `" +
        p.checkpoint +
        "` at commit `" +
        p.commit.slice(0, 8) +
        "`.",
      "The incident input used identical `period_start` and `period_end` values.",
    ],
    prompts: [
      "Why did proration fail?",
      "What does the checkpoint show?",
      "Which input triggered it?",
    ],
    service: "orbit-billing",
    error: p.error,
    message: "period_end must be at least one whole day after period_start",
    environment: p.environment,
    time: p.time,
    dateOnly: false,
    release: p.release,
    commit: p.commit,
    checkpoint: p.checkpoint,
    frame: p.frame,
    line: p.line,
    method: p.method,
    language: "Python",
    share: "/#case=period",
    guide: "/demo/period",
    source: "entire",
    matched: matches(p.release, p.commit),
    timeline: [
      {
        kind: "commit",
        time: "—",
        title: "Entire checkpoint " + p.checkpoint,
        summary: "Release matches commit " + p.commit.slice(0, 8),
        detail:
          "Linked through the full release commit. A match alone cannot establish causation.",
      },
      {
        kind: "error",
        time: p.time,
        title: "Sentry event · original",
        summary: p.error,
        detail: repeats(
          "period",
          "Dec 20, 2026 · The original controlled event in " +
            p.environment +
            " at " +
            p.frame +
            ":" +
            p.line +
            ".",
        ),
      },
    ],
  },
  clock: {
    id: "clock",
    label: "Clock display",
    issue: "BB-CLOCK",
    title: "Clock display RangeError",
    summary: repeats(
      "clock",
      "A controlled test passed an out-of-range timestamp to Blackbox's own clock display. Sentry captured the original RangeError.",
    ),
    finding:
      "clock raised RangeError at display.ts:205 because it formats any timestamp without checking that the date is valid. A display guard can render a dash instead.",
    evidence: [
      repeats(
        "clock",
        "Sentry captured the original `RangeError` (`Invalid time value`) in a controlled test on Dec 20, 2026.",
      ),
      "`clock` at `display.ts:205` formats the time with no validity check. The source is a reviewed Git extract.",
      "No Entire checkpoint exists for this case, so no agent change is attributed.",
    ],
    prompts: [
      "Why did the clock crash?",
      "Which input triggers it?",
      "What does the fix change?",
    ],
    service: "Blackbox",
    error: "RangeError",
    message: "Invalid time value",
    environment: "controlled test",
    time: "2026-12-20",
    dateOnly: true,
    frame: "display.ts",
    line: 205,
    method: "clock",
    language: "TypeScript",
    share: "/#case=clock",
    source: "extract",
    matched: false,
    timeline: [
      {
        kind: "commit",
        time: "—",
        title: "Reviewed Git extract",
        summary: "display.ts · lines 204–205",
        detail:
          "Checked by hash on the server and sent only to GPT-6 Luna and the Daytona sandbox. Not published. No Entire checkpoint.",
      },
      {
        kind: "error",
        time: "Dec 20",
        title: "Sentry event · original",
        summary: "RangeError",
        detail: repeats(
          "clock",
          "Dec 20, 2026 · The original controlled event in Blackbox at display.ts:205. Only the date is public.",
        ),
      },
    ],
  },
};
export const caseIds = Object.keys(demoCases) as CaseId[];
export function readCase(hash: string): CaseId {
  const id = new URLSearchParams(hash.replace(/^#/, "")).get("case");
  return id === "period" || id === "clock" ? id : "coupon";
}
export const sourceUrl = (c: DemoCase, file = c.frame) =>
  c.source === "entire" && c.commit
    ? repository + "/blob/" + c.commit + "/" + file
    : undefined;
// Recorded or known inputs. Incident marks the input that raised.
export function recordedInputs(id: CaseId) {
  if (id === "clock")
    return [
      {
        label: "Incident",
        args: { arg0: 9000000000000000 },
        outcome: "RangeError",
        incident: true,
      },
      {
        label: "Control 1",
        args: { arg0: 0 },
        outcome: "00:00:00",
        incident: false,
      },
      {
        label: "Control 2",
        args: { arg0: "2026-12-20T14:32:11Z" },
        outcome: "14:32:11",
        incident: false,
      },
    ];
  return id === "coupon"
    ? controls.map((c) => ({
        label: c.code,
        args: { amount_cents: 1200, code: c.code } as Record<
          string,
          string | number
        >,
        outcome:
          c.cents === null ? event.error : "$" + (c.cents / 100).toFixed(2),
        incident: c.cents === null,
      }))
    : (p.inputs ?? []).map((args) => ({
        label: "Incident",
        args: args as Record<string, string | number>,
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
function inputsMarkdown(id: CaseId) {
  return recordedInputs(id)
    .map((r) => "- `" + JSON.stringify(r.args) + "` → " + r.outcome)
    .join("\n");
}
// Case-scoped Markdown: only this case's evidence, sandbox receipt and Q&A.
export function caseReport(
  c: DemoCase,
  sandbox: string,
  turns: Turn[],
  triage = "",
  volume: VolumeData = demoVolume,
) {
  let body: string;
  if (c.id === "coupon") body = publicReport("en").trimEnd();
  else if (c.id === "clock")
    body = [
      "# Blackbox · " + c.issue,
      "Recorded investigation of a controlled test event in Blackbox. No customer traffic.",
      "## Sentry",
      ["2026-12-20", c.environment, c.error, c.message].join(" · "),
      c.method + " at " + c.frame + ":" + c.line + " (display alias)",
      "## Source",
      "Reviewed Git extract · TypeScript · No Entire checkpoint. The extract is not published.",
      "## Known inputs",
      inputsMarkdown(c.id),
    ].join("\n\n");
  else
    body = [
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
      inputsMarkdown(c.id),
    ].join("\n\n");
  return (
    [
      body,
      volumeMarkdown(c, caseVolume(c.id, volume), c.id === "coupon"),
      triage,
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
