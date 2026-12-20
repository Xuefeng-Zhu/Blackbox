"use client";
import { useState, type ReactNode } from "react";
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleAlert,
} from "lucide-react";
import type { Receipt } from "@/lib/replayTarget";
import { clockHarness, verificationKind } from "@/lib/verification";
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
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import styles from "@/app/demo/daytona.module.css";
import evidence from "@/app/demo/evidence.module.css";
export { verificationReport } from "@/lib/verification";

type Row = Receipt["results"][number];
type Run = { result: Receipt; cached: boolean } | undefined;

// A generated file in the receipt, collapsed by default.
function CodeBlock({
  summary,
  note,
  code,
}: {
  summary: string;
  note?: string;
  code: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="mt-2.5 border-t pt-2.5"
    >
      <CollapsibleTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="-ml-2 h-auto min-h-8 whitespace-normal text-left text-sm font-semibold"
        >
          <ChevronDown
            aria-hidden
            data-icon="inline-start"
            className={cn("transition-transform", open && "rotate-180")}
          />
          {summary}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        {note && <small className="bb-note mt-1 block">{note}</small>}
        <pre className="my-2.5 whitespace-pre-wrap rounded-lg bg-[#191a1e] p-3.5 font-mono text-xs leading-[1.7] text-white [overflow-wrap:anywhere]">
          {code}
        </pre>
      </CollapsibleContent>
    </Collapsible>
  );
}

const finished = (r: Receipt) =>
  new Date(r.finishedAt).toISOString().slice(0, 19).replace("T", " ") + " UTC";
const elapsed = (r: Receipt) => (r.elapsedMs / 1000).toFixed(2) + " s";
const controlsLabel = (n: number, same: boolean) =>
  same ? n + (n === 1 ? " control" : " controls") + " unchanged" : "Controls";

// Case-specific wording supplied by the caller (Demo Details only). Raw
// outcomes are always shown as returned; these only label them.
export type RowContext = {
  // Names the incident input when its code is the generic "Incident".
  incident?: ReactNode;
  // Shown under a candidate that is exactly "—" (a displayed em dash).
  dash?: ReactNode;
  // Describes the control values, e.g. their unit.
  controls?: ReactNode;
};
// Original | candidate for every input. convex/daytona.ts puts the incident
// first; it accepts a control only when both versions return the same value.
// `http` is passed only for a verified BB-CLOCK receipt (clockHarness).
export function ReceiptRows({
  rows,
  className,
  context,
  http,
}: {
  rows: Row[];
  className?: string;
  context?: RowContext;
  http?: string;
}) {
  const [incident, ...controls] = rows;
  if (!incident) return null;
  const same = controls.every((r) => r.original === r.candidate);
  return (
    <div className={cn(styles.rows, "text-sm", className)}>
      <div className="rounded-lg border p-3">
        <h3 className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 font-semibold">
          Incident input
          {incident.code !== "Incident" ? (
            <code className="min-w-0 text-[13px] font-medium [overflow-wrap:anywhere]">
              {incident.code}
            </code>
          ) : (
            context?.incident && (
              <span className="min-w-0 font-normal text-foreground/80 [overflow-wrap:anywhere]">
                {context.incident}
              </span>
            )
          )}
        </h3>
        <dl className={cn(styles.pair, "mt-2")}>
          <div className="min-w-0 rounded-md bg-status-open-soft px-3 py-2 text-status-open">
            <dt className="text-xs font-semibold">Original</dt>
            <dd className="mt-0.5 font-mono text-[13px] font-semibold leading-snug [overflow-wrap:anywhere]">
              {incident.original}
            </dd>
          </div>
          <div className="min-w-0 rounded-md bg-success-soft px-3 py-2 text-success">
            <dt className="text-xs font-semibold">Candidate</dt>
            <dd className="mt-0.5 font-mono text-[13px] font-semibold leading-snug [overflow-wrap:anywhere]">
              {incident.candidate}
            </dd>
            {incident.candidate === "—" && context?.dash && (
              <dd className="mt-1 text-xs leading-snug">{context.dash}</dd>
            )}
          </div>
        </dl>
        {http && (
          <p className="mt-2 text-[13px] font-semibold text-success">
            Next.js route: HTTP {http}
          </p>
        )}
      </div>
      {controls.length > 0 && (
        <div className="mt-3">
          <h3 className="font-semibold">
            {controlsLabel(controls.length, same)}
          </h3>
          {context?.controls && (
            <p className="mt-0.5 text-[13px] text-foreground/75">
              {context.controls}
            </p>
          )}
          <ul className="mt-1.5 divide-y rounded-lg border">
            {controls.map((row, i) => (
              <li
                key={i + row.code}
                className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-3 py-2"
              >
                <code className="min-w-0 text-[13px] [overflow-wrap:anywhere]">
                  {row.code}
                </code>
                <span className="flex min-w-0 flex-wrap items-baseline justify-end gap-x-2 gap-y-0.5 font-mono text-[13px] font-semibold [overflow-wrap:anywhere]">
                  {row.original === row.candidate ? (
                    <>
                      <span className="sr-only">Original and candidate: </span>
                      <span className="min-w-0">{row.candidate}</span>
                      <span className="inline-flex items-center gap-1 font-sans text-xs text-success">
                        <Check size={14} aria-hidden /> Unchanged
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="sr-only">Original: </span>
                      <span className="min-w-0">{row.original}</span>
                      <span aria-hidden>→</span>
                      <span className="sr-only">, candidate: </span>
                      <span className="min-w-0">{row.candidate}</span>
                      <span className="font-sans text-xs text-destructive">
                        Changed
                      </span>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// Receipt body for the Team sandbox card and the guided demo pages.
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
      <div className="mb-2.5 mt-4 flex items-start gap-2 text-sm font-semibold text-success">
        <CheckCircle2 size={16} aria-hidden className="mt-0.5 shrink-0" />
        <span className="min-w-0">
          {kind.summary} · {status}
        </span>
      </div>
      <ReceiptRows rows={r.results} />
      <small className="bb-note mt-2.5 block">
        {d.observed
          ? "Controlled incident input"
          : "Inferred input · Original arguments unknown"}{" "}
        · {kind.language} · {d.model}
      </small>
      <CodeBlock
        summary={"Candidate validation · " + kind.language}
        code={d.candidate}
      />
      <CodeBlock
        summary={kind.testLabel}
        note={kind.private ? kind.usage : undefined}
        code={d.tests}
      />
      <small className="bb-note mt-2.5 block">
        {finished(r)} · {elapsed(r)} · {kind.runtime} · Sandbox deleted
      </small>
    </>
  );
}

// The backend's offline fallback names the sandbox vendor; the Demo tab
// states the same fact in functional terms. Other messages pass through
// (vendor names replaced). Team and the guided pages show the original.
export const offlineFallback =
  "Daytona is offline. The recorded results are still available.";
export const neutralFailure = (failure: string, previous: boolean) =>
  failure === offlineFallback
    ? "The sandbox is offline." +
      (previous
        ? " The previous result is shown below."
        : " The recorded inputs remain in the Inputs tab.")
    : failure
        .replace(/^Daytona\b/, "The sandbox")
        .replace(/\bDaytona\b/g, "the sandbox");
// Demo sandbox card: the actual result first, then the method and generated
// code, open by default (collapsible; the choice lasts while the case is
// shown, since the tab panels stay mounted). Generate and test lives in the
// Investigation panel only.
export function VerificationCard({
  run,
  pending,
  failure,
  engine,
  target,
  method,
  note,
  context,
}: {
  run: Run;
  pending: boolean;
  failure: string;
  engine: string;
  target: { repo: string; frame: string; line: number; href?: string };
  method: ReactNode;
  note: string;
  context?: RowContext;
}) {
  // A receipt without detail is never shown as a pass.
  const r = !pending && run?.result.detail ? run.result : undefined;
  const d = r?.detail;
  const kind = r ? verificationKind(r) : null;
  // HTTP 500 → 200 is claimed only for a verified BB-CLOCK receipt.
  const http = clockHarness(r)?.incidentHttp;
  const status = failure
    ? "Previous run"
    : run?.cached
      ? "Shared result"
      : "New run";
  const title = pending
    ? "Verifying in the sandbox…"
    : r
      ? "Sandbox checks passed"
      : failure
        ? "No verified run"
        : "No sandbox run yet";
  return (
    <Card
      id="ev-daytona"
      role="region"
      aria-label="Sandbox verification"
      className="scroll-mt-4 [overflow-wrap:anywhere]"
    >
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-x-3 gap-y-2 space-y-0">
        <div className="min-w-0">
          <CardDescription className="bb-eyebrow">
            Isolated sandbox · {engine}
          </CardDescription>
          <CardTitle asChild>
            <h2>{title}</h2>
          </CardTitle>
        </div>
        {r && <Badge variant="muted">{status}</Badge>}
      </CardHeader>
      <CardContent className={cn("pt-1", evidence.cols)}>
        <div role="status" className="min-w-0 text-sm">
          {pending && (
            <p>
              Checking the source, generating a test and running three inputs in
              the sandbox…
            </p>
          )}
          {failure && (
            <p className="flex items-start gap-1.5 text-destructive">
              <CircleAlert size={16} aria-hidden className="mt-0.5 shrink-0" />
              <span className="min-w-0">
                {r ? "Latest attempt: " : ""}
                {neutralFailure(failure, !!r)}
              </span>
            </p>
          )}
          {!run && !pending && !failure && (
            <p className="text-foreground/80">
              No result for this case yet. Use Generate and test in the
              Investigation panel to compare the original and a candidate on
              three inputs.
            </p>
          )}
          {r && kind && (
            <>
              <p
                className={cn(
                  "flex items-start gap-1.5 font-semibold text-success",
                  failure && "mt-2",
                )}
              >
                <CheckCircle2
                  size={16}
                  aria-hidden
                  className="mt-0.5 shrink-0"
                />
                <span className="min-w-0">{kind.summary}</span>
              </p>
              <p className="mt-1 text-[13px] text-foreground/75">
                {finished(r)} · {elapsed(r)} · Sandbox deleted ·{" "}
                <b className="font-semibold text-foreground">
                  No change deployed
                </b>
              </p>
              <ReceiptRows
                rows={r.results}
                className="mt-3.5"
                context={context}
                http={http}
              />
            </>
          )}
        </div>
        <div className="min-w-0">
          <Collapsible defaultOpen className="rounded-lg border px-3 py-1.5">
            <CollapsibleTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="group -ml-2 h-auto min-h-8 whitespace-normal text-left text-sm font-semibold"
              >
                <ChevronRight
                  aria-hidden
                  data-icon="inline-start"
                  className="transition-transform group-data-[state=open]:rotate-90"
                />
                {d ? "Method and generated code" : "How the sandbox test works"}
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="pb-1.5 text-sm leading-relaxed [&_a]:underline [&_a]:underline-offset-2">
              <p className="mt-1.5">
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
              <p className="mt-2">{method}</p>
              {r && d && kind && (
                <>
                  <p className="bb-note mt-2">
                    {d.observed
                      ? "Controlled incident input"
                      : "Inferred input · Original arguments unknown"}{" "}
                    ·{" "}
                    {http
                      ? kind.runtime
                      : kind.runtime.replace(/ \(incident HTTP [^)]*\)/, "")}
                  </p>
                  <CodeBlock
                    summary={"Candidate validation · " + kind.language}
                    code={d.candidate}
                  />
                  <CodeBlock
                    summary={kind.testLabel}
                    note={kind.private ? kind.usage : undefined}
                    code={d.tests}
                  />
                </>
              )}
            </CollapsibleContent>
          </Collapsible>
          <p className="bb-note mt-2.5">{note}</p>
        </div>
      </CardContent>
    </Card>
  );
}

// Recorded or known inputs, shown in full (the Inputs tab).
export function InputsCard({
  id,
  source,
  title,
  rows,
  note,
}: {
  id: string;
  source: string;
  title: string;
  rows: { key: string; label: ReactNode; outcome: string; incident: boolean }[];
  note: string;
}) {
  return (
    <Card
      id={id}
      role="region"
      aria-label={title}
      className="scroll-mt-4 [overflow-wrap:anywhere]"
    >
      <CardHeader className="space-y-0">
        <CardDescription className="bb-eyebrow">{source}</CardDescription>
        <CardTitle asChild>
          <h2>{title}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className={cn("pt-3", evidence.cols)}>
        <ul className="min-w-0 divide-y border-y text-sm">
          {rows.map((row) => (
            <li
              key={row.key}
              className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5"
            >
              <div className="min-w-0 font-medium">{row.label}</div>
              <span
                className={cn(
                  "min-w-0 font-mono text-[13px] font-semibold",
                  row.incident && "text-status-open",
                )}
              >
                {row.outcome}
                {row.incident && <span className="sr-only"> (incident)</span>}
              </span>
            </li>
          ))}
        </ul>
        <p className="bb-note min-w-0 leading-relaxed">{note}</p>
      </CardContent>
    </Card>
  );
}
