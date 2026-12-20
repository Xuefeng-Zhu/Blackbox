"use client";
import type { ReactNode } from "react";
import {
  Calendar,
  Download,
  FlaskConical,
  GitCommitHorizontal,
  Link2,
  Server,
  TriangleAlert,
} from "lucide-react";
import type { Receipt } from "@/lib/replayTarget";
import { Verification } from "./Verification";
import styles from "@/app/demo/daytona.module.css";

// Luna citations scroll to the evidence card they name.
// The legacy demo maps citations to step numbers, so [Inputs] and [Daytona]
// share one. The workspace resolves them by name instead.
const anchors: Record<string, string> = {
  "[Sentry]": "ev-sentry",
  "[Entire]": "ev-entire",
  "[AssemblyAI]": "luna-qa",
  "[Inputs]": "ev-inputs",
  "[Daytona]": "ev-daytona",
};
const byStep = ["ev-sentry", "ev-entire", "luna-qa", "ev-inputs", "ev-daytona"];
export function goToEvidence(n: number, citation?: string) {
  const id = (citation && anchors[citation]) || byStep[n] || "";
  // Team cases have no inputs card; fall back to the sandbox receipt.
  (
    document.getElementById(id) ?? document.getElementById("ev-daytona")
  )?.scrollIntoView({ behavior: "smooth", block: "start" });
}

export const utcDate = (time: string) =>
  Number.isFinite(Date.parse(time))
    ? new Date(time).toLocaleDateString("en-US", {
        timeZone: "UTC",
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "Unknown date";
export const utcStamp = (time: string) =>
  Number.isFinite(Date.parse(time))
    ? utcDate(time) +
      " · " +
      new Date(time).toISOString().slice(11, 19) +
      " UTC"
    : "Unknown time";

export function CaseHeader({
  issue,
  time,
  title,
  badges,
  summary,
  meta,
  actions,
}: {
  issue: string;
  time: string;
  title: string;
  badges: { label: string; tone?: "green" | "gray" }[];
  summary: ReactNode;
  meta: { service: string; environment: string; release: string };
  actions: ReactNode;
}) {
  return (
    <div className="ws-head">
      <div className="ws-id">
        <span aria-hidden /> {issue} <b>/</b> {utcDate(time).toUpperCase()}
      </div>
      <div className="ws-title">
        <div className="name">
          <h1>{title}</h1>
          {badges.map((b) => (
            <span key={b.label} className={"badge " + (b.tone ?? "")}>
              {b.label}
            </span>
          ))}
        </div>
        <div className="actions">{actions}</div>
      </div>
      <p className="ws-summary">{summary}</p>
      <div className="meta">
        <span>
          <Server />
          {meta.service}
        </span>
        <span>
          <TriangleAlert />
          {meta.environment}
        </span>
        <span>
          <Calendar />
          {utcStamp(time)}
        </span>
        <span title={meta.release}>
          <GitCommitHorizontal />
          <code>{shortRelease(meta.release)}</code>
        </span>
      </div>
    </div>
  );
}
export function shortRelease(release: string) {
  return release.replace(/\b([a-f0-9]{8})[a-f0-9]{32,56}\b/i, "$1");
}

export function ExportButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="btn" onClick={onClick}>
      <Download />
      Export Markdown
    </button>
  );
}
export function ShareButton({
  path,
  notify,
}: {
  path: string;
  notify: (s: string) => void;
}) {
  return (
    <button
      className="btn"
      onClick={() => {
        const link = new URL(path, location.origin).href;
        navigator.clipboard
          .writeText(link)
          .then(() => notify("Share link copied: " + link))
          .catch(() => notify("Copy this share link: " + link));
      }}
    >
      <Link2 />
      Share
    </button>
  );
}

export function Card({
  id,
  title,
  source,
  children,
  aside,
}: {
  id?: string;
  title: string;
  source: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <section id={id} className="ws-card" aria-label={title}>
      <div className="ws-card-head">
        <div>
          <small>{source}</small>
          <h2>{title}</h2>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export type Milestone = {
  at?: string;
  source: string;
  title: string;
  detail: string;
};
export function EvidenceTimeline({ items }: { items: Milestone[] }) {
  return (
    <ol className="ws-timeline">
      {items.map((m) => (
        <li key={m.source + m.title}>
          <span className={"ws-dot " + m.source.toLowerCase()} aria-hidden />
          <div>
            <small>
              {m.source} · {m.at ? utcStamp(m.at) : "Time not recorded"}
            </small>
            <b>{m.title}</b>
            <span>{m.detail}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}

type Run = { result: Receipt; cached: boolean } | undefined;
export function SandboxCard({
  run,
  pending,
  failure,
  replay,
  target,
  intro,
  note,
  problem,
  shared,
}: {
  run: Run;
  pending: boolean;
  failure: string;
  replay?: () => unknown;
  target?: { repo: string; frame: string; line: number; href?: string };
  intro: ReactNode;
  note: string;
  problem?: string | null;
  shared: boolean;
}) {
  const language = target
    ? /\.tsx?$/.test(target.frame)
      ? "TypeScript"
      : "Python"
    : null;
  return (
    <section
      id="ev-daytona"
      className={"ws-card " + styles.card}
      aria-label="Daytona verification"
    >
      <div className={styles.header}>
        <div className="ws-card-title">
          <small>GPT-6 Luna + Daytona{language ? " · " + language : ""}</small>
          <h2>Generate and verify a fix</h2>
        </div>
        {replay && (
          <button disabled={pending} onClick={() => void replay()}>
            <FlaskConical size={16} />
            {pending ? "Verifying…" : "Generate and test"}
          </button>
        )}
      </div>
      {target && (
        <p>
          <code>{target.repo}</code> ·{" "}
          {target.href ? (
            <a href={target.href} target="_blank" rel="noreferrer">
              {target.frame} L{target.line}
            </a>
          ) : (
            <>
              {target.frame} L{target.line}
            </>
          )}
        </p>
      )}
      <p>{intro}</p>
      {problem && <p className={styles.failure}>{problem}</p>}
      <div role="status">
        {pending && (
          <p>
            Checking the source, generating a test and running three inputs in
            Daytona…
          </p>
        )}
        {failure && <p className={styles.failure}>{failure}</p>}
        {run && !pending && (
          <Verification
            result={run.result}
            status={
              failure
                ? "Previous run"
                : run.cached
                  ? shared
                    ? "Shared result"
                    : "Previous run"
                  : "New run"
            }
          />
        )}
        {!run && !pending && !failure && (
          <small>No verification in this case yet.</small>
        )}
      </div>
      <small>{note}</small>
    </section>
  );
}
