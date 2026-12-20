import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import {
  createElement,
  type ComponentProps,
  type FunctionComponent,
} from "react";
import { renderToStaticMarkup } from "react-dom/server";
import QueueLayout, {
  createQueueReveal,
  drawerQuery,
} from "../components/QueueLayout";
import {
  QueueFilters,
  QueueNotice,
  QueueRow,
} from "../components/QueueControls";
import { TriageToolbar } from "../components/TriageControls";
import { DemoQueue, DemoTriageBar } from "../components/DemoTriage";
import {
  CaseLinkStatus,
  CopyLinkButton,
  caseShareUrl,
} from "../components/CaseLink";
import { caseIds } from "../lib/demoCases";
import { initialRoom } from "../lib/demoTriage";
import { defaultFilter, queueCounts } from "../lib/triage";

const read = (p: string) => readFileSync(p, "utf8");
const css = read("app/globals.css");
// Body of the first rule whose selector list is exactly `selector` (after a
// closing brace, comment or the start of a layer).
const rule = (selector: string) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = css.match(new RegExp("[{}/]\\s*" + escaped + " \\{([^}]*)\\}"));
  expect(m, selector).not.toBeNull();
  return m![1];
};
const html = (el: Parameters<typeof renderToStaticMarkup>[0]) =>
  renderToStaticMarkup(el);
const noop = () => {};

describe("queue layout: desktop sidebar and Radix sheet", () => {
  test("desktop markup: labelled sidebar, one detail slot, unique names", () => {
    let pick: unknown;
    // children go in as createElement's third argument.
    const Layout = QueueLayout as FunctionComponent<
      Omit<ComponentProps<typeof QueueLayout>, "children">
    >;
    const out = html(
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
    // Server/first render is the desktop sidebar: no sheet, not inert.
    expect(out).not.toContain('role="dialog"');
    expect(out).not.toContain("inert");
    expect(out).not.toContain("ql-trigger");
    const side = out.match(/<aside id="([^"]+)"[^>]*aria-labelledby="([^"]+)"/);
    expect(side).not.toBeNull();
    expect(out).toMatch(
      new RegExp('<h2 id="' + side![2] + '" class="ql-title">Incidents</h2>'),
    );
    expect(out).toMatch(
      new RegExp(
        'aria-label="Collapse Incidents" aria-controls="' +
          side![1] +
          '" aria-expanded="true"',
      ),
    );
    expect(out).toMatch(/<div class="ql-scroll"><p>QUEUE<\/p><\/div>/);
    expect(out).toMatch(/<div class="ql-main"><p>DETAIL<\/p><\/div>/);
    expect(out.match(/DETAIL/g)).toHaveLength(1);
    // Collapse is a shared shadcn button (Radix tooltip trigger).
    expect(out).toContain('data-slot="button"');
    const names = [...out.matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(names).size).toBe(names.length);
  });

  test("small screens use a Radix sheet instead of a hand-made drawer", () => {
    const src = read("components/QueueLayout.tsx");
    // Detail rendered once, in the same slot in every mode: never remounted.
    expect(src.match(/\{children\}/g)).toHaveLength(1);
    expect(src).toMatch(
      /<div className="ql-main">\s*\{narrow && \(\s*<Sheet open=\{open\} onOpenChange=\{setOpen\}>/,
    );
    for (const s of [
      "<SheetTrigger asChild>",
      'side="left"',
      'closeLabel={"Close " + label}',
      "<SheetTitle",
      "<SheetDescription",
      'aria-label={"Show " + label + " (" + count + ")"}',
      "inert={collapsed || undefined}",
      // The sheet opens on the incident that is already open.
      '[aria-selected="true"]',
      "onOpenAutoFocus",
    ])
      expect(src).toContain(s);
    // Radix owns Escape, focus trap, scroll lock and focus return now.
    for (const s of ["lockScroll", "trapTarget", "ql-scrim", 'e.key === "Tab"'])
      expect(src).not.toContain(s);
    // Widening with the sheet open resets to the expanded desktop sidebar.
    expect(src).toMatch(
      /if \(open && !narrow\) \{\s*setOpen\(false\);\s*setCollapsed\(false\);/,
    );
    // Collapse/expand move focus to the control that replaces the clicked one.
    expect(src).toMatch(/refocus\.current = "rail";\s*setCollapsed\(true\)/);
    expect(src).toMatch(
      /refocus\.current = "collapse";\s*setCollapsed\(false\)/,
    );
    // The sidebar scroll position survives sheet close and breakpoints.
    expect(src).toContain("el.scrollTop = scrollTop.current");
    // The labelled sheet close button comes from the shared primitive.
    expect(read("components/ui/sheet.tsx")).toContain(
      '<span className="sr-only">{closeLabel}</span>',
    );
    // The JS breakpoint matches the CSS layout breakpoint.
    expect(drawerQuery).toBe("(max-width: 900px)");
    expect(css).toMatch(
      /@media \(max-width: 900px\) \{\s*\.ql,\s*\.ql\.ql-collapsed/,
    );
  });

  test("Demo and Team keep queue state in the parent, so the sheet can unmount", () => {
    const demo = read("components/DemoMode.tsx");
    const team = read("components/TeamMode.tsx");
    const queue = read("components/DemoTriage.tsx");
    for (const src of [demo, team]) {
      expect(src).toContain("<QueueLayout");
      expect(src).toMatch(/sidebar=\{\(pick\) =>/);
    }
    // Filters and the invite panel are held by useDemoQueue in DemoMode.
    expect(queue).toContain("export function useDemoQueue(");
    expect(queue).toContain("useState<QueueFilter>(defaultFilter)");
    expect(demo).toContain("const queue = useDemoQueue(room, active);");
    expect(demo).toMatch(/queue=\{queue\}\s*onPick=\{pick\}/);
    expect(team).toContain("useState<QueueFilter>(defaultFilter)");
    // Selecting a row closes the small-screen sheet.
    expect(queue).toMatch(/selectCase\(i\.id as DemoCaseId\);\s*onPick\(\);/);
    expect(team).toMatch(/setSelected\(i\.id\);\s*pick\(\);/);
    // Switching case remounts the detail, ending the previous investigation
    // and any live voice session; collapsing does not (children stay put).
    expect(demo).toMatch(/<CaseView\s+key=\{active\}/);
    expect(team).toMatch(/<TeamCase\s+key=\{JSON\.stringify\(\[\s*d\.id,/);
    expect(team).toContain("<TriageBar key={d.id}");
    // Both sidebars reuse the presentational queue controls.
    for (const src of [queue, team]) {
      expect(src).toContain("<QueueFilters");
      expect(src).toContain("<QueueRow");
    }
    expect(queue).toContain('searchLabel="Search demo cases"');
    expect(team).toContain('searchLabel="Search incidents"');
    // The aside is the only labelled landmark for each queue.
    expect(queue).not.toContain('aria-label="Demo incident queue"');
    expect(team).not.toContain('aria-label="Team incident queue"');
  });

  test("sidebar CSS: sticky desktop column and two-column detail at 1280 px", () => {
    expect(rule(".ql")).toContain(
      "grid-template-columns: clamp(248px, 21vw, 296px) minmax(0, 1fr)",
    );
    const side = rule(".ql-side");
    expect(side).toContain("position: sticky;");
    expect(side).toContain("top: 12px;");
    expect(side).toContain("max-height: calc(100dvh - 24px);");
    expect(rule(".ql-scroll")).toContain("overflow-y: auto;");
    expect(css).toMatch(/\.ql-collapsed \.ql-side \{\s*display: none;/);
    expect(css).toContain("container-type: inline-size;");
    expect(rule(".ql-main .ws-split")).toContain(
      "grid-template-columns: minmax(0, 1.44fr) minmax(340px, 1fr);",
    );
    expect(css).toMatch(
      /@container \(max-width: 780px\) \{\s*\.ql-main \.ws-split,\s*\.ql-main \.ws-grid \{/,
    );
    // At 1280 px: main padding clamp(24px, 3.2vw, 55px) and the sidebar
    // clamp(248px, 21vw, 296px) leave room above the 780 px breakpoint.
    const vw = 1280;
    const pad = Math.min(55, Math.max(24, 0.032 * vw));
    const sidebar = Math.min(296, Math.max(248, 0.21 * vw));
    const detail = vw - 2 * pad - sidebar - 20;
    expect(detail).toBeGreaterThan(780);
    expect((detail - 18) / 2.44).toBeGreaterThanOrEqual(340);
    // The old hand-made drawer CSS is gone.
    for (const s of [
      ".ql-scrim",
      ".ql-open",
      "translateX(-105%)",
      ".dq-toggle",
    ])
      expect(css).not.toContain(s);
  });
});

describe("shared queue controls", () => {
  const items = [
    {
      id: "A-1",
      title: "Checkout failed",
      environment: "test",
      error: "ValueError",
      time: "2026-12-19T00:00:00Z",
      status: "open" as const,
      owner: null,
      updatedAt: 1,
      version: 0,
      linked: true,
    },
  ];
  test("filters: labelled search and Radix selects with non-empty values", () => {
    const out = html(
      createElement(QueueFilters, {
        filter: defaultFilter,
        setFilter: noop,
        counts: queueCounts(items, null),
        searchLabel: "Search incidents",
        placeholder: "Search…",
      }),
    );
    expect(out).toContain('type="search"');
    expect(out).toContain('aria-label="Search incidents"');
    expect(out).toContain('data-slot="input-group"');
    for (const label of ["Filter by status", "Filter by owner"])
      expect(out).toMatch(
        new RegExp('role="combobox"[^>]*aria-label="' + label + '"'),
      );
    // Radix Select forbids empty item values: every filter has a sentinel.
    const src = read("components/QueueControls.tsx");
    expect(src).not.toMatch(/<SelectItem value=""/);
    for (const v of ["active", "all", "mine", "unassigned"])
      expect(src).toContain('<SelectItem value="' + v + '"');
    expect(src).toContain("<SelectGroup>");
  });

  test("rows: listbox options with a status badge and orange selection", () => {
    const row = (selected: boolean) =>
      html(
        createElement(QueueRow, {
          selected,
          title: "Checkout failed",
          status: "investigating",
          meta: "A-1 · test",
          owner: "Unassigned",
          onSelect: noop,
        }),
      );
    expect(row(true)).toMatch(
      /<button[^>]*role="option"[^>]*aria-selected="true"/,
    );
    expect(row(false)).toContain('aria-selected="false"');
    expect(row(true)).toContain("aria-selected:bg-brand-soft");
    expect(row(true)).toMatch(/data-slot="badge"[^>]*>Investigating</);
    // No nested buttons inside a row.
    expect(row(true).match(/<button/g)).toHaveLength(1);
    const notice = html(
      createElement(
        QueueNotice as FunctionComponent<
          Omit<ComponentProps<typeof QueueNotice>, "children">
        >,
        { action: "Show all", onAction: noop, status: true },
        "A-1 is outside current filters.",
      ),
    );
    expect(notice).toContain('role="status"');
    expect(notice).toContain(">Show all</button>");
  });
});

describe("triage toolbar", () => {
  const base = {
    label: "Owner and status",
    owner: "Unassigned",
    busy: false,
    onStatus: noop,
    reassign: {
      label: "Reassign to a teammate",
      group: "Teammates",
      options: [{ id: "u1", name: "Grace Hopper" }],
      pick: noop,
    },
    history: { summary: "History (1)", entries: [] },
  };
  test("status is a Radix toggle group; reopen only for closed states", () => {
    const open = html(
      createElement(TriageToolbar, { ...base, status: "investigating" }),
    );
    expect(open).toContain('role="region" aria-label="Owner and status"');
    expect(open).toMatch(/role="radiogroup"[^>]*aria-label="Status"/);
    expect(open.match(/role="radio"/g)).toHaveLength(4);
    expect(open).toMatch(/aria-checked="true"[^>]*>Investigating</);
    expect(open).not.toContain(">Reopen<");
    const resolved = html(
      createElement(TriageToolbar, { ...base, status: "resolved" }),
    );
    expect(resolved).toContain(">Reopen</button>");
    // Busy disables every status choice.
    const busy = html(
      createElement(TriageToolbar, { ...base, status: "open", busy: true }),
    );
    expect(busy.match(/role="radio"[^>]*disabled=""/g)).toHaveLength(4);
  });

  test("owner actions and the reassign select", () => {
    const out = html(
      createElement(TriageToolbar, {
        ...base,
        status: "open",
        assignMe: noop,
      }),
    );
    expect(out).toContain(">Assign to me</button>");
    expect(out).not.toContain(">Unassign</button>");
    expect(out).toMatch(
      /role="combobox"[^>]*aria-label="Reassign to a teammate"/,
    );
    expect(out).toContain("Reassign…");
    // The history disclosure is a Collapsible trigger.
    expect(out).toMatch(/aria-expanded="false"[^>]*>.*History \(1\)/);
    const team = read("components/TeamMode.tsx");
    expect(team).toContain("<TriageToolbar");
    expect(team).toContain(
      "const base = { issue: d.id, version: triage.version };",
    );
  });
});

describe("demo queue and triage bar", () => {
  const triage = initialRoom();
  const room = {
    room: "r1",
    joined: false,
    persisted: true,
    actor: "avery" as const,
    setActor: noop,
    leave: noop,
  };
  const actions = {
    busy: false,
    error: null,
    dismiss: noop,
    change: async () => true,
    reset: async () => "done" as const,
  };
  const queue = (inviteLink: string | null) => ({
    filter: defaultFilter,
    setFilter: noop,
    invite: inviteLink
      ? { room: "r1", caseId: "coupon" as const, copied: true }
      : null,
    inviteLink,
    openInvite: noop,
    closeInvite: noop,
  });
  const render = (inviteLink: string | null = null) =>
    html(
      createElement(DemoQueue, {
        active: "period",
        triage,
        ready: true,
        room,
        actions,
        queue: queue(inviteLink),
      } as ComponentProps<typeof DemoQueue>),
    );
  test("persona select, filters, rows, invite; reset moved to the menu", () => {
    const out = render();
    expect(out).toMatch(/<label[^>]*for="dq-actor"[^>]*>.*Acting as<\/label>/);
    expect(out).toMatch(/<button[^>]*role="combobox"[^>]*id="dq-actor"/);
    expect(out).toContain('aria-label="Search demo cases"');
    expect(out).toMatch(/role="listbox" aria-label="Demo cases"/);
    expect(out.match(/role="option"/g)).toHaveLength(3);
    const selected = out.match(/aria-selected="true"[^>]*>(.*?)<\/button>/);
    expect(selected?.[1]).toContain("BLACKBOX-TEST-2");
    expect(out).toContain("Invite teammate");
    // Reset lives in the workspace menu now, not the sidebar.
    expect(out).not.toContain("Reset demo");
    expect(out).not.toContain('aria-haspopup="dialog"');
    expect(out).not.toContain("Leave room");
    expect(out).not.toContain('id="dq-invite"');
  });
  test("invite panel is a labelled field with the copied note", () => {
    const out = render("https://example.test/#case=coupon&room=r1");
    expect(out).toContain('id="dq-invite"');
    expect(out).toMatch(/<label[^>]*for="dq-invite-link"/);
    expect(out).toMatch(/id="dq-invite-link"[^>]*readOnly=""|readonly=""/i);
    expect(out).toContain("Copied. ");
  });
  test("reset asks with an AlertDialog bound to one room", () => {
    const src = read("components/DemoTriage.tsx");
    expect(src).not.toContain("confirm(");
    expect(src).toContain(
      "<AlertDialogTitle>Reset demo triage?</AlertDialogTitle>",
    );
    // All three cases; verification results and chat are kept.
    expect(src).toContain(
      "Reset owners and status for all three demo cases? Verification\n            results and chat stay.",
    );
    // The dialog only shows for the room it was opened for, and the
    // action can't run while the room is loading or busy.
    expect(src).toContain("const open = !!room && room === menu?.room;");
    expect(src).toContain("disabled={!menu?.ready || menu.busy}");
    expect(src).toContain("void menu.reset(room).then(onResult);");
    // Focus returns to the menu button after the dialog closes.
    expect(src).toMatch(
      /onCloseAutoFocus=\{\(e\) => \{\s*e\.preventDefault\(\);\s*returnFocus\(\);/,
    );
    // The reset itself refuses a room other than the one confirmed.
    expect(src).toMatch(
      /!expected \|\|\s*latest\.current\.room !== expected \|\|\s*room\.room !== expected/,
    );
    expect(src).toMatch(/return "stale";/);
    const bar = html(
      createElement(DemoTriageBar, {
        caseId: "coupon",
        triage: triage.coupon,
        actor: "avery",
        ready: true,
        actions,
      } as ComponentProps<typeof DemoTriageBar>),
    );
    expect(bar).toContain('aria-label="Demo owner and status"');
    expect(bar).toMatch(
      /role="combobox"[^>]*aria-label="Reassign to a demo persona"/,
    );
    expect(bar).toContain("separate from Daytona verification");
  });
});

describe("design system wiring", () => {
  test("Tailwind v3 with tokens, animate plugin and cn()", () => {
    expect(css).toMatch(
      /@tailwind base;\s*@tailwind components;\s*@tailwind utilities;/,
    );
    for (const t of ["--primary:", "--brand:", "--ring:", "--radius: 0.5rem"])
      expect(css).toContain(t);
    const config = read("tailwind.config.ts");
    expect(config).toContain('import animate from "tailwindcss-animate"');
    expect(config).toContain("plugins: [animate]");
    expect(config).toContain('sans: ["var(--sans)"');
    expect(read("lib/utils.ts")).toContain("twMerge(clsx(inputs))");
  });

  test("no broad element selectors that fight Tailwind or portals", () => {
    const sheets = [
      css,
      read("app/demo/demo.css"),
      read("app/demo/oncall.module.css"),
      read("app/demo/decision.module.css"),
      read("app/demo/daytona.module.css"),
    ];
    for (const s of sheets) {
      // Bare element rules (not scoped under a class).
      expect(s).not.toMatch(
        /(^|[}\n,])\s*(button|input|select|h1|h2|h3|nav|header|main|section|dialog|ol|li|ul)(:[a-z-]+[^{,]*)?\s*[{,]/,
      );
      expect(s).not.toMatch(/\n\s*\.grid\s*\{/);
      // --accent belongs to shadcn (HSL channels), never a hex colour.
      expect(s).not.toMatch(/--accent:\s*#/);
      expect(s).not.toMatch(/var\(--accent\)/);
    }
    // Overlay primitives portal to <body>, which carries the font variables.
    expect(read("app/layout.tsx")).toMatch(
      /<body className=\{sans\.variable \+ " " \+ mono\.variable\}>/,
    );
  });

  test("shadcn files use Tailwind v3 syntax", () => {
    for (const f of ["field", "input-group"]) {
      const src = read("components/ui/" + f + ".tsx");
      for (const v4 of [
        "@container/",
        "@md/",
        "shadow-xs",
        "has-data-[",
        "nth-last-2:",
        '"[.border',
      ])
        expect(src, f + " " + v4).not.toContain(v4);
    }
  });

  test("workspace menu, integrations and notices are Radix/shadcn", () => {
    const ws = read("components/Workspace.tsx");
    for (const s of [
      "<DropdownMenu open={menu} onOpenChange={setMenu}>",
      "<DropdownMenuTrigger asChild>",
      "<DropdownMenuGroup>",
      "<DialogTrigger asChild>",
      "<DialogTitle>Integrations</DialogTitle>",
      "<DialogDescription",
      "<Table",
    ])
      expect(ws).toContain(s);
    // Radix handles outside clicks and Escape; no hand-made menu remains.
    expect(ws).not.toMatch(/ws-menu|addEventListener\("pointerdown"|showModal/);
  });
  test("voice dialog keeps its native lifecycle but uses shared primitives", () => {
    const oncall = read("app/demo/OnCall.tsx");
    expect(oncall).toContain("dialog.showModal();");
    expect(oncall).toContain("onCancel={close}");
    expect(oncall).toContain("<Checkbox");
    expect(oncall).toContain("<Textarea");
    expect(oncall).not.toMatch(/<button|<textarea|type="checkbox"/);
    // No portalled primitives inside the native top-layer dialog.
    for (const src of [oncall, read("app/demo/LiveAgent.tsx")])
      expect(src).not.toMatch(
        /@\/components\/ui\/(select|tooltip|dropdown-menu|dialog|sheet|alert-dialog)"/,
      );
    const live = read("app/demo/LiveAgent.tsx");
    expect(live).not.toContain("<button");
    expect(live).toContain("disabled={!canSample(true) || stale}");
  });

  test("guided demos use the shared primitives", () => {
    const replay = read("app/demo/Replay.tsx");
    const period = read("app/demo/period/page.tsx");
    const decision = read("app/demo/DecisionReplay.tsx");
    for (const src of [replay, period, decision, read("app/demo/Daytona.tsx")])
      expect(src).not.toContain("<button");
    expect(replay).toContain('<ToggleGroup\n                    type="single"');
    expect(replay).toContain('aria-label="Coupon input"');
    expect(decision).toContain('aria-label="Entire session actions"');
    expect(decision).toContain("<ToggleGroupItem");
    expect(period).toContain("<Button asChild");
    // Legacy pages render OnCall without triage.
    expect(period).not.toContain("triage");
    expect(replay).not.toContain("triage");
  });
});

describe("workspace navigation", () => {
  test("reveal reaches only the queue that is mounted now", () => {
    const slot = createQueueReveal();
    const calls: string[] = [];
    // Nothing mounted (e.g. Team still loading): a no-op, never a menu.
    expect(() => slot.reveal()).not.toThrow();
    const offA = slot.register(() => calls.push("a"));
    slot.reveal();
    // Re-registering (collapsed changed) replaces the previous function,
    // and a stale cleanup can't remove the newer one.
    const offB = slot.register(() => calls.push("b"));
    offA();
    slot.reveal();
    offB();
    slot.reveal();
    expect(calls).toEqual(["a", "b"]);
  });
  const ws = read("components/Workspace.tsx");
  const demo = read("components/DemoMode.tsx");
  const layout = read("components/QueueLayout.tsx");
  test("cases are chosen only in the sidebar, never in the header menu", () => {
    for (const s of [
      "DropdownMenuRadioGroup",
      "DropdownMenuRadioItem",
      "selectCase",
      "caseIds",
      "Demo incidents",
      "Copy link to this case",
    ])
      expect(ws, s).not.toContain(s);
  });
  test("Incidents tab and breadcrumb reveal the real sidebar", () => {
    // The tab no longer opens the account menu.
    const tab = ws.match(/<Button[^>]*?ws-tab-active[\s\S]*?>\s*Incidents/);
    expect(tab).not.toBeNull();
    expect(tab![0]).not.toContain("setMenu");
    expect(tab![0]).not.toContain("aria-haspopup");
    expect(tab![0]).toContain("onClick={queue.reveal}");
    expect(ws).toContain("const [queue] = useState(createQueueReveal);");
    expect(ws).toContain("<QueueRevealContext value={queue}>");
    // Both modes render inside the reveal slot.
    expect(ws).toMatch(
      /<QueueRevealContext value=\{queue\}>\s*\{team \? \(\s*<TeamMode[\s\S]*?<DemoMode onMenu=\{setDemo\} \/>[\s\S]*?<\/QueueRevealContext>/,
    );
    expect(demo).toContain("const showQueue = useQueueReveal();");
    expect(demo).toMatch(/onClick=\{showQueue\}\s*>\s*Incidents/);
    expect(demo).not.toContain("openCases");
    // The mounted queue registers itself: expand when collapsed, open the
    // sheet on small screens, else focus the open incident.
    expect(layout).toContain("const slot = useContext(QueueRevealContext);");
    expect(layout).toMatch(
      /if \(window\.matchMedia\(drawerQuery\)\.matches\) \{[\s\S]*?setOpen\(true\);\s*\} else if \(collapsed\) \{\s*refocus\.current = "queue";\s*setCollapsed\(false\);\s*\} else focusQueue\(panel\.current\);/,
    );
    expect(layout).toContain("return slot.register(reveal);");
    expect(layout).toContain("if (current === fn) current = null;");
    expect(layout).toContain(
      'if (target === "queue") return focusQueue(panel.current);',
    );
    // A sheet opened by reveal returns focus to the tab or breadcrumb.
    expect(layout).toMatch(
      /onCloseAutoFocus=\{\(e\) => \{[\s\S]*?const back = opener\.current;[\s\S]*?back\.focus\(\);/,
    );
  });
  test("demo menu: workspace label, Team sign-in, walkthrough, reset", () => {
    const menu = ws.slice(ws.indexOf("<DropdownMenuContent"));
    const demoPart = menu.slice(menu.indexOf(") : ("));
    const teamPart = menu.slice(0, menu.indexOf(") : ("));
    expect(demoPart).toMatch(/<Check[^>]*\/>\s*Demo workspace/);
    expect(demoPart).toMatch(
      /\{canSignIn && \(\s*<DropdownMenuItem onSelect=\{\(\) => account\.toggle\(\)\}>\s*<LogIn aria-hidden \/> Sign in to Team workspace/,
    );
    expect(demoPart).toContain('href={demoCases[current].guide ?? "/demo"}');
    expect(demoPart).toContain("Guided walkthrough");
    // BB-CLOCK has no guide: the fallback names the coupon case.
    expect(demoPart).toMatch(
      /\{demoCases\[current\]\.guide\s*\? "Guided walkthrough"\s*: "Coupon walkthrough"\}/,
    );
    // Reset opens the confirmation (never resets directly) and is
    // disabled until the room is ready and idle.
    expect(demoPart).toMatch(
      /disabled=\{!canReset\}\s*onSelect=\{\(\) => \{\s*resetChosen\.current = true;/,
    );
    expect(ws).toContain(
      "const canReset = !!demo?.room && demo.ready && !demo.busy;",
    );
    expect(ws).not.toMatch(/demo\??\.reset\(/);
    expect(ws).toContain("setConfirmRoom(demo.room);");
    expect(ws).toContain(
      "if (confirmRoom && confirmRoom !== demo?.room) setConfirmRoom(null);",
    );
    expect(ws).toContain("returnFocus={() => menuButton.current?.focus()}");
    // Team: isolated label and sign out only, no demo actions.
    expect(teamPart).toContain("Team workspace · isolated");
    expect(teamPart).toContain("Sign out");
    for (const s of ["Reset demo", "Guided walkthrough", "Demo workspace"])
      expect(teamPart).not.toContain(s);
    expect(ws).toMatch(/\{!team && \(\s*<DemoResetDialog/);
    // Demo Mode shares a stable reset that uses the latest actions.
    expect(demo).toContain(
      "onMenu?.({ room: room.room, ready, busy: actions.busy, reset });",
    );
    expect(demo).toContain("useEffect(() => () => onMenu?.(null), [onMenu]);");
  });
});

describe("copy case link", () => {
  test("public share URL per case, never the demo room", () => {
    for (const id of caseIds) {
      const url = caseShareUrl(id, "https://blackbox.test");
      expect(url).toBe("https://blackbox.test/#case=" + id);
      expect(url).not.toContain("room");
    }
    const src = read("components/CaseLink.tsx");
    expect(src).not.toContain("readRoom");
    expect(src).not.toContain("location.hash");
    // State belongs to one case and is dropped when the case changes.
    expect(src).toContain("if (copy && copy.id !== id) setCopy(null);");
    const demo = read("components/DemoMode.tsx");
    expect(demo).toContain("const link = useCaseLink(c.id);");
    // Next to Export in the detail header.
    expect(demo).toMatch(
      /Export\s*<\/Button>\s*<CopyLinkButton link=\{link\} \/>\s*<\/div>\s*<\/div>\s*<CaseLinkStatus link=\{link\} \/>/,
    );
    // The action row wraps instead of overflowing on small phones.
    expect(demo).toContain(
      "flex flex-wrap gap-3 max-[650px]:w-full max-[650px]:gap-2 max-[650px]:[&>*]:flex-[1_1_auto]",
    );
  });
  const state = (copied: boolean | null) => ({
    copy: {
      id: "period" as const,
      url: "https://blackbox.test/#case=period",
      copied,
    },
    start: noop,
    clear: noop,
  });
  test("button and an always-mounted live region", () => {
    const button = html(createElement(CopyLinkButton, { link: state(null) }));
    expect(button).toMatch(/<button[^>]*>.*Copy link<\/button>/);
    expect(button).toContain('aria-describedby="case-link-status"');
    const idle = html(
      createElement(CaseLinkStatus, {
        link: { copy: null, start: noop, clear: noop },
      }),
    );
    expect(idle).toMatch(/<p id="case-link-status" role="status"[^>]*><\/p>/);
    expect(idle).not.toContain('case-link"');
    const copied = html(createElement(CaseLinkStatus, { link: state(true) }));
    expect(copied).toContain("Case link copied.");
    expect(copied).not.toContain('id="case-link"');
  });
  test("selectable fallback when the clipboard is unavailable", () => {
    const out = html(createElement(CaseLinkStatus, { link: state(false) }));
    expect(out).toMatch(/role="status"[^>]*>Couldn.*copy it\.<\/p>/);
    expect(out).toMatch(/<label[^>]*for="case-link"/);
    expect(out).toMatch(/id="case-link"[^>]*readOnly=""|readonly=""/i);
    expect(out).toContain('value="https://blackbox.test/#case=period"');
    expect(out).not.toContain("room=");
  });
});

describe("mobile workspace header (<= 900 px)", () => {
  const ws = read("components/Workspace.tsx");
  const demo = read("components/DemoMode.tsx");
  // Body of the first media block containing `marker`.
  const media = (query: string, marker: string) => {
    const blocks = css.split("@media " + query + " {").slice(1);
    const block = blocks.find((b) => b.includes(marker));
    expect(block, query + " " + marker).toBeDefined();
    return block!.slice(0, block!.indexOf("\n  }\n"));
  };
  test("one Incidents control: the sheet trigger with its count", () => {
    // Same breakpoint as the queue sheet (drawerQuery).
    expect(drawerQuery).toBe("(max-width: 900px)");
    const narrow = media("(max-width: 900px)", ".ws-tab-incidents");
    expect(narrow).toMatch(
      /\.ws \.ws-tab-incidents,\s*\.bb-crumb \.bb-crumb-parent \{\s*display: none;/,
    );
    expect(ws).toContain(
      'className={cn(tab, "ws-tab-active ws-tab-incidents")}',
    );
    // Breadcrumb keeps only the case ID there.
    expect(demo).toContain(
      'className="bb-crumb-parent font-normal text-foreground/75"',
    );
    expect(demo).toMatch(
      /<span aria-hidden className="bb-crumb-parent">\s*\/\s*<\/span>\s*\{c\.issue\}/,
    );
    // The sheet trigger still shows the label and count.
    const layout = read("components/QueueLayout.tsx");
    expect(layout).toMatch(
      /className="ql-trigger"[\s\S]*?<ListFilter[^>]*\/> \{label\}\s*<Badge variant="brand"[^>]*>\s*\{count\}/,
    );
  });
  test("phones: Integrations moves into the workspace menu", () => {
    const phone = media("(max-width: 650px)", ".ws-tab-integrations");
    expect(phone).toMatch(/\.ws \.ws-tab-integrations \{\s*display: none;/);
    expect(phone).toContain("padding-bottom: 10px;");
    expect(ws).toContain('className={cn(tab, "ws-tab-integrations")}');
    expect(ws).toContain(
      "<Dialog open={integrations} onOpenChange={setIntegrations}>",
    );
    // Shown in the menu only where the tab is hidden, for both modes.
    const menu = ws.slice(ws.indexOf("<DropdownMenuContent"));
    expect(menu).toMatch(
      /<DropdownMenuGroup className="hidden \[@media\(max-width:650px\)\]:block">[\s\S]*?integrationsChosen\.current = true;[\s\S]*?Integrations/,
    );
    expect(menu.indexOf("integrationsChosen.current = true")).toBeGreaterThan(
      menu.lastIndexOf("Reset demo"),
    );
    // Opens after the menu closes; focus returns to the menu button when
    // the tab is hidden.
    expect(ws).toMatch(
      /if \(integrationsChosen\.current\) \{\s*integrationsChosen\.current = false;\s*e\.preventDefault\(\);\s*setIntegrations\(true\);/,
    );
    expect(ws).toMatch(
      /if \(integrationsTab\.current\?\.getClientRects\(\)\.length\) return;\s*e\.preventDefault\(\);\s*menuButton\.current\?\.focus\(\);/,
    );
  });
});

describe("workspace copy", () => {
  const ws = read("components/Workspace.tsx");
  const demo = read("components/DemoMode.tsx");
  test("integrations describe issues with repeats and plural team incidents", () => {
    expect(ws).toContain(
      "Demo Mode uses three controlled test issues, including their later controlled repeat events.",
    );
    expect(ws).toContain("reads only your organization's imported incidents.");
    expect(ws).not.toContain("three controlled test events");
    expect(ws).not.toMatch(/imported incident[^s]/);
  });
  test("reset failure points to the workspace menu", () => {
    expect(ws).toContain(
      "Could not reset demo triage. Try Reset demo again from the workspace menu.",
    );
    expect(ws).not.toContain("Incidents sidebar");
  });
  test("sandbox badge never claims a shipped fix", () => {
    expect(demo).not.toContain("Fix verified");
    expect(demo).toMatch(
      /title="Daytona · No change deployed"\s*>\s*Sandbox checks passed\s*<span className="sr-only"> · Daytona · No change deployed<\/span>/,
    );
  });
});
