import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import {
  createElement,
  type ComponentProps,
  type FunctionComponent,
} from "react";
import { renderToStaticMarkup } from "react-dom/server";
import QueueLayout, {
  drawerQuery,
  focusable,
  lockScroll,
  reachable,
  trapTarget,
} from "../components/QueueLayout";

const read = (p: string) => readFileSync(p, "utf8");
const css = read("app/globals.css");
// Body of the first rule whose selector list is exactly `selector` (after a
// closing brace or comment, so not merely the last line of a longer list).
const rule = (selector: string) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = css.match(new RegExp("[}/]\\s*" + escaped + " \\{([^}]*)\\}"));
  expect(m, selector).not.toBeNull();
  return m![1];
};

describe("drawer focus trap", () => {
  const [a, b, c] = ["a", "b", "c"];
  test("wraps at both ends and leaves the middle to the browser", () => {
    expect(trapTarget([a, b, c], c, false)).toBe(a);
    expect(trapTarget([a, b, c], a, true)).toBe(c);
    expect(trapTarget([a, b, c], b, false)).toBeNull();
    expect(trapTarget([a, b, c], b, true)).toBeNull();
  });
  test("pulls focus back in from outside the drawer", () => {
    expect(trapTarget([a, b, c], "page", false)).toBe(a);
    expect(trapTarget([a, b, c], null, true)).toBe(c);
    expect(trapTarget([], a, false)).toBeNull();
  });
  test("skips inert, hidden, collapsed and invisible controls", () => {
    const el = (o: { blocked?: boolean; visible?: boolean; rects?: number }) =>
      ({
        closest: (s: string) => {
          expect(s).toBe("[inert],[hidden]");
          return o.blocked ? {} : null;
        },
        checkVisibility:
          o.visible === undefined
            ? undefined
            : (opts: { visibilityProperty?: boolean }) => {
                // visibility:hidden (the closed drawer) must count as hidden.
                expect(opts.visibilityProperty).toBe(true);
                return o.visible;
              },
        getClientRects: () => ({ length: o.rects ?? 1 }),
      }) as unknown as HTMLElement;
    expect(reachable(el({ visible: true }))).toBe(true);
    expect(reachable(el({ visible: false }))).toBe(false);
    expect(reachable(el({ blocked: true, visible: true }))).toBe(false);
    // Fallback without checkVisibility: closed <details> have no boxes.
    expect(reachable(el({ rects: 0 }))).toBe(false);
    expect(reachable(el({ rects: 2 }))).toBe(true);
  });
  test("candidate selector covers controls and honours tabindex=-1", () => {
    for (const s of ["summary", "select", "textarea", "[tabindex]"])
      expect(focusable).toContain(s);
    for (const part of focusable.split(","))
      expect(part).toMatch(/:not\(\[tabindex="-1"\]\)$/);
    expect(focusable).toContain('input:not([disabled]):not([type="hidden"])');
  });
});

test("scroll lock hides overflow and restores the previous values", () => {
  const html = { style: { overflow: "" } };
  const body = { style: { overflow: "clip" } };
  const unlock = lockScroll([html, body]);
  expect([html.style.overflow, body.style.overflow]).toEqual([
    "hidden",
    "hidden",
  ]);
  unlock();
  expect([html.style.overflow, body.style.overflow]).toEqual(["", "clip"]);
});

test("desktop markup: labelled sidebar, one detail slot, unique names", () => {
  let pick: unknown;
  // children go in as createElement's third argument.
  const Layout = QueueLayout as FunctionComponent<
    Omit<ComponentProps<typeof QueueLayout>, "children">
  >;
  const html = renderToStaticMarkup(
    createElement(
      Layout,
      {
        label: "Incidents",
        count: 3,
        sidebar: (p: () => void) => {
          pick = p;
          return createElement("p", null, "QUEUE");
        },
      },
      createElement("p", null, "DETAIL"),
    ),
  );
  expect(typeof pick).toBe("function");
  // Server/first render is the desktop sidebar: not a dialog, not inert.
  expect(html).not.toContain('role="dialog"');
  expect(html).not.toContain("inert");
  expect(html).not.toContain("ql-scrim");
  expect(html).not.toContain("ql-trigger");
  const side = html.match(/<aside id="([^"]+)"[^>]*aria-labelledby="([^"]+)"/);
  expect(side).not.toBeNull();
  expect(html).toContain('<h2 id="' + side![2] + '">Incidents</h2>');
  expect(html).toContain(
    'aria-label="Collapse Incidents" aria-controls="' +
      side![1] +
      '" aria-expanded="true"',
  );
  expect(html).toMatch(/<div class="ql-scroll"><p>QUEUE<\/p><\/div>/);
  expect(html).toMatch(/<div class="ql-main"><p>DETAIL<\/p><\/div>/);
  expect(html.match(/DETAIL/g)).toHaveLength(1);
  const names = [...html.matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1]);
  expect(new Set(names).size).toBe(names.length);
});

test("drawer behaviour is wired in QueueLayout", () => {
  const src = read("components/QueueLayout.tsx");
  // Detail rendered once, in the same slot in every mode: never remounted.
  expect(src.match(/\{children\}/g)).toHaveLength(1);
  expect(src).toContain(
    '<div className="ql-main" inert={drawer || undefined}>',
  );
  for (const s of [
    'role={drawer ? "dialog" : undefined}',
    "aria-modal={drawer || undefined}",
    "inert={hidden || undefined}",
    "aria-expanded={open}",
    'aria-haspopup="dialog"',
    'aria-label={"Show " + label + " (" + count + ")"}',
    'e.key === "Escape"',
    'e.key === "Tab"',
    ".filter(reachable)",
    "lockScroll([document.documentElement, document.body])",
    '[aria-selected="true"]',
    "document.getElementById(triggerId)?.focus()",
  ])
    expect(src).toContain(s);
  // Scrim is pointer-only, so "Close Incidents" is not announced twice.
  expect(src).toMatch(
    /<div className="ql-scrim" aria-hidden onClick=\{close\}/,
  );
  // Widening with the drawer open resets to the expanded desktop sidebar.
  expect(src).toMatch(
    /if \(open && !narrow\) \{\s*setOpen\(false\);\s*setCollapsed\(false\);/,
  );
  // Collapse/expand move focus to the control that replaces the clicked one.
  expect(src).toMatch(/refocus\.current = "rail";\s*setCollapsed\(true\)/);
  expect(src).toMatch(/refocus\.current = "collapse";\s*setCollapsed\(false\)/);
  // The JS breakpoint matches the CSS drawer breakpoint.
  expect(drawerQuery).toBe("(max-width: 900px)");
  expect(css).toMatch(
    /@media \(max-width: 900px\) \{\s*\.ql,\s*\.ql\.ql-collapsed/,
  );
});

test("Demo and Team render their queues in the shared sidebar", () => {
  const demo = read("components/DemoMode.tsx");
  const team = read("components/TeamMode.tsx");
  const queue = read("components/DemoTriage.tsx");
  for (const src of [demo, team]) {
    expect(src).toContain("<QueueLayout");
    expect(src).toMatch(/sidebar=\{\(pick\) =>/);
  }
  // Selecting a row closes the small-screen drawer.
  expect(queue).toMatch(/selectCase\(i\.id as DemoCaseId\);\s*onPick\(\);/);
  expect(team).toMatch(/setSelected\(i\.id\);\s*pick\(\);/);
  // Switching case remounts the detail, ending the previous investigation
  // and any live voice session; collapsing does not (children stay put).
  expect(demo).toMatch(/<CaseView\s+key=\{active\}/);
  expect(team).toMatch(/<TeamCase\s+key=\{JSON\.stringify\(\[\s*d\.id,/);
  expect(team).toContain("<TriageBar key={d.id}");
  // Demo filters live in the queue, Team filters above it: both stay mounted.
  expect(queue).toContain("useState<QueueFilter>(defaultFilter)");
  expect(team).toContain("useState<QueueFilter>(defaultFilter)");
  for (const s of [
    'aria-label="Search demo cases"',
    'aria-label="Filter by status"',
    "Acting as",
    "Invite teammate",
    "Reset demo triage",
    "Leave room",
  ])
    expect(queue).toContain(s);
  for (const s of [
    'aria-label="Search incidents"',
    'aria-label="Filter by status"',
  ])
    expect(team).toContain(s);
  // The aside is the only labelled landmark for each queue.
  expect(queue).not.toContain('aria-label="Demo incident queue"');
  expect(team).not.toContain('aria-label="Team incident queue"');
  expect(queue).not.toContain("dq-toggle");
});

test("sidebar CSS: sticky desktop column, drawer, compact rows", () => {
  expect(rule(".ql")).toContain(
    "grid-template-columns: clamp(248px, 21vw, 296px) minmax(0, 1fr)",
  );
  const side = rule(".ql-side");
  expect(side).toContain("position: sticky;");
  expect(side).toContain("top: 12px;");
  expect(side).toContain("max-height: calc(100dvh - 24px);");
  expect(rule(".ql-scroll")).toContain("overflow-y: auto;");
  expect(css).toMatch(/\.ql-collapsed \.ql-side \{\s*display: none;/);
  // Closed drawer is off-canvas *and* hidden; open one is visible.
  expect(css).toMatch(
    /@media \(max-width: 900px\) \{[\s\S]*?width: min\(340px, 88vw\);[\s\S]*?transform: translateX\(-105%\);\s*visibility: hidden;/,
  );
  expect(css).toMatch(
    /\.ql-open \.ql-side \{\s*transform: none;\s*visibility: visible;/,
  );
  // Selected row: orange edge on a light orange background.
  expect(css).toMatch(
    /\.ql-side \.dq-rows > button\[aria-selected="true"\],\s*\.ql-side \.tq-items > button\[aria-selected="true"\] \{[^}]*box-shadow: inset 3px 0 var\(--orange\)/,
  );
  // Long persona names and titles wrap or clamp instead of overflowing.
  expect(
    rule(".dq-actor select,\n.dq-tools input,\n.dq-tools select"),
  ).toContain("max-width: 100%;");
  expect(rule(".ql-side .tq-row b")).toContain("-webkit-line-clamp: 2;");
  expect(rule(".tq-owner select")).toContain("max-width: 100%;");
});

test("detail keeps two columns at 1280 px and no old queue widths remain", () => {
  expect(css).toContain("container-type: inline-size;");
  expect(rule(".ql-main .grid")).toContain(
    "grid-template-columns: minmax(0, 1.44fr) minmax(340px, 1fr);",
  );
  expect(css).toMatch(
    /@container \(max-width: 780px\) \{\s*\.ql-main \.grid,\s*\.ql-main \.ws-grid,\s*\.ql-main \.ws-empty-grid \{/,
  );
  // At 1280 px: main padding clamp(24px, 3.2vw, 55px) and the sidebar
  // clamp(248px, 21vw, 296px) leave room above the 780 px breakpoint.
  const vw = 1280;
  const pad = Math.min(55, Math.max(24, 0.032 * vw));
  const sidebar = Math.min(296, Math.max(248, 0.21 * vw));
  const detail = vw - 2 * pad - sidebar - 20;
  expect(detail).toBeGreaterThan(780);
  expect((detail - 18) / 2.44).toBeGreaterThanOrEqual(340);
  // Old full-width queue layouts that squashed the sidebar are gone.
  expect(css).not.toMatch(/\n\.tq \{/);
  expect(css).not.toContain(".dq-toggle");
  expect(css).not.toContain("repeat(3, minmax(0, 1fr))");
  expect(rule(".tq-list")).not.toContain("position: sticky");
  expect(rule(".dq")).not.toContain("margin-top");
});
