import type { Receipt } from "./replayTarget";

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
      runtime: "Node.js with source maps, then a Next.js route handler",
      testLabel: "Generated TypeScript test",
      // The generated test already defines the checked wrapper.
      includesCandidate: true,
      usage:
        "Save the pinned original module as " +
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
    usage: "Append to the pinned module and call test_incident().",
  };
}

export function verificationReport(r: Receipt) {
  const d = r.detail;
  if (!d) return "";
  const kind = verificationKind(r);
  return [
    "## Daytona verification · " + kind.language,
    d.issue + " · " + d.repo + " · " + r.commit,
    "Entire " + (d.checkpoint || "none") + " · " + d.frame + ":" + d.line,
    "Source SHA-256 " + d.digest,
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
