import { timeline, total, type Incident } from "./incident";
import type { Receipt } from "./replayTarget";
import { verificationReport } from "./verification";
import { qaMarkdown, type Turn } from "./demoCases";

// Team export: the imported snapshot, this organization's receipt and the
// questions asked in this browser session. Never includes demo state.
export function teamReport(d: Incident, result: Receipt | null, turns: Turn[]) {
  return (
    [
      "# " + d.id + " — " + d.title,
      "Sentry issue snapshot · latest event · Team workspace",
      [d.service, d.environment, d.time, d.release].join(" · "),
      d.fault
        ? "Failing frame " +
          d.fault.path +
          ":" +
          d.fault.line +
          " in " +
          d.fault.method +
          " · " +
          d.fault.type
        : "No in-app failing frame was imported.",
      "## Timeline",
      ...timeline(d).map(
        (e) =>
          "- " + e.time + " UTC · " + e.title + " — " + e.summary + "\n  " + e.detail,
      ),
      "## Impact",
      d.counts.length
        ? total(d.counts) + " events in the displayed window."
        : "No volume data.",
      result
        ? verificationReport(result).trimEnd()
        : "## Verification\n\nNot verified. Timing and checkpoint attribution alone do not prove causality.",
      qaMarkdown(turns),
      "## Follow-up",
      result
        ? "Review the generated checks and validation rule before integrating them."
        : "Confirm the release timeline and reproduce the failing input in isolation.",
    ]
      .filter(Boolean)
      .join("\n\n") + "\n"
  );
}
