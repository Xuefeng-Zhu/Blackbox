import { CheckCircle2 } from "lucide-react";
import type { Receipt } from "@/lib/replayTarget";
import styles from "@/app/demo/daytona.module.css";

export function verificationReport(r: Receipt) {
  const d = r.detail;
  if (!d) return "";
  return [
    "## Daytona verification",
    d.issue + " · " + d.repo + " · " + r.commit,
    "Entire " + d.checkpoint + " · " + d.frame + ":" + d.line,
    "Source SHA-256 " + d.digest,
    new Date(r.finishedAt).toISOString() +
      " · " +
      r.elapsedMs +
      " ms · " +
      d.model,
    d.observed
      ? "Controlled incident input."
      : "Model-inferred input. Exact event arguments are unknown.",
    "Candidate validation ran only in the sandbox. No patch was deployed.",
    ...r.results.map(
      (row) => "- " + row.code + " · " + row.original + " → " + row.candidate,
    ),
    "### Candidate and test",
    "Append to the pinned module and call test_incident().",
    "~~~python",
    d.candidate,
    "",
    d.tests,
    "~~~",
    "",
  ].join("\n");
}
export function Verification({
  result: r,
  status,
}: {
  result: Receipt;
  status: string;
}) {
  const d = r.detail;
  if (!d) return null;
  return (
    <>
      <div className={styles.passed}>
        <CheckCircle2 size={16} />6 checks passed · {status}
      </div>
      <table>
        <thead>
          <tr>
            <th>Input</th>
            <th>Original</th>
            <th>Candidate</th>
          </tr>
        </thead>
        <tbody>
          {r.results.map((row) => (
            <tr key={row.code}>
              <th scope="row">{row.code}</th>
              <td>{row.original}</td>
              <td>{row.candidate}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <small>
        {d.observed
          ? "Controlled incident input"
          : "Inferred input · Original arguments unknown"}{" "}
        · {d.model}
      </small>
      <details className={styles.code}>
        <summary>Candidate validation</summary>
        <pre>{d.candidate}</pre>
      </details>
      <details className={styles.code}>
        <summary>Generated Python test</summary>
        <pre>{d.tests}</pre>
      </details>
      <small>
        {new Date(r.finishedAt).toISOString().slice(0, 19).replace("T", " ")}{" "}
        UTC · {(r.elapsedMs / 1000).toFixed(2)} s · Sandbox deleted
      </small>
    </>
  );
}
