import type { CaseId } from "./demoCases";
import supplied from "./demoVolume.json";

// Sentry event volume for the three public demo cases. Each issue has one
// original controlled event (the incident, at the case's own time) and later
// controlled repeats counted in fixed bins relative to the first repeat. Only
// the repeat date and relative times are public: no clock time, no IDs.
// lib/demoVolume.json is validated by parseVolume; only these fields are used.

export type CaseVolume = {
  // UTC date of the controlled repeats (YYYY-MM-DD).
  date: string;
  secondsPerBin: number;
  // Repeats per bin; bin 0 starts at the first repeat.
  counts: number[];
};
export type VolumeData = Partial<Record<CaseId, CaseVolume>>;
// The authorized number of controlled repeats per case.
export const repeatsPerCase = 100;
const ids: CaseId[] = ["coupon", "period", "clock"];
const isDate = (s: unknown): s is string =>
  typeof s === "string" &&
  /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s);
const isCount = (n: unknown): n is number =>
  typeof n === "number" && Number.isInteger(n) && n >= 0;

// Keeps only valid cases and only the public fields. Anything else in the
// file (IDs, timestamps, notes) is dropped, never forwarded.
export function parseVolume(raw: unknown): VolumeData {
  const out: VolumeData = {};
  if (!raw || typeof raw !== "object") return out;
  for (const id of ids) {
    const v = (raw as Record<string, unknown>)[id];
    if (!v || typeof v !== "object") continue;
    const { date, secondsPerBin, counts } = v as Record<string, unknown>;
    if (
      !isDate(date) ||
      !isCount(secondsPerBin) ||
      secondsPerBin < 1 ||
      secondsPerBin > 3600 ||
      !Array.isArray(counts) ||
      counts.length < 1 ||
      counts.length > 1000 ||
      !counts.every(isCount) ||
      counts[0] < 1 ||
      counts.reduce((a: number, b: number) => a + b, 0) !== repeatsPerCase
    )
      continue;
    out[id] = { date, secondsPerBin, counts: [...counts] };
  }
  return out;
}
export const demoVolume: VolumeData = parseVolume(supplied);
export const caseVolume = (
  id: CaseId,
  data: VolumeData = demoVolume,
): CaseVolume | null => data[id] ?? null;

export type VolumeStats = {
  original: 1;
  repeats: number;
  total: number;
  bins: number;
  // Axis length in seconds (bins × secondsPerBin).
  span: number;
  peak: number;
  // Every repeat arrived before this many seconds after the first.
  within: number;
};
export function volumeStats(v: CaseVolume | null): VolumeStats {
  if (!v)
    return {
      original: 1,
      repeats: 0,
      total: 1,
      bins: 0,
      span: 0,
      peak: 0,
      within: 0,
    };
  const repeats = v.counts.reduce((a, b) => a + b, 0);
  let last = 0;
  v.counts.forEach((n, i) => {
    if (n > 0) last = i;
  });
  return {
    original: 1,
    repeats,
    total: 1 + repeats,
    bins: v.counts.length,
    span: v.counts.length * v.secondsPerBin,
    peak: Math.max(...v.counts),
    within: (last + 1) * v.secondsPerBin,
  };
}

const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
// "2026-12-20" or a full ISO time → "Dec 20, 2026". String slicing only.
export function dayLabel(iso: string, year = true) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return "Unknown date";
  const d = months[Number(m[2]) - 1] + " " + Number(m[3]);
  return year ? d + ", " + m[1] : d;
}
// When the original happened: the full UTC minute if public, else the date.
export function originalLabel(time: string, dateOnly: boolean) {
  const hm = /T(\d{2}:\d{2})/.exec(time);
  return dateOnly || !hm
    ? dayLabel(time)
    : dayLabel(time) + " · " + hm[1] + " UTC";
}
// Relative time since the first repeat: +0s, +30s, +1m, +1m 30s, +1h 5m.
export function relative(seconds: number, compact = false) {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const parts = h
    ? [h + "h", m ? m + "m" : ""]
    : m
      ? [m + "m", r ? r + "s" : ""]
      : [r + "s"];
  return "+" + parts.filter(Boolean).join(compact ? "" : " ");
}
export const binRange = (i: number, secondsPerBin: number) =>
  relative(i * secondsPerBin) + " to " + relative((i + 1) * secondsPerBin);
export const plural = (n: number, one: string, many = one + "s") =>
  n + " " + (n === 1 ? one : many);

// X ticks on bin edges, at most `max` + 1 labels including +0s.
export function xTicks(span: number, secondsPerBin: number, max = 6) {
  if (span <= 0) return [0];
  const steps = [
    10, 15, 20, 30, 60, 120, 180, 300, 600, 900, 1200, 1800, 3600, 7200, 10800,
    21600, 43200, 86400,
  ].filter((s) => s % secondsPerBin === 0);
  const step =
    steps.find((s) => span / s <= max) ??
    Math.ceil(span / max / secondsPerBin) * secondsPerBin;
  const ticks: number[] = [];
  for (let t = 0; t <= span; t += step) ticks.push(t);
  return ticks;
}
// Y axis rounded up to a 1/2/5 step with at most `max` intervals.
export function yTicks(peak: number, max = 4) {
  const top = Math.max(1, peak);
  let step = 1;
  for (let k = 1; ; k *= 10) {
    const s = [1, 2, 5].map((n) => n * k).find((s) => top / s <= max);
    if (s) {
      step = s;
      break;
    }
  }
  const end = Math.ceil(top / step) * step;
  const ticks: number[] = [];
  for (let t = 0; t <= end; t += step) ticks.push(t);
  return { max: end, ticks };
}

// "1 original · 100 controlled repeats"
export function volumeBrief(v: CaseVolume | null) {
  const s = volumeStats(v);
  return s.repeats
    ? "1 original · " + plural(s.repeats, "controlled repeat")
    : "1 original event";
}
// One sentence that keeps the incident separate from the later repeats.
// Empty when no repeat data is loaded.
export function repeatSentence(v: CaseVolume | null) {
  const s = volumeStats(v);
  if (!v || !s.repeats) return "";
  return (
    "Sentry later received " +
    plural(s.repeats, "controlled repeat") +
    " on " +
    dayLabel(v.date) +
    ", all within " +
    relative(s.within).slice(1) +
    " of the first, for " +
    s.total +
    " events in this issue. They are test events, not customer traffic."
  );
}
// Export section. Historical answers and snapshots elsewhere in the report
// are left as recorded; this section says which events they predate.
export function volumeMarkdown(
  c: { time: string; dateOnly: boolean },
  v: CaseVolume | null,
  // The report also contains answers recorded before the repeats.
  recorded = false,
) {
  const s = volumeStats(v);
  const lines = [
    "## Sentry event volume",
    (v ? volumeBrief(v) + " · " + s.total + " events" : "1 event") +
      ". All controlled tests; no customer traffic.",
    "Original (the incident): " + originalLabel(c.time, c.dateOnly) + " · 1",
  ];
  if (v)
    lines.push(
      "Controlled repeats: " +
        dayLabel(v.date) +
        " · " +
        s.repeats +
        " · " +
        v.secondsPerBin +
        "-second bins from the first repeat (+0s); relative times only.",
      "Counts per bin: " + v.counts.join(", "),
    );
  if (v && recorded)
    lines.push(
      "Recorded answers and snapshots from before the repeats describe the original event only.",
    );
  return lines.join("\n\n");
}
// Q&A evidence. Relative times and the date only.
export function volumeFacts(v: CaseVolume | null) {
  const s = volumeStats(v);
  return {
    events: s.total,
    originalEvents: 1,
    controlledRepeats: v
      ? {
          count: s.repeats,
          date: v.date,
          secondsPerBin: v.secondsPerBin,
          countsFromFirstRepeat: v.counts,
          allWithinSeconds: s.within,
        }
      : null,
    volumeNote: v
      ? "events = 1 original incident event + later controlled repeats of the same issue. Repeats are test events, not customer traffic, and say nothing about impact. Only relative times from the first repeat and its date are public. Recorded answers from before the repeats may say one event."
      : "One controlled event.",
  };
}
