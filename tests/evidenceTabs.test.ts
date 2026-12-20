import { afterEach, describe, expect, test, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Details } from "../components/DemoMode";
import {
  evidenceTabs,
  goToEvidence,
  revealEvidence,
} from "../components/CaseKit";
import DecisionReplay, { neutralText } from "../app/demo/DecisionReplay";
import { demoCases, type CaseId } from "../lib/demoCases";
import { decisionReplay } from "../lib/publicRun";
import type { Receipt } from "../lib/replayTarget";

type Sandbox = Parameters<typeof Details>[0]["sandbox"];
const text = (s: string) =>
  s
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
// Vendor and sponsor names that must not appear in the section. Source
// links (href) still point at the public repository, and the preserved
// citation ids (ev-sentry, ev-daytona…) are not user-visible text.
const vendors =
  /Sentry|Daytona|Luna|GPT|OpenAI|Claude|Anthropic|AssemblyAI|Convex|Vercel|GitHub|InsForge/i;
// Returns the surrounding markup of the first vendor name, or null.
const branded = (html: string) => {
  const s = html.replace(/ (href|id)="[^"]*"/g, "");
  const m = s.match(vendors) ?? s.match(/\bEntire\b/);
  return m ? s.slice(Math.max(0, m.index! - 60), m.index! + 40) : null;
};

const receipt = (id: CaseId): Receipt => ({
  commit: "c",
  finishedAt: Date.UTC(2026, 11, 20, 14, 32, 11),
  elapsedMs: 3210,
  results:
    id === "clock"
      ? [
          { code: "Incident", original: "RangeError L205", candidate: "—" },
          { code: "Control 1", original: "00:00:00", candidate: "00:00:00" },
          { code: "Control 2", original: "14:32:11", candidate: "14:32:11" },
        ]
      : [
          { code: "Incident", original: "Error L1", candidate: "Rejected" },
          { code: "Control 1", original: "1000", candidate: "1000" },
          { code: "Control 2", original: "500", candidate: "500" },
        ],
  detail: {
    key: id === "clock" ? "public:BB-CLOCK" : "k",
    issue: id === "clock" ? "BB-CLOCK" : "T",
    checkpoint: "",
    repo: "r",
    frame: demoCases[id].frame,
    method: demoCases[id].method,
    line: demoCases[id].line,
    model: "model-id",
    candidate: "candidate()",
    tests: "test()",
    digest: "",
    observed: true,
  },
});
const sandbox = (id: CaseId, run = true): Sandbox =>
  ({
    run: run ? { result: receipt(id), cached: true } : undefined,
    pending: false,
    failure: "",
    replay: async () => undefined,
    report: "",
    period: false,
  }) as unknown as Sandbox;
const render = (id: CaseId, run = true) =>
  renderToStaticMarkup(
    createElement(Details, { c: demoCases[id], sandbox: sandbox(id, run) }),
  );

describe("Demo evidence tabs", () => {
  for (const id of ["coupon", "period", "clock"] as CaseId[]) {
    test(id + ": one tab strip, Error selected, every panel id kept", () => {
      const out = render(id);
      expect(out.match(/role="tablist"/g)).toHaveLength(1);
      expect(out).toMatch(
        /role="tablist"[^>]*aria-labelledby="evidence-title"/,
      );
      const tabs = [...out.matchAll(/<button[^>]*role="tab"[^>]*>([^<]*)</g)];
      expect(tabs.map((m) => m[1])).toEqual([
        "Error",
        "Changes",
        "Inputs",
        "Verification",
      ]);
      expect(out.match(/aria-selected="true"/g)).toHaveLength(1);
      expect(out).toMatch(/aria-selected="true"[^>]*>Error</);
      // Only the selected panel is visible; the others stay mounted, hidden.
      const panels = [...out.matchAll(/<div[^>]*role="tabpanel"[^>]*>/g)].map(
        (m) => m[0],
      );
      expect(panels).toHaveLength(4);
      expect(
        panels.filter((p) => p.includes('data-state="active"')),
      ).toHaveLength(1);
      for (const p of panels)
        expect(p).toContain("data-[state=inactive]:hidden");
      for (const anchor of Object.keys(evidenceTabs))
        expect(out).toContain('id="' + anchor + '"');
      expect(Object.values(evidenceTabs)).toEqual([
        "error",
        "changes",
        "inputs",
        "verification",
      ]);
    });
    test(id + ": no vendor or sponsor names, with or without a receipt", () => {
      for (const out of [render(id), render(id, false)])
        expect(branded(out)).toBeNull();
    });
  }
  test("Error, Changes and Inputs keep their technical evidence", () => {
    const coupon = text(render("coupon"));
    const c = demoCases.coupon;
    expect(coupon).toContain(c.message);
    expect(coupon).toContain("raise UnknownCouponError(msg)");
    expect(coupon).toContain("Events");
    expect(coupon).toContain("Why");
    expect(coupon).toContain("Checkpoint " + c.checkpoint);
    expect(coupon).toContain("Error site · L" + c.line);
    // Decision replay is the neutral variant.
    expect(coupon).toContain("The agent wrote a lookup");
    expect(render("coupon")).toContain('aria-label="Agent session actions"');
    // Inputs are listed at once, no toggle.
    expect(coupon).toMatch(/SPRING25|NOPE|WELCOME10/);
    expect(render("coupon")).not.toMatch(/>(Show|Hide)</);
    // Source links stay.
    expect(render("coupon")).toContain(
      'href="https://github.com/ffelten/orbit-billing/blob/' + c.commit,
    );
    const clock = render("clock");
    expect(text(clock)).toContain("Reviewed Git extract");
    expect(text(clock)).toContain("Node.js + Next.js route");
    expect(clock).not.toMatch(/lib\/incident|href=/);
    // Clock HTTP 500 → 200 is derived from the verified receipt.
    expect(text(clock)).toContain("Next.js route: HTTP 500 → 200");
    expect(text(render("period"))).toContain("Values in cents");
  });
  test("Changes: functional badges that stack below their text on narrow cards", () => {
    const coupon = render("coupon");
    expect(text(coupon)).toContain("Commit matches release");
    expect(text(coupon)).not.toContain("Release matches");
    // The error-site path wraps after slashes, never mid-name.
    expect(coupon).toContain(
      "src/<wbr/>orbit/<wbr/>billing/<wbr/>coupons.py</span>",
    );
    expect(text(render("period"))).toContain(demoCases.period.frame);
    const demo = readFileSync("components/DemoMode.tsx", "utf8");
    const details = demo.slice(demo.indexOf("function Details("));
    expect(details.match(/className=\{evidence\.stack\}/g)).toHaveLength(2);
    const css = readFileSync("app/demo/evidence.module.css", "utf8");
    const narrow = css.slice(css.indexOf("@container (max-width: 479px)"));
    expect(narrow).toMatch(
      /\.stack \[data-slot="card-header"\] \{\s*flex-direction: column;/,
    );
    expect(narrow).toMatch(
      /\.stack :global\(\.bb-files\) > \* \{\s*flex-wrap: wrap;/,
    );
    expect(narrow).toMatch(
      /\.stack :global\(\.bb-files\) > \* > \[data-slot="badge"\] \{\s*margin-left: 24px;/,
    );
    // Wider cards keep the inline desktop layout (no other stack rules).
    expect(
      css.slice(0, css.indexOf("@container (max-width: 479px)")),
    ).not.toContain(".stack");
  });
  test("neutral replay has no outer margin so it aligns with the checkpoint card", () => {
    const neutral = renderToStaticMarkup(
      createElement(DecisionReplay, { neutral: true }),
    );
    const guided = renderToStaticMarkup(createElement(DecisionReplay));
    expect(neutral).toMatch(/<section class="_player_\w+ _flush_\w+"/);
    expect(guided).toMatch(/<section class="_player_\w+"/);
    expect(guided).not.toContain("_flush_");
    const css = readFileSync("app/demo/decision.module.css", "utf8");
    expect(css).toMatch(/\.player \{\s*margin: 18px 0;/);
    expect(css).toMatch(/\.player\.flush \{\s*margin-block: 0;\s*\}/);
  });
  test("neutral decision replay text keeps the recorded facts", () => {
    for (const f of decisionReplay.frames) {
      const t = neutralText(f.title) + " " + neutralText(f.detail);
      expect(t).not.toMatch(vendors);
      expect(t).not.toMatch(/\bEntire\b/);
    }
    expect(neutralText(decisionReplay.frames[1].detail)).toContain(
      "on 1,200 cents",
    );
    const guided = renderToStaticMarkup(createElement(DecisionReplay));
    // The guided /demo page keeps its original credit.
    expect(guided).toContain("Entire session actions");
  });
});

describe("citations and Full receipt select the tab first", () => {
  afterEach(() => vi.unstubAllGlobals());
  const stub = (present = (id: string) => id !== "missing") => {
    const scrolled: string[] = [];
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("document", {
      getElementById: (id: string) =>
        present(id) ? { scrollIntoView: () => scrolled.push(id) } : null,
    });
    return scrolled;
  };
  test("a tabbed section handles its ids and cancels the default scroll", () => {
    const scrolled = stub();
    const seen: string[] = [];
    window.addEventListener(revealEvidence, (e) => {
      const id = (e as CustomEvent<string>).detail;
      if (!evidenceTabs[id]) return;
      seen.push(evidenceTabs[id]);
      e.preventDefault();
    });
    goToEvidence(4); // Full receipt
    goToEvidence(0, "[Sentry]");
    goToEvidence(0, "[Entire]");
    goToEvidence(0, "[Inputs]");
    goToEvidence(0, "[Daytona]");
    expect(seen).toEqual([
      "verification",
      "error",
      "changes",
      "inputs",
      "verification",
    ]);
    expect(scrolled).toEqual([]);
    // Targets outside the tabs keep the plain scroll.
    goToEvidence(0, "[AssemblyAI]");
    expect(scrolled).toEqual(["luna-qa"]);
  });
  test("without a tabbed section (Team) the scroll and fallback are unchanged", () => {
    const scrolled = stub((id) => id !== "ev-inputs");
    goToEvidence(0, "[Sentry]");
    goToEvidence(0, "[Inputs]");
    expect(scrolled).toEqual(["ev-sentry", "ev-daytona"]);
  });
  test("Details selects the tab, then shows the tab bar and focuses the target", () => {
    const demo = readFileSync("components/DemoMode.tsx", "utf8");
    const details = demo.slice(demo.indexOf("function Details("));
    expect(details).toContain(
      'const [tab, setTab] = useState<EvidenceTab>("error");',
    );
    expect(details).toMatch(
      /window\.addEventListener\(revealEvidence, reveal\);\s*return \(\) => window\.removeEventListener\(revealEvidence, reveal\);/,
    );
    expect(details).toMatch(
      /const target = evidenceTabs\[id\];\s*if \(!target\) return;\s*e\.preventDefault\(\);\s*setTab\(target\);/,
    );
    expect(details).toContain(
      'section.current?.scrollIntoView({ behavior: "smooth", block: "start" });',
    );
    expect(details).toContain('el.setAttribute("tabindex", "-1");');
    expect(details).toContain("el.focus({ preventScroll: true });");
    // Reset on case change: each case remounts its view.
    expect(demo).toMatch(/<CaseView\s+key=\{active\}/);
    // Radix tabs: roving focus, arrow keys and Home/End.
    const tabs = readFileSync("components/ui/tabs.tsx", "utf8");
    expect(tabs).toContain(
      'import * as TabsPrimitive from "@radix-ui/react-tabs"',
    );
    expect(tabs).toContain("data-[state=active]:border-brand");
    expect(tabs).toContain("text-foreground");
  });
});
