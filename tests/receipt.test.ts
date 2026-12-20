import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  InputsCard,
  neutralFailure,
  offlineFallback,
  ReceiptRows,
  Verification,
  VerificationCard,
} from "../components/Verification";
import type { Receipt } from "../lib/replayTarget";

const html = (el: ReactElement) => renderToStaticMarkup(el);
const text = (s: string) => s.replace(/<[^>]+>/g, "");

const coupon: Receipt = {
  commit: "29fe61172dd583f5adb0220c26563328f964ab38",
  finishedAt: Date.UTC(2026, 11, 20, 14, 32, 11),
  elapsedMs: 3210,
  results: [
    {
      code: "SPRING25",
      original: "UnknownCouponError L23",
      candidate: "Coupon not recognized. Ask for another code.",
    },
    { code: "WELCOME10", original: "$10.80", candidate: "$10.80" },
    { code: "ANNUAL20", original: "$9.60", candidate: "$9.60" },
  ],
  detail: {
    key: "k",
    issue: "BLACKBOX-TEST-1",
    checkpoint: "d6c619d8c184",
    repo: "ffelten/orbit-billing",
    frame: "src/orbit/billing/coupons.py",
    method: "apply_coupon",
    line: 23,
    model: "gpt-6-luna",
    candidate: "def candidate(): pass",
    tests: "def test_incident(): pass",
    digest: "e67d",
    observed: true,
  },
};
const clockReceipt: Receipt = {
  ...coupon,
  commit: "reviewed-git-extract",
  results: [
    { code: "Incident", original: "RangeError L205", candidate: "—" },
    { code: "Control 1", original: "00:00:00", candidate: "00:00:00" },
    { code: "Control 2", original: "14:32:11", candidate: "14:32:11" },
  ],
  detail: {
    ...coupon.detail!,
    key: "public:BB-CLOCK",
    issue: "BB-CLOCK",
    checkpoint: "",
    repo: "Blackbox",
    frame: "display.ts",
    method: "clock",
    line: 205,
    digest: "",
  },
};
const card = (
  props: Partial<Parameters<typeof VerificationCard>[0]> = {},
): string =>
  html(
    createElement(VerificationCard, {
      run: { result: coupon, cached: true },
      pending: false,
      failure: "",
      engine: "Python",
      target: {
        repo: "ffelten/orbit-billing",
        frame: "src/orbit/billing/coupons.py",
        line: 23,
        href: "https://github.com/x#L23",
      },
      method: "Method text",
      note: "Run again reuses a result less than 10 minutes old.",
      ...props,
    }),
  );

describe("Demo verification card", () => {
  test("a passing receipt shows the result first, then the open method", () => {
    const out = card();
    const t = text(out);
    expect(out).toContain('id="ev-daytona"');
    expect(out).toMatch(/<h2[^>]*>Sandbox checks passed<\/h2>/);
    expect(t).not.toContain("Generate and verify a fix");
    expect(t).toContain("6 checks passed · Python");
    expect(t).toContain("2026-12-20 14:32:11 UTC · 3.21 s");
    expect(t).toContain("No change deployed");
    expect(t).toContain("Shared result");
    // The whole candidate text is rendered, wrapped rather than clipped.
    expect(t).toContain("Coupon not recognized. Ask for another code.");
    expect(t).toContain("UnknownCouponError L23");
    expect(t).toContain("2 controls unchanged");
    expect(t.indexOf("Incident input")).toBeLessThan(t.indexOf("WELCOME10"));
    // No table that could clip a column, no second Generate button.
    expect(out).not.toContain("<table");
    expect(out).not.toMatch(/<button[^>]*>[^<]*Generate and test/);
    // The method is open by default; each code block starts collapsed.
    // No model or vendor name.
    expect(t).toContain("Isolated sandbox · Python");
    expect(t.indexOf("6 checks passed")).toBeLessThan(
      t.indexOf("Method and generated code"),
    );
    expect(out).toMatch(
      /aria-expanded="true"[^>]*>(<svg[\s\S]*?<\/svg>)?Method and generated code/,
    );
    expect(t).toContain("Method text");
    expect(t).toContain("Candidate validation · Python");
    expect(t).toContain("Generated Python test");
    expect(out.match(/aria-expanded="false"/g)).toHaveLength(2);
    expect(t).not.toContain("def candidate");
    expect(t).not.toContain("def test_incident");
    expect(t).not.toMatch(/gpt|luna|daytona/i);
  });
  test("the method is open whether or not a receipt has loaded yet", () => {
    // Same uncontrolled Collapsible in every state, never keyed, so a
    // receipt that arrives later (or Full receipt navigation) keeps the
    // user's choice; the panels stay mounted across tabs.
    for (const out of [
      card({ run: undefined }),
      card({ pending: true }),
      card(),
    ])
      expect(out).toMatch(
        /<div data-state="open"[^>]*><button[^>]*aria-expanded="true"/,
      );
    const empty = text(card({ run: undefined }));
    expect(empty).toContain("How the sandbox test works");
    expect(empty).toContain("Method text");
    // No result: no code blocks and no pass claim.
    expect(empty).not.toMatch(/Candidate validation|Generated|checks passed/);
    const pending = text(card({ pending: true }));
    expect(pending).toContain("How the sandbox test works");
    expect(pending).not.toMatch(/Candidate validation|checks passed/);
    const src = readFileSync("components/Verification.tsx", "utf8");
    expect(src).toContain(
      '<Collapsible defaultOpen className="rounded-lg border px-3 py-1.5">',
    );
    // Nested code blocks keep their own closed default.
    expect(src).toContain("const [open, setOpen] = useState(false);");
  });
  test("the backend offline fallback is neutral in the Demo tab only", () => {
    expect(offlineFallback).toBe(
      "Daytona is offline. The recorded results are still available.",
    );
    const none = text(card({ run: undefined, failure: offlineFallback }));
    expect(none).toContain(
      "No verified run" +
        "The sandbox is offline. The recorded inputs remain in the Inputs tab.",
    );
    const previous = text(card({ failure: offlineFallback }));
    expect(previous).toContain(
      "Latest attempt: The sandbox is offline. The previous result is shown below.",
    );
    expect(previous).toContain("Previous run");
    for (const t of [none, previous]) expect(t).not.toMatch(/daytona/i);
    // Other messages pass through; a vendor name would still be replaced.
    expect(neutralFailure("Sandbox unavailable. Try again later.", false)).toBe(
      "Sandbox unavailable. Try again later.",
    );
    expect(neutralFailure("Daytona timed out in Daytona.", true)).toBe(
      "The sandbox timed out in the sandbox.",
    );
    // Team and guided cards still show the backend text unchanged.
    for (const f of ["components/CaseKit.tsx", "app/demo/Daytona.tsx"])
      expect(readFileSync(f, "utf8")).toMatch(
        /\{failure && <p className="text-destructive">\{failure\}<\/p>\}/,
      );
  });
  test("pending, failure and empty states never claim success", () => {
    for (const out of [
      card({ pending: true }),
      card({
        run: undefined,
        failure: "Sandbox unavailable. Try again later.",
      }),
      card({ run: undefined }),
      card({
        run: { result: { ...coupon, detail: undefined }, cached: false },
      }),
    ]) {
      expect(text(out)).not.toMatch(/checks passed|No change deployed/);
      expect(out).toContain('role="status"');
      expect(out).toContain('id="ev-daytona"');
    }
    expect(text(card({ pending: true }))).toContain(
      "Verifying in the sandbox…",
    );
    expect(
      text(card({ run: undefined, failure: "Sandbox unavailable." })),
    ).toMatch(/No verified run.*Sandbox unavailable\./);
    expect(text(card({ run: undefined }))).toContain(
      "Use Generate and test in the Investigation panel",
    );
    // A failed retry keeps the earlier receipt, labelled as such.
    const retry = text(card({ failure: "Sandbox unavailable." }));
    expect(retry).toContain("Latest attempt: Sandbox unavailable.");
    expect(retry).toContain("Previous run");
  });
  test("BB-CLOCK receipt shows only its public aliases", () => {
    const out = card({
      run: { result: clockReceipt, cached: true },
      engine: "Node.js + Next.js route",
      target: { repo: "Blackbox", frame: "display.ts", line: 205 },
    });
    const t = text(out);
    expect(t).toContain("12 checks passed");
    expect(t).toContain("RangeError L205");
    expect(t).toContain("—");
    // The generic "Incident" code is not repeated next to the heading.
    expect(t).not.toContain("Incident inputIncident");
    expect(out).not.toMatch(/lib\/incident|reviewed-git-extract|href=/);
  });
  const clockContext = {
    incident: "Out-of-range timestamp 9000000000000000",
    dash: "A literal em dash, the text the candidate displays. Not missing data.",
  };
  test("BB-CLOCK labels its input, the em dash and HTTP 500 → 200 when verified", () => {
    const t = text(
      card({
        run: { result: clockReceipt, cached: true },
        context: clockContext,
      }),
    );
    expect(t).toContain(
      "Incident inputOut-of-range timestamp 9000000000000000",
    );
    // The raw outcome stays, followed by what it means.
    expect(t).toContain("Candidate—A literal em dash");
    expect(t).toContain("Next.js route: HTTP 500 → 200");
    // A receipt the clock harness would not accept never claims HTTP 200.
    const unverified: Receipt = {
      ...clockReceipt,
      detail: { ...clockReceipt.detail!, digest: "abc" },
    };
    const u = text(
      card({
        run: { result: unverified, cached: true },
        context: clockContext,
      }),
    );
    expect(u).not.toContain("HTTP");
    expect(u).toContain("A literal em dash");
    // The em dash note only explains an actual em dash.
    const other: Receipt = {
      ...clockReceipt,
      results: [
        { code: "Incident", original: "RangeError L205", candidate: "Invalid" },
        ...clockReceipt.results.slice(1),
      ],
    };
    const o = text(
      card({ run: { result: other, cached: true }, context: clockContext }),
    );
    expect(o).toContain("Invalid");
    expect(o).not.toMatch(/em dash|HTTP/);
  });
  test("period labels start = end and reports controls in cents, raw values kept", () => {
    const period: Receipt = {
      ...coupon,
      results: [
        {
          code: "Incident",
          original: "ValueError L33",
          candidate: "Rejected: period must be at least one day",
        },
        { code: "Control 1", original: "1000", candidate: "1000" },
        { code: "Control 2", original: "-500", candidate: "-500" },
      ],
      detail: {
        ...coupon.detail!,
        issue: "BLACKBOX-TEST-2",
        frame: "src/orbit/billing/proration.py",
        method: "prorated_amount_cents",
        line: 33,
      },
    };
    const t = text(
      card({
        run: { result: period, cached: false },
        context: {
          incident: "period_start = period_end",
          controls: "Values in cents, returned by prorated_amount_cents.",
        },
      }),
    );
    expect(t).toContain("Incident inputperiod_start = period_end");
    expect(t).toContain(
      "2 controls unchangedValues in cents, returned by prorated_amount_cents.",
    );
    expect(t).toContain("Original and candidate: 1000");
    expect(t).toContain("Original and candidate: -500");
    expect(t).toContain("Rejected: period must be at least one day");
    expect(t).not.toMatch(/HTTP|em dash/);
  });
  test("without context (coupon, Team, guided) nothing is inferred", () => {
    const coupons = text(card());
    expect(coupons).toContain("Incident inputSPRING25");
    expect(coupons).not.toMatch(/HTTP|em dash|in cents|Out-of-range/);
    // Team and guided pages render Verification, which never adds labels.
    const team = text(
      html(
        createElement(Verification, {
          result: clockReceipt,
          status: "New run",
        }),
      ),
    );
    expect(team).toContain("RangeError L205");
    // Its runtime line is unchanged; only Demo labels are absent.
    expect(team).not.toMatch(/Next\.js route: HTTP|em dash|Out-of-range/);
  });
});

describe("receipt rows and inputs", () => {
  test("rows stack by container width and name both values", () => {
    const out = html(createElement(ReceiptRows, { rows: coupon.results }));
    expect(out).toMatch(/<dt[^>]*>Original<\/dt>/);
    expect(out).toMatch(/<dt[^>]*>Candidate<\/dt>/);
    expect(text(out)).toContain("Original and candidate: $10.80");
    // Long values wrap; nothing clips or scrolls sideways.
    expect(out).not.toMatch(
      /whitespace-nowrap|truncate|overflow-(auto|hidden|x)/,
    );
    expect(out.match(/\[overflow-wrap:anywhere\]/g)?.length).toBeGreaterThan(4);
    const changed = text(
      html(
        createElement(ReceiptRows, {
          rows: [
            coupon.results[0],
            { code: "X", original: "1", candidate: "2" },
          ],
        }),
      ),
    );
    expect(changed).toContain("Controls");
    expect(changed).toContain("Changed");
    expect(changed).not.toContain("unchanged");
  });
  test("Team and guided receipts use the same rows", () => {
    const out = html(
      createElement(Verification, { result: coupon, status: "New run" }),
    );
    expect(out).not.toContain("<table");
    expect(text(out)).toContain("Coupon not recognized. Ask for another code.");
    expect(text(out)).toContain("6 checks passed · Python · New run");
  });
  test("inputs show their data immediately, without a Show/Hide toggle", () => {
    const out = html(
      createElement(InputsCard, {
        id: "ev-inputs",
        source: "Recorded inputs · $12.00 order",
        title: "Coupon comparison",
        rows: [
          {
            key: "SPRING25",
            label: "SPRING25",
            outcome: "UnknownCouponError",
            incident: true,
          },
        ],
        note: "Only the invalid code raised the original error event.",
      }),
    );
    expect(out).toContain('id="ev-inputs"');
    expect(text(out)).toContain("SPRING25UnknownCouponError (incident)");
    expect(out).not.toMatch(/<button|aria-expanded|Show|Hide/);
  });
});

describe("Demo Details layout", () => {
  const demo = readFileSync("components/DemoMode.tsx", "utf8");
  const details = demo.slice(demo.indexOf("function Details("));
  test("keeps every citation target and one Generate action", () => {
    for (const id of ["ev-sentry", "ev-entire", "ev-inputs"])
      expect(details).toContain('id="' + id + '"');
    expect(details).toContain("<VerificationCard");
    expect(details).not.toContain("SandboxCard");
    expect(details).not.toContain("sandbox.replay");
    expect(details).toContain("<DecisionReplay neutral />");
    // The fault file comes first; other checkpoint files are expandable.
    expect(details.indexOf("Error site · L")).toBeLessThan(
      details.indexOf("<CollapsibleTrigger"),
    );
    expect(details).toContain("other changed");
    // Full receipt still scrolls to the sandbox card.
    expect(demo).toContain("goToEvidence(4)");
  });
  test("reuse note and case labels come only from Details", () => {
    expect(details).toContain(
      'note="Run again reuses a result less than 10 minutes old."',
    );
    expect(details).not.toContain("Results are shared for 10 minutes");
    // Labels only for period and clock; coupon gets none.
    expect(details).toMatch(
      /context=\{\s*c\.id === "period"[\s\S]*?: c\.id === "clock"[\s\S]*?: undefined\s*\}/,
    );
    expect(details).toContain(
      "Values in cents, returned by <code>{c.method}</code>.",
    );
    expect(details).toContain("Out-of-range timestamp");
    // The HTTP claim is derived from the receipt, never written in Details.
    expect(details).not.toContain("500");
  });
});
