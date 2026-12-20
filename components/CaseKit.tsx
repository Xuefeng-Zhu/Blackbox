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
import { clock } from "@/lib/incident";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Verification } from "./Verification";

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
// Demo Details shows its evidence in tabs. It listens for this event, selects
// the tab holding the target id and cancels the event; it then scrolls the
// section (tab bar visible) and focuses the target itself.
export const revealEvidence = "bb:reveal-evidence";
export type EvidenceTab = "error" | "changes" | "inputs" | "verification";
export const evidenceTabs: Record<string, EvidenceTab> = {
  "ev-sentry": "error",
  "ev-entire": "changes",
  "ev-inputs": "inputs",
  "ev-daytona": "verification",
};
export function goToEvidence(n: number, citation?: string) {
  const id = (citation && anchors[citation]) || byStep[n] || "";
  const reveal = new CustomEvent(revealEvidence, {
    detail: id,
    cancelable: true,
  });
  if (!window.dispatchEvent(reveal)) return;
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
    ? utcDate(time) + " · " + clock(time) + " UTC"
    : "Unknown time";

// Service / environment / date row under an incident title.
export function MetaRow({
  items,
  className,
}: {
  items: { icon: ReactNode; label: ReactNode; title?: string }[];
  className?: string;
}) {
  return (
    <div className={cn("bb-meta", className)}>
      {items.map((m, i) => (
        <span key={i} title={m.title}>
          {m.icon}
          {m.label}
        </span>
      ))}
    </div>
  );
}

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
    <div className="mt-4 first:mt-0">
      <div className="bb-case-id">
        <span aria-hidden /> {issue} <b>/</b> {utcDate(time).toUpperCase()}
      </div>
      <div className="mt-1.5 flex flex-wrap items-start justify-between gap-x-5 gap-y-3">
        <div className="flex min-w-0 flex-[1_1_320px] flex-wrap items-center gap-x-3 gap-y-1.5">
          <h1 className="bb-title text-[clamp(21px,1.9vw,28px)] leading-[1.22] tracking-[-0.03em] max-[650px]:text-xl">
            {title}
          </h1>
          {badges.map((b) => (
            <Badge
              key={b.label}
              variant={
                b.tone === "green"
                  ? "success"
                  : b.tone === "gray"
                    ? "muted"
                    : "brand"
              }
              className="px-2.5 py-1 text-[13px] font-medium"
            >
              {b.label}
            </Badge>
          ))}
        </div>
        <div className="flex gap-3 max-[650px]:w-full max-[650px]:[&>*]:flex-1">
          {actions}
        </div>
      </div>
      <p className="mt-2 max-w-[78ch] text-sm text-foreground/80">{summary}</p>
      <MetaRow
        className="mb-1 mt-3.5"
        items={[
          { icon: <Server aria-hidden />, label: meta.service },
          { icon: <TriangleAlert aria-hidden />, label: meta.environment },
          { icon: <Calendar aria-hidden />, label: utcStamp(time) },
          {
            icon: <GitCommitHorizontal aria-hidden />,
            label: (
              <code className="text-[12.5px]">
                {shortRelease(meta.release)}
              </code>
            ),
            title: meta.release,
          },
        ]}
      />
    </div>
  );
}
export function shortRelease(release: string) {
  return release.replace(/\b([a-f0-9]{8})[a-f0-9]{32,56}\b/i, "$1");
}

export function ExportButton({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="outline" onClick={onClick}>
      <Download data-icon="inline-start" aria-hidden />
      Export Markdown
    </Button>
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
    <Button
      variant="outline"
      onClick={() => {
        const link = new URL(path, location.origin).href;
        navigator.clipboard
          .writeText(link)
          .then(() => notify("Share link copied: " + link))
          .catch(() => notify("Copy this share link: " + link));
      }}
    >
      <Link2 data-icon="inline-start" aria-hidden />
      Share
    </Button>
  );
}

// Body copy inside evidence cards: compact paragraphs, underlined links.
export const cardProse =
  "[&_a]:underline [&_a]:underline-offset-2 [&_p]:mt-2.5 [&_p]:text-sm [&_p]:leading-relaxed [&_p]:[overflow-wrap:anywhere]";

// One evidence source (Sentry, Entire, inputs…), named for its citation.
export function EvidenceCard({
  id,
  title,
  source,
  children,
  aside,
  className,
}: {
  id?: string;
  title: string;
  source: string;
  children: ReactNode;
  aside?: ReactNode;
  className?: string;
}) {
  return (
    <Card
      id={id}
      role="region"
      aria-label={title}
      className={cn("scroll-mt-4", className)}
    >
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div className="min-w-0">
          <CardDescription className="bb-eyebrow">{source}</CardDescription>
          <CardTitle asChild>
            <h2>{title}</h2>
          </CardTitle>
        </div>
        {aside}
      </CardHeader>
      <CardContent className={cn("pt-1", cardProse)}>{children}</CardContent>
    </Card>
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
    <ol className="mt-3.5 grid w-full min-w-0 grid-cols-[minmax(0,1fr)]">
      {items.map((m, i) => (
        <li
          key={m.source + m.title}
          className="relative min-w-0 pb-4 pl-[26px] max-[650px]:pl-[22px]"
        >
          {i < items.length - 1 && (
            <span
              aria-hidden
              className="absolute bottom-0 left-[5px] top-4 w-px bg-border"
            />
          )}
          <span
            aria-hidden
            className={cn(
              "absolute left-0 top-1 size-[11px] rounded-full bg-[#8a46c2]",
              m.source === "Entire" && "bg-brand",
            )}
          />
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-0.5 [overflow-wrap:anywhere]">
            <small className="font-mono text-[11.5px] text-muted-foreground">
              {m.source} · {m.at ? utcStamp(m.at) : "Time not recorded"}
            </small>
            <b className="font-semibold">{m.title}</b>
            <span className="text-[13.5px] text-foreground/75">{m.detail}</span>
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
    <Card
      id="ev-daytona"
      role="region"
      aria-label="Daytona verification"
      className="scroll-mt-4"
    >
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div className="min-w-0">
          <CardDescription className="bb-eyebrow">
            GPT-6 Luna + Daytona{language ? " · " + language : ""}
          </CardDescription>
          <CardTitle asChild>
            <h2>Generate and verify a fix</h2>
          </CardTitle>
        </div>
        {replay && (
          <Button disabled={pending} onClick={() => void replay()}>
            <FlaskConical
              data-icon="inline-start"
              aria-hidden
              className="text-[#ff8b4b]"
            />
            {pending ? "Verifying…" : "Generate and test"}
          </Button>
        )}
      </CardHeader>
      <CardContent className={cn("pt-1", cardProse)}>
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
        {problem && <p className="text-destructive">{problem}</p>}
        <div role="status">
          {pending && (
            <p>
              Checking the source, generating a test and running three inputs in
              Daytona…
            </p>
          )}
          {failure && <p className="text-destructive">{failure}</p>}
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
            <small className="bb-note mt-2.5 block">
              No verification in this case yet.
            </small>
          )}
        </div>
        <small className="bb-note mt-2.5 block">{note}</small>
      </CardContent>
    </Card>
  );
}
