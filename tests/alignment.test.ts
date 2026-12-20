import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");
const css = read("app/globals.css");
const demo = read("components/DemoMode.tsx");
const team = read("components/TeamMode.tsx");
const receipt = read("app/demo/daytona.module.css");
const panels = read("app/demo/evidence.module.css");
const details = demo.slice(demo.indexOf("function Details("));

// Every grid-template-columns declared for exactly `selector`, in source order.
const templates = (selector: string) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(
    "[{}/]\\s*" + escaped + " \\{[^}]*?grid-template-columns: ([^;]+);",
    "g",
  );
  return [...css.matchAll(re)].map((m) => m[1]);
};

describe("Demo evidence is one full-width tabbed section", () => {
  test("no split-aligned evidence grid remains", () => {
    expect(details).not.toContain("ws-grid");
    expect(details).not.toContain("ws-col");
    expect(css).not.toContain(".ws-split ~");
    // The detail split and its sidebar breakpoints are unchanged.
    expect(templates(".ql-main .ws-split")[0]).toBe(
      "minmax(0, 1.44fr) minmax(340px, 1fr)",
    );
    expect(demo.indexOf('<div className="ws-split">')).toBeLessThan(
      demo.indexOf("<Details c={c}"),
    );
  });

  test("panels add interior columns by their own width", () => {
    expect(panels).toMatch(/\.panel \{\s*container-type: inline-size;/);
    expect(panels).toMatch(
      /\.cols \{\s*display: grid;\s*grid-template-columns: minmax\(0, 1fr\);/,
    );
    expect(panels).toMatch(
      /@container \(min-width: 720px\) \{\s*\.cols \{\s*grid-template-columns: minmax\(0, 1\.2fr\) minmax\(0, 1fr\);/,
    );
    expect(panels).not.toMatch(/overflow|nowrap|min-width: [1-9]\d*px;/);
  });

  test("Team keeps its own evidence columns", () => {
    expect(team).toContain('<div className="ws-grid">');
    expect(templates(".ws-grid")[0]).toBe("minmax(0, 1.15fr) minmax(0, 1fr)");
    expect(css).toMatch(/\.ws-grid \{[^}]*gap: 18px;/);
  });

  test("the receipt stacks original | candidate in narrow cards", () => {
    expect(receipt).toMatch(/\.rows \{\s*container-type: inline-size;/);
    expect(receipt).toMatch(
      /@container \(min-width: 22rem\) \{\s*\.pair \{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/,
    );
    expect(receipt.replace(/@container[^{]*/g, "")).not.toMatch(
      /min-width: [1-9]|overflow|nowrap/,
    );
  });

  test("four tab labels fit a 320 px viewport", () => {
    // 320 px minus the 24 px page padding on each side.
    const room = 320 - 2 * 24;
    // Labels at 13 px semibold (about 7 px per character) plus 6 px padding
    // on each side of every trigger.
    const labels = ["Error", "Changes", "Inputs", "Verification"];
    const width = labels.reduce((w, l) => w + l.length * 7 + 12, 0);
    expect(width).toBeLessThanOrEqual(room);
    expect(details).toContain(
      '"flex-1 px-1.5 max-[379px]:text-[13px] min-[480px]:flex-none min-[480px]:px-3"',
    );
  });
});
