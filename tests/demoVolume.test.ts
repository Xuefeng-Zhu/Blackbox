import { describe, expect, test } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { existsSync, readFileSync } from "node:fs";
import {
  binRange,
  caseVolume,
  dayLabel,
  demoVolume,
  originalLabel,
  parseVolume,
  relative,
  repeatSentence,
  volumeBrief,
  volumeFacts,
  volumeMarkdown,
  volumeStats,
  xTicks,
  yTicks,
  type CaseVolume,
} from "../lib/demoVolume";
import { caseReport, demoCases } from "../lib/demoCases";
import DemoVolume from "../components/DemoVolume";

// Temporary test fixture only: shaped like lib/demoVolume.json, not real data.
const fixture = {
  coupon: {
    date: "2026-12-20",
    secondsPerBin: 10,
    counts: [12, 18, 0, 25, 30, 15],
  },
  period: { date: "2026-12-20", secondsPerBin: 10, counts: [40, 60] },
  clock: {
    date: "2026-12-20",
    secondsPerBin: 10,
    counts: [5, 10, 10, 10, 10, 10, 10, 10, 10, 10, 5],
  },
};
const data = parseVolume(fixture);
const coupon = data.coupon!;
const privateMarkers = [
  /Xuefeng/i,
  /815d1677/,
  /7908838958/,
  /8b6ad4c0/,
  /a59f75aa/,
  /lib\/incident\.ts/,
  /blackbox@/i,
];
const render = (id: keyof typeof demoCases, shown: boolean, v = coupon) =>
  renderToStaticMarkup(
    createElement(DemoVolume, { c: demoCases[id], shown, volume: v }),
  );

describe("demo volume data", () => {
  test("parses only valid cases and only public fields", () => {
    expect(Object.keys(data)).toEqual(["coupon", "period", "clock"]);
    const extra = parseVolume({
      coupon: {
        ...fixture.coupon,
        issueId: "123",
        firstSeen: "2026-12-20T10:00:00Z",
      },
    });
    expect(extra.coupon).toEqual(fixture.coupon);
    const bad = (v: object) =>
      parseVolume({ coupon: { ...fixture.coupon, ...v } }).coupon;
    expect(bad({ counts: [99] })).toBeUndefined();
    expect(bad({ counts: [0, 100] })).toBeUndefined();
    expect(bad({ counts: [50, -1, 51] })).toBeUndefined();
    expect(bad({ counts: [50.5, 49.5] })).toBeUndefined();
    expect(bad({ date: "2026-12-20T10:00:00Z" })).toBeUndefined();
    expect(bad({ secondsPerBin: 0 })).toBeUndefined();
    expect(parseVolume(null)).toEqual({});
  });
  test("total is the original plus the repeats", () => {
    expect(volumeStats(coupon)).toEqual({
      original: 1,
      repeats: 100,
      total: 101,
      bins: 6,
      span: 60,
      peak: 30,
      within: 60,
    });
    expect(volumeStats(null).total).toBe(1);
    expect(volumeBrief(coupon)).toBe("1 original · 100 controlled repeats");
    expect(volumeBrief(null)).toBe("1 original event");
  });
  test("relative axis starts at +0s with legible ticks", () => {
    expect(relative(0)).toBe("+0s");
    expect(relative(90)).toBe("+1m 30s");
    expect(relative(90, true)).toBe("+1m30s");
    expect(relative(3900)).toBe("+1h 5m");
    expect(binRange(2, 10)).toBe("+20s to +30s");
    expect(xTicks(60, 10)).toEqual([0, 10, 20, 30, 40, 50, 60]);
    expect(xTicks(110, 10)).toEqual([0, 20, 40, 60, 80, 100]);
    expect(xTicks(600, 10)).toEqual([0, 120, 240, 360, 480, 600]);
    expect(yTicks(30)).toEqual({ max: 30, ticks: [0, 10, 20, 30] });
    expect(yTicks(31)).toEqual({ max: 40, ticks: [0, 10, 20, 30, 40] });
    expect(yTicks(1)).toEqual({ max: 1, ticks: [0, 1] });
    expect(yTicks(7).max).toBe(8);
  });
  test("dates come from strings, without clock times for repeats", () => {
    expect(dayLabel("2026-12-20")).toBe("Dec 20, 2026");
    expect(originalLabel(demoCases.coupon.time, false)).toBe(
      "Dec 19, 2026 · 23:20 UTC",
    );
    expect(originalLabel("2026-12-20", true)).toBe("Dec 20, 2026");
  });
});

describe("demo volume text", () => {
  test("separates the incident from later controlled repeats", () => {
    const text = repeatSentence(coupon);
    expect(text).toContain("100 controlled repeats on Dec 20, 2026");
    expect(text).toContain("101 events");
    expect(text).toContain("not customer traffic");
    expect(repeatSentence(null)).toBe("");
  });
  test("exports keep the original separate and keep recorded answers", () => {
    const md = caseReport(demoCases.coupon, "", [], "", data);
    expect(md).toContain("## Sentry event volume");
    expect(md).toContain("1 original · 100 controlled repeats · 101 events");
    expect(md).toContain("Original (the incident): Dec 19, 2026 · 23:20 UTC");
    expect(md).toContain("Counts per bin: 12, 18, 0, 25, 30, 15");
    // The historical recorded answer is preserved verbatim.
    expect(md).toContain("does **not** prove the change caused the error");
    const without = caseReport(demoCases.coupon, "", [], "", {});
    expect(without).toContain("1 event. All controlled tests");
    expect(without).not.toContain("controlled repeats");
  });
  test("BB-CLOCK export and Q&A facts stay private", () => {
    const md = caseReport(demoCases.clock, "", [], "", data);
    expect(md).toContain("Original (the incident): Dec 20, 2026 · 1");
    const section = md.slice(md.indexOf("## Sentry event volume"));
    expect(section).not.toMatch(/https?:|coupon|orbit|python|UTC|\d{2}:\d{2}/i);
    expect(section).not.toContain("Recorded answers");
    expect(md).not.toMatch(/https?:|coupon|orbit|python/i);
    for (const m of privateMarkers) expect(md).not.toMatch(m);
    const facts = volumeFacts(data.clock!);
    expect(facts.events).toBe(101);
    expect(JSON.stringify(facts)).not.toMatch(/T\d{2}:\d{2}|id"/i);
    expect(volumeMarkdown(demoCases.clock, null)).not.toContain("repeat");
  });
});

describe("Error volume chart", () => {
  test("labels the original separately from the repeat histogram", () => {
    const html = render("coupon", true);
    expect(html).toContain("Total <b>101</b> events");
    expect(html).toContain("1 original");
    expect(html).toContain("100 controlled repeats");
    expect(html).toContain('<time dateTime="2026-12-20">Dec 20, 2026</time>');
    expect(html).toContain(
      'aria-label="Original event · Dec 19, 2026 · 23:20 UTC · 1 event"',
    );
    expect(html).toContain('aria-label="25 controlled repeats · +30s to +40s"');
    expect(html).toContain('aria-label="0 controlled repeats · +20s to +30s"');
    expect(html).toContain(">+0s<");
    expect(html).toContain("Since first controlled repeat · 10 s bins");
    // One tab stop (roving focus), starting at the original.
    expect(html.match(/tabindex="0"/g)).toHaveLength(1);
    expect(html).toMatch(/data-index="-1" tabindex="0"/);
  });
  test("hides bars and counts until the replay reaches the error", () => {
    const html = render("coupon", false);
    expect(html).not.toContain("Total");
    expect(html).not.toContain('tabindex="0"');
    expect(html).toContain("inert");
    expect(html).not.toMatch(/height:\s*[1-9]/);
    expect(html).toContain("Event counts appear when the replay reaches");
  });
  test("BB-CLOCK shows only dates and relative times", () => {
    const html = render("clock", true, data.clock!);
    expect(html).toContain("Original event · Dec 20, 2026 · 1 event");
    expect(html).not.toMatch(/UTC|T\d{2}:\d{2}/);
    for (const m of privateMarkers) expect(html).not.toMatch(m);
  });
  test("without repeat data, shows the original event only", () => {
    const html = renderToStaticMarkup(
      createElement(DemoVolume, {
        c: demoCases.period,
        shown: true,
        volume: null,
      }),
    );
    expect(html).toContain("Total <b>1</b> event");
    expect(html).not.toContain("repeat");
  });
});

test("the supplied lib/demoVolume.json, once present, is wired and valid", () => {
  const path = "lib/demoVolume.json";
  if (!existsSync(path)) return;
  const parsed = parseVolume(JSON.parse(readFileSync(path, "utf8")));
  expect(Object.keys(parsed)).toEqual(["coupon", "period", "clock"]);
  expect(demoVolume).toEqual(parsed);
  for (const id of ["coupon", "period", "clock"] as const)
    expect(volumeStats(caseVolume(id)).total).toBe(101);
});

// Keeps the typed fixture honest against the exported type.
const _typed: CaseVolume = fixture.coupon;
void _typed;
