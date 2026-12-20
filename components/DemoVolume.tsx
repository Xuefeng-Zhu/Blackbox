import { useId, useState, type KeyboardEvent } from "react";
import type { DemoCase } from "@/lib/demoCases";
import {
  binRange,
  caseVolume,
  dayLabel,
  originalLabel,
  plural,
  relative,
  volumeBrief,
  volumeStats,
  xTicks,
  yTicks,
  type CaseVolume,
} from "@/lib/demoVolume";
import { cn } from "@/lib/utils";
import { PanelCard } from "./Panels";
import s from "./DemoVolume.module.css";

// Real Sentry volume: the original incident event at its own time, then the
// later controlled repeats as a histogram from the first repeat (+0s). The
// gap between them is unknown, so the two parts share the y axis only.
export default function DemoVolume({
  c,
  shown,
  volume,
}: {
  c: DemoCase;
  // False before the replay reaches the error step: no bars, no counts.
  shown: boolean;
  // Tests inject a fixture; the page uses the published counts.
  volume?: CaseVolume | null;
}) {
  const v = volume === undefined ? caseVolume(c.id) : volume;
  const st = volumeStats(v);
  const y = yTicks(st.peak);
  const ticks = v ? xTicks(st.span, v.secondsPerBin) : [];
  // -1 is the original, 0… are repeat bins.
  const [active, setActive] = useState<number | null>(null);
  const [focus, setFocus] = useState(-1);
  const summaryId = useId();
  const when = originalLabel(c.time, c.dateOnly);
  const pct = (n: number) => (n / y.max) * 100 + "%";
  const last = st.bins - 1;
  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    const next =
      e.key === "ArrowRight" || e.key === "ArrowUp"
        ? Math.min(last, focus + 1)
        : e.key === "ArrowLeft" || e.key === "ArrowDown"
          ? Math.max(-1, focus - 1)
          : e.key === "Home"
            ? -1
            : e.key === "End"
              ? last
              : null;
    if (next === null) return;
    e.preventDefault();
    setFocus(next);
    setActive(next);
    e.currentTarget
      .querySelector<HTMLButtonElement>('[data-index="' + next + '"]')
      ?.focus();
  };
  const bind = (i: number) => ({
    type: "button" as const,
    "data-index": i,
    tabIndex: shown && i === focus ? 0 : -1,
    onMouseEnter: () => setActive(i),
    onMouseLeave: () => setActive(null),
    onFocus: () => {
      setFocus(i);
      setActive(i);
    },
    onBlur: () => setActive(null),
    onClick: () => setActive(i),
  });
  const description = v
    ? "1 original event on " +
      when +
      ". " +
      plural(st.repeats, "later controlled repeat") +
      " on " +
      dayLabel(v.date) +
      " in " +
      plural(st.bins, v.secondsPerBin + "-second bin") +
      " from the first repeat, peak " +
      st.peak +
      " per bin, all within " +
      relative(st.within).slice(1) +
      ". Test events, not customer traffic."
    : "1 original controlled event on " + when + ".";
  const tip = active !== null && shown;
  return (
    <PanelCard
      title="Error volume"
      label="Error volume"
      className={cn("bb-chart", s.chart)}
      aside={
        shown ? (
          <>
            Total <b>{st.total}</b> {st.total === 1 ? "event" : "events"}
          </>
        ) : undefined
      }
    >
      <p className={s.meta}>
        <span className={s.key}>
          <i className={s.swOriginal} aria-hidden />1 original
        </span>
        {v && (
          <>
            <span aria-hidden>·</span>
            <span className={s.key}>
              <i className={s.swRepeat} aria-hidden />
              {plural(st.repeats, "controlled repeat")}
            </span>
          </>
        )}
        <span aria-hidden>·</span>
        <span>
          {v ? <time dateTime={v.date}>{dayLabel(v.date)}</time> : when}
        </span>
      </p>
      <p id={summaryId} className="sr-only">
        {shown
          ? description
          : "Event counts appear when the replay reaches the Sentry event."}
      </p>
      <div
        className={cn(s.plot, !v && s.single)}
        data-shown={shown || undefined}
        role="group"
        aria-label={"Error volume chart · " + volumeBrief(v)}
        aria-describedby={summaryId}
        inert={!shown}
        onKeyDown={move}
      >
        <div className={s.units} aria-hidden>
          Events
        </div>
        <div className={s.yaxis} aria-hidden>
          {y.ticks.map((t) => (
            <span key={t} style={{ bottom: pct(t) }}>
              {t}
            </span>
          ))}
        </div>
        <div className={s.grid} aria-hidden>
          {y.ticks.map((t) => (
            <i key={t} style={{ bottom: pct(t) }} />
          ))}
        </div>
        <div className={s.original}>
          <button
            {...bind(-1)}
            className={s.bar}
            aria-label={"Original event · " + when + " · 1 event"}
          >
            <i
              className={s.fillOriginal}
              style={{ height: shown ? pct(1) : 0 }}
            />
          </button>
          {tip && active === -1 && (
            <div className={cn(s.tip, s.tipStart)} aria-hidden>
              <b>1 original event</b>
              {when}
            </div>
          )}
        </div>
        <div className={s.origLabel} aria-hidden>
          Original
        </div>
        <div className={s.origWhen} aria-hidden>
          {dayLabel(c.time, false)}
        </div>
        {v && (
          <>
            <div className={s.gap} aria-hidden>
              <span>later</span>
            </div>
            <div
              className={s.hist}
              style={{ gap: st.bins > 40 ? "1px" : undefined }}
            >
              {v.counts.map((n, i) => (
                <button
                  key={i}
                  {...bind(i)}
                  className={s.bar}
                  aria-label={
                    plural(n, "controlled repeat") +
                    " · " +
                    binRange(i, v.secondsPerBin)
                  }
                >
                  <i
                    className={s.fillRepeat}
                    style={{ height: shown && n ? pct(n) : 0 }}
                  />
                </button>
              ))}
              {tip && active !== null && active >= 0 && (
                <div
                  className={s.tip}
                  style={{
                    left:
                      Math.min(
                        88,
                        Math.max(12, ((active + 0.5) / st.bins) * 100),
                      ) + "%",
                  }}
                  aria-hidden
                >
                  <b>{plural(v.counts[active], "repeat")}</b>
                  {binRange(active, v.secondsPerBin)}
                </div>
              )}
            </div>
            <div className={s.xaxis} aria-hidden>
              {ticks.map((t, i) => (
                <span
                  key={t}
                  className={t === st.span && i > 0 ? s.end : undefined}
                  style={{ left: (t / st.span) * 100 + "%" }}
                >
                  {relative(t, true)}
                </span>
              ))}
            </div>
            <div className={s.xtitle} aria-hidden>
              Since first controlled repeat · {v.secondsPerBin} s bins
            </div>
          </>
        )}
      </div>
    </PanelCard>
  );
}
