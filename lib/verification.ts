import { clockKey, type Receipt } from "./replayTarget";

// Facts about a verified BB-CLOCK receipt, matching what the enforced harness
// requires before a receipt is stored. Null means no success may be claimed.
export function clockHarness(r: Receipt | null | undefined) {
  const d = r?.detail;
  const [incident, a, b] = r?.results ?? [];
  if (
    !r ||
    !d ||
    d.key !== clockKey ||
    d.issue !== "BB-CLOCK" ||
    d.method !== "clock" ||
    d.digest ||
    r.results.length !== 3 ||
    incident.original !== "RangeError L205" ||
    incident.candidate !== "—" ||
    a.original !== "00:00:00" ||
    a.candidate !== "00:00:00" ||
    b.original !== "14:32:11" ||
    b.candidate !== "14:32:11"
  )
    return null;
  return {
    checksPassed: 12,
    nodeChecks: 6,
    nextRouteChecks: 6,
    incidentHttp: "500 → 200",
    incident: "RangeError at display.ts:205 → —",
    controlsUnchanged: ["00:00:00", "14:32:11"],
  };
}
// The BB-CLOCK extract is private, so its receipt cannot be rerun locally.
const privateExtract = (r: Receipt) =>
  r.detail?.issue === "BB-CLOCK" && !r.detail.digest;

// Describe what the sandbox actually checked. Python runs each case once
// against the original and the candidate. TypeScript repeats the same six
// comparisons through a Next.js route handler and requires identical results.
export function verificationKind(r: Receipt) {
  const frame = r.detail?.frame ?? "";
  const runs = r.results.length * 2;
  if (/\.tsx?$/.test(frame)) {
    const subject = frame.endsWith(".tsx") ? "subject.tsx" : "subject.ts";
    return {
      language: "TypeScript" as const,
      fence: "ts",
      checks: runs * 2,
      summary: `${runs * 2} checks passed · ${runs} in Node.js, ${runs} through a Next.js route`,
      runtime:
        "Node.js with source maps, then a Next.js route handler (incident HTTP 500 → 200)",
      testLabel: "Generated TypeScript test",
      // The generated test already defines the checked wrapper.
      includesCandidate: true,
      private: privateExtract(r),
      usage: privateExtract(r)
        ? "The original extract is private and not included. To rerun, use Generate and test in Blackbox. The generated test below is for review only."
        : "Save the pinned original module as " +
          subject +
          ". Save the test below as a separate ES module beside it; it already contains the candidate. Run it with TypeScript support and source maps enabled so the original frame and line can be checked. Daytona also served both versions from a Next.js route handler and required identical outcomes.",
    };
  }
  return {
    language: "Python" as const,
    fence: "python",
    checks: runs,
    summary: `${runs} checks passed · Python`,
    runtime: "Python 3 in isolated mode",
    testLabel: "Generated Python test",
    includesCandidate: false,
    private: false,
    usage: "Append to the pinned module and call test_incident().",
  };
}

// One line per receipt. Joins clauses without doubled punctuation.
export function resultSummary(
  rows: { original: string; candidate: string }[],
  cached: boolean,
) {
  const clause = (s = "") => s.trim().replace(/[.!?。]+$/, "");
  return [
    clause(rows[0]?.original) + " → " + clause(rows[0]?.candidate),
    "Controls unchanged: " +
      rows
        .slice(1)
        .map((r) => clause(r.candidate))
        .join(", "),
    cached ? "Shared result" : "New run",
  ]
    .map((s) => s + ".")
    .join(" ");
}

export function verificationReport(r: Receipt) {
  const d = r.detail;
  if (!d) return "";
  const kind = verificationKind(r);
  return [
    "## Daytona verification · " + kind.language,
    // Pinned public extracts carry placeholder provenance and no digest.
    d.digest
      ? d.issue + " · " + d.repo + " · " + r.commit
      : d.issue + " · " + d.repo + " · Reviewed Git extract",
    (d.checkpoint ? "Entire " + d.checkpoint : "No Entire checkpoint") +
      " · " +
      d.frame +
      ":" +
      d.line,
    ...(d.digest ? ["Source SHA-256 " + d.digest] : []),
    new Date(r.finishedAt).toISOString() +
      " · " +
      r.elapsedMs +
      " ms · " +
      d.model,
    kind.summary + " · " + kind.runtime + " · Network blocked.",
    d.observed
      ? "Controlled incident input."
      : "Model-inferred input. Exact event arguments are unknown.",
    "Candidate validation ran only in the sandbox. No patch was deployed.",
    ...r.results.map(
      (row) => "- " + row.code + " · " + row.original + " → " + row.candidate,
    ),
    "### Candidate and test",
    kind.usage,
    "~~~" + kind.fence,
    ...(kind.includesCandidate ? [] : [d.candidate, ""]),
    d.tests,
    "~~~",
    "",
  ].join("\n");
}
