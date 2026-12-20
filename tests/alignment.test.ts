import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");
const css = read("app/globals.css");
const demo = read("components/DemoMode.tsx");
const team = read("components/TeamMode.tsx");
const receipt = read("app/demo/daytona.module.css");

// Every grid-template-columns declared for exactly `selector`, in source order.
const templates = (selector: string) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(
    "[{}/]\\s*" + escaped + " \\{[^}]*?grid-template-columns: ([^;]+);",
    "g",
  );
  return [...css.matchAll(re)].map((m) => m[1]);
};

// Track widths of `minmax(0, A fr) minmax(MIN, 1fr)` in a container of width w.
const tracks = (w: number, a: number, min: number, gap: number) => {
  const right = Math.max(min, (w - gap) / (a + 1));
  return [w - gap - right, right];
};

describe("Demo evidence grid aligns with the timeline | investigation split", () => {
  test("Demo renders the evidence grid as a later sibling of the split", () => {
    const split = demo.indexOf('<div className="ws-split">');
    const details = demo.indexOf("<Details c={c}", split);
    expect(split).toBeGreaterThan(-1);
    expect(details).toBeGreaterThan(split);
    expect(demo).toMatch(
      /<h2 className="bb-h2[^"]*">Evidence and verification<\/h2>\s*<div className="ws-grid/,
    );
    // Team never renders a split, so the sibling selector leaves it alone.
    expect(team).not.toContain("ws-split");
  });

  test("both rows use identical tracks in every context", () => {
    const [split, splitStacked] = templates(".ws-split");
    const [grid, gridStacked] = templates(".ws-split ~ * > .ws-grid");
    expect(grid).toBe(split);
    expect(gridStacked).toBe(splitStacked);
    expect(splitStacked).toBe("minmax(0, 1fr)");
    // Inside the queue layout (sidebar expanded or collapsed).
    const [qlSplit, qlStacked] = templates(".ql-main .ws-split ~ * > .ws-grid");
    expect(qlSplit).toBe(templates(".ql-main .ws-split")[0]);
    expect(qlStacked).toBe("minmax(0, 1fr)");
    // Both stack at the same breakpoints.
    expect(css).toMatch(
      /@media \(max-width: 900px\) \{\s*\.ws-split ~ \* > \.ws-grid \{\s*grid-template-columns: minmax\(0, 1fr\);/,
    );
    expect(css).toMatch(
      /@container \(max-width: 780px\) \{[^@]*\.ql-main \.ws-split ~ \* > \.ws-grid \{\s*grid-template-columns: minmax\(0, 1fr\);/,
    );
    // Same gutter: .ws-split and .ws-grid share 18px, and 13px on phones.
    expect(css).toMatch(/\.ws-split \{[^}]*gap: 18px;/);
    expect(css).toMatch(/\.ws-grid \{[^}]*gap: 18px;/);
    expect(css).toMatch(/\.ws-split,\s*\.ws-grid,\s*\.ws-col \{\s*gap: 13px;/);
  });

  test("Team keeps its own evidence columns", () => {
    expect(templates(".ws-grid")[0]).toBe("minmax(0, 1.15fr) minmax(0, 1fr)");
  });

  test("two-column widths 320–1920 px leave room for the receipt", () => {
    // The receipt stacks original | candidate by its own width, so it never
    // needs a minimum width or a sideways scroll.
    expect(receipt).toMatch(/\.rows \{\s*container-type: inline-size;/);
    expect(receipt).toMatch(
      /@container \(min-width: 22rem\) \{\s*\.pair \{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/,
    );
    expect(receipt.replace(/@container[^{]*/g, "")).not.toMatch(
      /min-width: [1-9]|overflow|nowrap/,
    );
    for (let vw = 320; vw <= 1920; vw += 10) {
      const pad = Math.min(55, Math.max(24, 0.032 * vw));
      for (const sidebar of [Math.min(296, Math.max(248, 0.21 * vw)), 44]) {
        const main = vw > 900 ? vw - 2 * pad - sidebar - 20 : vw - 2 * pad;
        if (main <= 780) continue; // stacked: one full-width column
        const [left, right] = tracks(main, 1.44, 340, 18);
        expect(left).toBeGreaterThan(right);
        // The receipt column is never narrower than the 340 px track.
        expect(right).toBeGreaterThanOrEqual(340);
      }
    }
  });
});
