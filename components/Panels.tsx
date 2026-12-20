"use client";
import { useState, type ReactNode } from "react";
import {
  ChevronDown,
  FlaskConical,
  GitBranch,
  Rocket,
  Server,
} from "lucide-react";
import { before, clock, demo, total, type Incident } from "@/lib/incident";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

// Card with a title row (heading + summary on the right).
export function PanelCard({
  title,
  aside,
  className,
  children,
  label,
}: {
  title: ReactNode;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
  label?: string;
}) {
  return (
    <Card
      role="region"
      aria-label={label}
      className={cn("px-[22px] py-5 max-[650px]:p-4", className)}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="bb-h2">{title}</h2>
        {aside && (
          <span className="text-sm text-foreground/75 max-[650px]:text-xs [&_b]:text-foreground">
            {aside}
          </span>
        )}
      </div>
      {children}
    </Card>
  );
}

export function Chart({
  data: d,
  step,
}: {
  data: Incident;
  step: number | null;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const sample = d === demo;
  const counts = d.counts;
  const max = Math.max(4, Math.ceil(Math.max(...counts) / 4 / 5) * 20);
  const showDeploy = sample && (step === null || step >= 2);
  const stop =
    step === null
      ? counts.length
      : sample && step < 3
        ? before.length
        : counts.length;
  const current = counts.slice(0, stop);
  return (
    <PanelCard
      title="Error volume"
      label="Error volume"
      className="bb-chart"
      aside={
        <>
          Total <b>{total(current)}</b> events
        </>
      }
    >
      {counts.length ? (
        <div className="bb-plot">
          <div className="bb-units">Events</div>
          {[0, 1, 2, 3, 4].map((n) => (
            <div key={n} className="bb-tick" style={{ bottom: n * 25 + "%" }}>
              <span>{(max * n) / 4}</span>
            </div>
          ))}
          <div className="bb-bars" onMouseLeave={() => setHover(null)}>
            {counts.map((value, i) => (
              <div className="bb-bar" key={i} onMouseEnter={() => setHover(i)}>
                <i
                  style={{
                    height: i < stop ? (value / max) * 100 + "%" : 0,
                    opacity: i >= stop || value === 0 ? 0 : 1,
                  }}
                />
                {i % Math.ceil(counts.length / 10) === 0 && (
                  <span className="bb-xlabel">
                    {clock(d.times[i]).slice(0, 5)}
                  </span>
                )}
              </div>
            ))}
          </div>
          {showDeploy && (
            <div className="bb-deploy">
              <span>Deploy</span>
            </div>
          )}
          {hover !== null && hover < stop && (
            <div
              className="bb-tooltip"
              style={{
                left:
                  Math.min(86, Math.max(14, (hover / counts.length) * 100)) +
                  "%",
              }}
            >
              {clock(d.times[hover])} · {counts[hover]} events
            </div>
          )}
          <div className="bb-axis">Time (UTC)</div>
        </div>
      ) : (
        <p className="mt-3 text-sm">
          No hourly counts returned for this issue.
        </p>
      )}
    </PanelCard>
  );
}

const icons = {
  agent: Server,
  commit: GitBranch,
  deploy: Rocket,
  verify: FlaskConical,
  error: () => (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="m3 16-2 4h5a5 5 0 0 0-2-4l2-3.5a9 9 0 0 1 4 7.5h4a13 13 0 0 0-6-11l3-5a1 1 0 0 1 2 0l9 16h-4A17 17 0 0 0 9 6.5" />
    </svg>
  ),
};
// Tile colours per entry kind: agent/deploy orange, commit/error purple.
const tiles: Record<keyof typeof icons, string> = {
  agent: "bg-status-open-soft text-[#ba3e0b]",
  deploy: "bg-status-open-soft text-[#ba3e0b]",
  commit: "bg-[#f0e6ff] text-[#662699]",
  error: "bg-[#f0e6ff] text-[#662699]",
  verify: "bg-success-soft text-success",
};
type TimelineEntry = {
  time: string;
  title: string;
  summary: string;
  detail: string;
  kind: keyof typeof icons;
};
const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  });
// Entry time as the evidence gives it: a full UTC timestamp (short date plus
// clock, so entries on different days read in order), a public date only, a
// bare UTC clock time, or "—" when no source records when it happened
// (never a made-up time).
function EntryTime({ time }: { time: string }) {
  const parsed = Number.isFinite(Date.parse(time));
  if (parsed && /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(time))
    return (
      <time className="bb-entry-time stamp" dateTime={time}>
        <span>{shortDate(time)}</span>
        <span className="bb-entry-sep" aria-hidden>
          {" · "}
        </span>
        <span>{clock(time)} UTC</span>
      </time>
    );
  if (parsed && /^\d{4}-\d\d-\d\d$/.test(time))
    return (
      <time className="bb-entry-time" dateTime={time}>
        {shortDate(time)}
      </time>
    );
  if (/^\d\d:\d\d(:\d\d)?$/.test(time))
    return (
      <time className="bb-entry-time" dateTime={time}>
        {time} UTC
      </time>
    );
  if (!time.trim() || time === "—")
    return (
      <span
        className="bb-entry-time missing"
        title="No source records when this happened"
      >
        Time unknown
      </span>
    );
  return <span className="bb-entry-time">{time}</span>;
}
export function Timeline({
  events,
  step,
}: {
  events: TimelineEntry[];
  step: number | null;
}) {
  const [expanded, expand] = useState<number | null>(null);
  return (
    <PanelCard
      title="Incident timeline"
      label="Incident timeline"
      className="pb-1.5"
      aside={
        step !== null && (
          <span aria-live="polite">
            Replay · {step + 1} / {events.length}
          </span>
        )
      }
    >
      <div className="bb-entries">
        {events.map((e, i) => {
          const Icon = icons[e.kind],
            open = (step ?? expanded) === i;
          return (
            <Collapsible
              key={e.kind}
              open={open}
              onOpenChange={(o) => expand(o ? i : null)}
              disabled={step !== null}
              className={cn(
                "bb-entry",
                i === (step ?? expanded ?? 0) && "active",
                step !== null && step < i && "future",
              )}
            >
              <CollapsibleTrigger className="bb-entry-button">
                <span className={cn("bb-tile", tiles[e.kind])}>
                  <Icon size={20} aria-hidden />
                </span>
                <EntryTime time={e.time} />
                <span className="bb-entry-text">
                  <b>{e.title}</b>
                  <span>{e.summary}</span>
                </span>
                <ChevronDown
                  size={16}
                  aria-hidden
                  className={cn(
                    "bb-entry-chevron transition-transform",
                    open && "rotate-180",
                  )}
                />
              </CollapsibleTrigger>
              <CollapsibleContent className="bb-entry-detail">
                {e.detail}
              </CollapsibleContent>
            </Collapsible>
          );
        })}
      </div>
    </PanelCard>
  );
}
