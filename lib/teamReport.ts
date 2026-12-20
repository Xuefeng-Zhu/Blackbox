import { timeline, total, type Incident } from "./incident";
import type { Receipt } from "./replayTarget";
import { verificationReport } from "./verification";
import { qaMarkdown, type Turn } from "./demoCases";
import { statusLabel, type Status } from "./triage";

// Team export: the imported snapshot, this organization's receipt and the
// questions asked in this browser session. Never includes demo state.
type Triage = {
  status: Status;
  owner: { name: string } | null;
  history: {
    at: number;
    kind: "owner" | "status";
    by: string;
    from: string | null;
    to: string | null;
  }[];
} | null;
export function teamReport(
  d: Incident,
  result: Receipt | null,
  turns: Turn[],
  triage: Triage = null,
) {
  return (
    [
      "# " + d.id + " — " + d.title,
      "Sentry issue snapshot · latest event · Team workspace",
      triage
        ? "Status " +
          statusLabel[triage.status] +
          " · Owner " +
          (triage.owner?.name ?? "Unassigned")
        : "",
      triage?.history.length
        ? "## Triage history\n\n" +
          triage.history
            .map(
              (h) =>
                "- " +
                new Date(h.at).toISOString() +
                " · " +
                h.by +
                " · " +
                (h.kind === "status"
                  ? "status " +
                    statusLabel[(h.from ?? "open") as Status] +
                    " → " +
                    statusLabel[(h.to ?? "open") as Status]
                  : "owner " +
                    (h.from ?? "Unassigned") +
                    " → " +
                    (h.to ?? "Unassigned")),
            )
            .join("\n")
        : "",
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
          "- " +
          e.time +
          " UTC · " +
          e.title +
          " — " +
          e.summary +
          "\n  " +
          e.detail,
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
