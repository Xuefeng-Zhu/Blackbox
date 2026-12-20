"use client";

import { useEffect, useState } from "react";
import { ConvexHttpClient } from "convex/browser";
import { ConvexError } from "convex/values";
import type { FunctionReturnType } from "convex/server";
import { CheckCircle2, Play } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { checkpoint, event, sourceLink } from "@/lib/publicRun";
import styles from "./daytona.module.css";

const url = process.env.NEXT_PUBLIC_CONVEX_URL;
type Result = FunctionReturnType<typeof api.daytona.replay>;

export function useDaytona(active: boolean) {
  const [run, setRun] = useState<Result>();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");
  useEffect(() => {
    if (!active || !url || pending || run) return;
    let current = true;
    new ConvexHttpClient(url, { logger: false })
      .query(api.replays.latest, {})
      .then((result) => {
        if (current && result) setRun({ result, cached: true });
      })
      .catch(() => {}); // The recorded comparison also works offline.
    return () => {
      current = false;
    };
  }, [active, pending, run]);

  async function replay() {
    if (pending) return;
    setPending(true);
    setFailure("");
    try {
      if (!url) throw Error();
      const response = await new ConvexHttpClient(url, {
        logger: false,
      }).action(api.daytona.replay, {});
      setRun(response);
      return response;
    } catch (e) {
      setFailure(
        e instanceof ConvexError && typeof e.data === "string"
          ? e.data
          : "Sandbox unavailable. Try again later.",
      );
    } finally {
      setPending(false);
    }
  }

  const result = run?.result;
  const report = result
    ? [
        "\n\n## Daytona sandbox verification",
        `Revision \`${result.commit}\` · ${new Date(result.finishedAt).toISOString()} · ${result.elapsedMs} ms`,
        "A candidate checkout wrapper catches UnknownCouponError and asks for another code. Sandbox only. No patch was deployed.",
        "",
        "| Coupon on $12.00 | Original | Candidate |",
        "| --- | --- | --- |",
        ...result.results.map(
          (r) => `| ${r.code} | ${r.original} | ${r.candidate} |`,
        ),
        "",
      ].join("\n")
    : "";
  return { run, pending, failure, replay, report };
}

export function Daytona({
  run,
  pending,
  failure,
  replay,
}: ReturnType<typeof useDaytona>) {
  const result = run?.result;
  return (
    <section className={styles.card} aria-label="Daytona sandbox">
      <div className={styles.header}>
        <h3>Test a checkout fix</h3>
        <button disabled={pending} onClick={replay}>
          <Play size={14} fill="currentColor" />
          {pending ? "Running…" : "Run in Daytona"}
        </button>
      </div>
      <p>
        Run the{" "}
        <a href={sourceLink(event.frame)} target="_blank" rel="noreferrer">
          original Python code
        </a>{" "}
        at <code>{checkpoint.commit.slice(0, 8)}</code> alongside a checkout
        handler that catches the error and asks for another code. No changes are
        deployed.
      </p>
      <div role="status">
        {pending && <p>Checking three coupons in an isolated sandbox…</p>}
        {failure && <p className={styles.failure}>{failure}</p>}
        {result && !pending && (
          <>
            <div className={styles.passed}>
              <CheckCircle2 size={16} />
              {result.results.length * 2} checks passed ·{" "}
              {failure
                ? "Previous run"
                : run.cached
                  ? "Shared result"
                  : "New run"}
            </div>
            <table>
              <thead>
                <tr>
                  <th>$12 order</th>
                  <th>Original</th>
                  <th>Candidate</th>
                </tr>
              </thead>
              <tbody>
                {result.results.map((r) => (
                  <tr key={r.code}>
                    <th scope="row">{r.code}</th>
                    <td>{r.original}</td>
                    <td>{r.candidate}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <small>
              {new Date(result.finishedAt)
                .toISOString()
                .slice(0, 19)
                .replace("T", " ")}{" "}
              UTC · {(result.elapsedMs / 1000).toFixed(2)} s · Sandbox deleted
            </small>
          </>
        )}
      </div>
      <small>
        Visitors share results for 10 minutes. Only the fixed test cases run.
      </small>
    </section>
  );
}
