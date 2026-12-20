import { useState } from "react";
import {
  ChevronDown,
  FlaskConical,
  GitBranch,
  Rocket,
  Server,
} from "lucide-react";
import { before, clock, demo, total, type Incident } from "@/lib/incident";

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
    <section className="chart">
      <div className="row">
        <h2>Error volume</h2>
        <span>
          Total <b>{total(current)}</b> events
        </span>
      </div>
      {counts.length ? (
        <div className="plot">
          <div className="units">Events</div>
          {[0, 1, 2, 3, 4].map((n) => (
            <div key={n} className="tick" style={{ bottom: n * 25 + "%" }}>
              <span>{(max * n) / 4}</span>
            </div>
          ))}
          <div className="bars" onMouseLeave={() => setHover(null)}>
            {counts.map((value, i) => (
              <div className="bar" key={i} onMouseEnter={() => setHover(i)}>
                <i
                  style={{
                    height: i < stop ? (value / max) * 100 + "%" : 0,
                    opacity: i >= stop || value === 0 ? 0 : 1,
                  }}
                />
                {i % Math.ceil(counts.length / 10) === 0 && (
                  <span className="xlabel">
                    {clock(d.times[i]).slice(0, 5)}
                  </span>
                )}
              </div>
            ))}
          </div>
          {showDeploy && (
            <div className="deploy">
              <span>Deploy</span>
            </div>
          )}
          {hover !== null && hover < stop && (
            <div
              className="tooltip"
              style={{
                left:
                  Math.min(86, Math.max(14, (hover / counts.length) * 100)) +
                  "%",
              }}
            >
              {clock(d.times[hover])} · {counts[hover]} events
            </div>
          )}
          <div className="axis">Time (UTC)</div>
        </div>
      ) : (
        <p>No hourly counts returned for this issue.</p>
      )}
    </section>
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
    >
      <path d="m3 16-2 4h5a5 5 0 0 0-2-4l2-3.5a9 9 0 0 1 4 7.5h4a13 13 0 0 0-6-11l3-5a1 1 0 0 1 2 0l9 16h-4A17 17 0 0 0 9 6.5" />
    </svg>
  ),
};
type TimelineEntry = {
  time: string;
  title: string;
  summary: string;
  detail: string;
  kind: keyof typeof icons;
};
export function Timeline({
  events,
  step,
}: {
  events: TimelineEntry[];
  step: number | null;
}) {
  const [expanded, expand] = useState<number | null>(null);
  return (
    <section className="timeline">
      <div className="row">
        <h2>Incident timeline</h2>
        {step !== null && (
          <span aria-live="polite">
            Replay · {step + 1} / {events.length}
          </span>
        )}
      </div>
      {events.map((e, i) => {
        const Icon = icons[e.kind],
          open = (step ?? expanded) === i;
        return (
          <div
            className={
              "entry " +
              (i === (step ?? expanded ?? 0) ? "active " : "") +
              (step !== null && step < i ? "future" : "")
            }
            key={e.kind}
          >
            <button
              aria-expanded={open}
              disabled={step !== null}
              onClick={() => expand(open ? null : i)}
            >
              <span className={"tile " + e.kind}>
                <Icon size={21} />
              </span>
              <time>
                {e.time}
                {/^\d\d:\d\d/.test(e.time) ? " UTC" : ""}
              </time>
              <span className="description">
                <b>{e.title}</b>
                <span>{e.summary}</span>
              </span>
              <ChevronDown size={17} className={open ? "flip" : ""} />
            </button>
            {open && <div className="context">{e.detail}</div>}
          </div>
        );
      })}
    </section>
  );
}
