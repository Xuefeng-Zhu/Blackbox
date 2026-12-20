import { CheckCircle2 } from "lucide-react";
import type { Receipt } from "@/lib/replayTarget";
import { verificationKind } from "@/lib/verification";
import styles from "@/app/demo/daytona.module.css";

export { verificationReport } from "@/lib/verification";
export function Verification({
  result: r,
  status,
}: {
  result: Receipt;
  status: string;
}) {
  const d = r.detail;
  if (!d) return null;
  const kind = verificationKind(r);
  return (
    <>
      <div className={styles.passed}>
        <CheckCircle2 size={16} />
        {kind.summary} · {status}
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
        · {kind.language} · {d.model}
      </small>
      <details className={styles.code}>
        <summary>Candidate validation · {kind.language}</summary>
        <pre>{d.candidate}</pre>
      </details>
      <details className={styles.code}>
        <summary>{kind.testLabel}</summary>
        {kind.private && <small>{kind.usage}</small>}
        <pre>{d.tests}</pre>
      </details>
      <small>
        {new Date(r.finishedAt).toISOString().slice(0, 19).replace("T", " ")}{" "}
        UTC · {(r.elapsedMs / 1000).toFixed(2)} s · {kind.runtime} · Sandbox
        deleted
      </small>
    </>
  );
}
