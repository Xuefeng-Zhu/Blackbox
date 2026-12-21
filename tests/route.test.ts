import { afterEach, expect, test, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Landing from "../components/landing/Landing";
import { hostedSignIn } from "../app/hosted";
import {
  demoEntry,
  gateScript,
  landingCases,
  navigateEvent,
  workspaceIntent,
} from "../lib/route";
import { demoCases, readCase, recordedInputs } from "../lib/demoCases";
import { caseHash, personas, readRoom } from "../lib/demoTriage";
import { checkpoint, decisionReplay, event } from "../lib/publicRun";
// hosted.tsx renders the workspace; these tests only need its sign-in.
vi.mock("../components/Workspace", () => ({ default: () => null }));
afterEach(() => vi.unstubAllGlobals());
const room = "0b9a6f4e-2c1d-4e8f-9a7b-3c2d1e0f9a8b";
const read = (p: string) => readFileSync(p, "utf8");

test("guest / shows the landing; case, room and auth callbacks open the workspace", () => {
  for (const hash of [
    "",
    "#",
    "#how",
    "#cases",
    "#top",
    "#notcase=1",
    "#xroom=1",
  ])
    expect(workspaceIntent(hash)).toBe(false);
  for (const hash of [
    "#case=coupon",
    "#case=clock",
    "#case=period&room=" + room,
    "#room=" + room,
    "#case=unknown",
  ])
    expect(workspaceIntent(hash)).toBe(true);
  expect(workspaceIntent("", "?code=abc&state=xyz")).toBe(true);
  expect(workspaceIntent("", "?state=xyz")).toBe(false);
  // Invite fragments keep the room and the case.
  const invite = "#case=clock&room=" + room;
  expect([readCase(invite), readRoom(invite)]).toEqual(["clock", room]);
  expect(demoEntry).toBe("/#case=coupon");
  expect(demoEntry).toBe("/" + caseHash("coupon"));
});

test("the inline gate marks only workspace URLs before first paint", () => {
  const run = (hash: string, search = "") => {
    const attrs: Record<string, string> = {};
    const parent = { setAttribute: (k: string, v: string) => (attrs[k] = v) };
    new Function("document", "location", gateScript)(
      { currentScript: { parentElement: parent } },
      { hash, search },
    );
    return attrs["data-view"];
  };
  expect(run("#case=clock&room=" + room)).toBe("workspace");
  expect(run("", "?code=1")).toBe("workspace");
  expect(run("#how")).toBeUndefined();
  expect(run("")).toBeUndefined();
  // No current script (client render): nothing happens, nothing throws.
  expect(() =>
    new Function("document", "location", gateScript)(
      { currentScript: null },
      { hash: "#case=coupon", search: "" },
    ),
  ).not.toThrow();
  expect(read("app/globals.css")).toContain(
    '.bb-view[data-view="workspace"] > [data-landing]',
  );
});

test("landing case rows link straight into each public case without a room", () => {
  const rows = landingCases();
  expect(rows.map((r) => [r.id, r.href, r.issue])).toEqual([
    ["coupon", "/#case=coupon", "BLACKBOX-TEST-1"],
    ["period", "/#case=period", "BLACKBOX-TEST-2"],
    ["clock", "/#case=clock", "BB-CLOCK"],
  ]);
  for (const r of rows) {
    expect(r.href).not.toContain("room");
    expect(r.title).toBe(demoCases[r.id].title);
    expect(workspaceIntent(r.href.slice(1))).toBe(true);
  }
});

test("page is a server component with SRE metadata; the landing stands alone", () => {
  const page = read("app/page.tsx");
  expect(page).not.toContain('"use client"');
  expect(page).toMatch(/export const metadata/);
  expect(page).toContain("From alert to handoff");
  expect(page).toContain("Incident response for SRE teams");
  expect(page).toMatch(/openGraph: \{[^}]*title,[^}]*description: share/);
  expect(page).not.toMatch(/by voice|voice first/i);
  const home = read("app/home.tsx");
  // The landing renders before and without any Convex or WorkOS provider.
  expect(home).toMatch(/if \(!client\)\s*return intent \?/);
  expect(home).toContain("isAuthenticated || intent");
  expect(home).toContain("!user && !intent");
  expect(home).toContain(
    'type={typeof window === "undefined" ? "text/javascript" : "text/plain"}',
  );
  const landing = read("components/landing/Landing.tsx");
  expect(landing).not.toMatch(
    /from "convex|@workos|useQuery|getUserMedia|autoPlay/,
  );
  expect(landing).toContain('src="/demo/briefing.mp3"');
  expect(existsSync("public/demo/briefing.mp3")).toBe(true);
  const recorder = read("components/landing/Recorder.tsx");
  expect(recorder).toContain('role="img"');
  expect(recorder).not.toMatch(/waveform|VOICE|ASSEMBLYAI/);
  for (const label of [
    "SENTRY ISSUE",
    "RELEASE EVIDENCE",
    "SANDBOX CHECKS",
    "HANDOFF REPORT",
  ])
    expect(recorder).toContain(label);
  expect(read("components/landing/landing.module.css")).toContain(
    "prefers-reduced-motion",
  );
  // Workspace logo returns to the landing in place; guided pages remain.
  const ws = read("components/Workspace.tsx");
  expect(ws).toContain('history.pushState(null, "", "/")');
  expect(ws).toContain("new Event(navigateEvent)");
  expect(navigateEvent).toBe("blackbox:navigate");
  expect(
    existsSync("app/demo/page.tsx") && existsSync("app/demo/period/page.tsx"),
  ).toBe(true);
});

test("hero leads with the SRE workflow; voice is an optional briefing below it", () => {
  const landing = read("components/landing/Landing.tsx");
  expect(landing).toContain("Incident response for SRE teams");
  expect(landing).toMatch(/From alert <span>to handoff\.<\/span>/);
  expect(landing.replace(/\s+/g, " ")).toContain(
    "Trace a Sentry issue to the release, reproduce the failure and test a fix in a sandbox. Hand the next engineer the evidence in one report.",
  );
  expect(landing).not.toMatch(/Voice first|Investigate incidents by voice/i);
  // shadcn/ui primitives: Button links via asChild, Badge and Separator.
  expect(landing).toContain('from "@/components/ui/button"');
  expect(landing).toMatch(/<Button asChild[^>]*>\s*<a href=\{demoEntry\}>/);
  expect(landing).toContain('href="#how"');
  expect(landing).toContain('from "@/components/ui/badge"');
  expect(landing).toContain('from "@/components/ui/separator"');
  // Order: hero, then the #how trail with the briefing, then #cases.
  const hero = landing.indexOf('id="hero-title"');
  const how = landing.indexOf('id="how"');
  const audio = landing.indexOf("<Briefing />");
  const cases = landing.indexOf('id="cases"');
  expect(hero).toBeGreaterThan(-1);
  expect(hero).toBeLessThan(how);
  expect(how).toBeLessThan(audio);
  expect(audio).toBeLessThan(cases);
  expect(
    landing.slice(landing.indexOf("export default function Landing"), how),
  ).not.toMatch(/<audio|Briefing \/>|Play briefing|voice/i);
  // No room keys, no unsupported operational claims.
  expect(landing).not.toMatch(/room=|roomKey/);
  expect(landing).not.toMatch(
    /auto-?deploy|root cause|proves? (?:the )?cause|recover(?:y|s|ed)|pag(?:e|es|ing) (?:the|on-call)|PagerDuty/i,
  );
  expect(landing).toContain("Nothing is deployed.");
  expect(landing).toContain("The tests passed. Why did checkout fail?");
  expect(landing).toContain("Listen to the incident briefing");
  expect(landing).toContain("Choose an incident to investigate.");
  expect(landing).toContain("It does not prove the change caused the error.");
});

test("the hero and README link to the same YouTube walkthrough", () => {
  const html = renderToStaticMarkup(createElement(Landing));
  const hero = html.slice(
    html.indexOf('id="hero-title"'),
    html.indexOf('id="how"'),
  );
  const url = read("README.md").match(
    /\]\((https:\/\/youtu\.be\/[\w-]{11})\)/,
  )?.[1];
  expect(url).toBeDefined();
  const video = hero.split(`href="${url}"`)[1]?.split("</a>")[0];
  expect(video).toContain('target="_blank"');
  expect(video).toContain('rel="noopener noreferrer"');
  expect(video).toContain("Watch video (90s)");
  expect(hero).toContain(`href="${demoEntry}"`);
});

test("the incident trail uses only the public coupon record", () => {
  const landing = read("components/landing/Landing.tsx");
  for (const src of ["@/lib/publicRun", "@/lib/demoCases"])
    expect(landing).toContain('from "' + src + '"');
  expect(landing).toContain('recordedInputs("coupon")');
  // Invalid coupon plus two controls, recorded at this revision.
  expect(
    recordedInputs("coupon").map((r) => [r.label, r.outcome, r.incident]),
  ).toEqual([
    [event.coupon, event.error, true],
    ["WELCOME10", "$10.80", false],
    ["ANNUAL20", "$9.60", false],
  ]);
  // The release matches the checkpoint and the session's test expected it.
  expect(demoCases.coupon.matched).toBe(true);
  expect(event.release.endsWith(checkpoint.commit)).toBe(true);
  const test = decisionReplay.frames.find((f) => f.label === "Test");
  expect(test?.file).toBe("tests/billing/test_coupons.py");
  expect(test?.detail).toContain("pytest.raises");
  expect(personas[0].role).toBe("On-call SRE");
  expect(demoCases.coupon.share).toBe("/#case=coupon");
  // Each case row shows its own evidence source.
  expect(landing).toContain("sourceLabel[demoCases[c.id].source]");
  expect(Object.values(demoCases).map((c) => c.source)).toEqual([
    "entire",
    "entire",
    "extract",
  ]);
});

test("landing gutters, headline, audio sync and invite scoping regressions", () => {
  const css = read("components/landing/landing.module.css");
  // Gutters and section spacing beat the .root section reset.
  expect(css).toMatch(/\.root \.hero,\s*\.root \.section,/);
  expect(css).toMatch(/\.root \.section \{[^}]*padding-block/);
  expect(css).toMatch(/\.title span \{[^}]*display: block/);
  expect(css).toMatch(/\.title span \{[^}]*white-space: nowrap/);
  // Shared buttons and badges keep the landing palette.
  expect(css).toMatch(/\.root \.primary \{[^}]*background: var\(--ink\)/);
  expect(css).toMatch(/\.root \.tech \{/);
  // Case rows use the compact two-column grid at every width, so metadata
  // can never starve the title column.
  expect(css).toMatch(
    /\.cases a,\s*\.example \{[^}]*grid-template-columns: minmax\(0, 1fr\) 22px;/,
  );
  expect(css).toMatch(
    /\.caseId,\s*\.caseTitle,\s*\.exampleTitle,\s*\.caseMeta \{[^}]*grid-column: 1;/,
  );
  expect(css).toMatch(
    /\.cases \.arrow,\s*\.example \.arrow \{[^}]*grid-column: 2;[^}]*grid-row: 1 \/ 4;/,
  );
  expect(
    css.match(/grid-template-columns:[^;]*(?:9\.5rem|auto 22px)/),
  ).toBeNull();
  for (const block of css.split("@media").slice(1))
    expect(block.slice(0, block.indexOf("\n}"))).not.toMatch(
      /\.cases a|\.caseId|\.caseTitle|\.caseMeta|grid-column|grid-row/,
    );
  expect(css).not.toMatch(
    /\.case(?:Title|Id|Meta) \{[^}]*(?:text-overflow|word-break)/,
  );
  const landing = read("components/landing/Landing.tsx");
  for (const e of ["loadedmetadata", "durationchange", "timeupdate", "ended"])
    expect(landing).toContain('"' + e + '"');
  expect(landing).toContain("el.pause();");
  expect(landing).not.toContain("max={duration || 1}");
  const triage = read("components/DemoTriage.tsx");
  // The invite link shows only for its own room; failures stay with theirs.
  expect(triage).toContain("invite && invite.room === room.room");
  expect(triage).toContain("navigator.clipboard?.writeText");
  expect(triage).toMatch(/error\.room === room\.room/);
  expect(triage).toMatch(
    /if \(current\(target, caseId\)\) void run\(task, caseId\);/,
  );
});
test("landing header shows Sign in beside Open demo only when WorkOS is configured", () => {
  const fetchSpy = vi.fn();
  vi.stubGlobal("fetch", fetchSpy);
  const header = (html: string) =>
    html.slice(html.indexOf("<header"), html.indexOf("</header>"));
  // Unconfigured installs: no Sign in anywhere, Open demo unchanged.
  const plain = header(renderToStaticMarkup(createElement(Landing)));
  expect(plain).not.toMatch(/Sign in/);
  expect(plain).toContain('href="/#case=coupon"');
  // Configured: a real keyboard-focusable button, directly before Open demo.
  const start = vi.fn();
  const html = header(
    renderToStaticMarkup(createElement(Landing, { signIn: start })),
  );
  expect(html).toMatch(
    /<button data-slot="button"[^>]*type="button"[^>]*>Sign in<\/button><a href="\/#case=coupon"[^>]*>Open demo/,
  );
  const button = html.match(/<button[^>]*>Sign in/)?.[0] ?? "";
  expect(button).not.toMatch(
    / disabled(?:=""|[ >])| tabindex="-1"| aria-hidden/,
  );
  // Rendering never starts sign-in or touches the network.
  expect(start).not.toHaveBeenCalled();
  expect(fetchSpy).not.toHaveBeenCalled();
  // The hero still promises a demo without sign-in.
  expect(
    renderToStaticMarkup(createElement(Landing, { signIn: start })),
  ).toContain("No sign-in required.");
});
test("landing Sign in starts existing WorkOS login; unconfigured branches have none", () => {
  const home = read("app/home.tsx").replace(/\s+/g, " ");
  // No Convex or no WorkOS client id: the plain landing, no Sign in.
  expect(home).toContain("const landing = <Landing />;");
  expect(home).toMatch(/if \(!client\) return intent \? .*?: \( landing \);/);
  expect(home).toMatch(/if \(!id\) return intent \? .*?: \( landing \);/);
  // Hosted: the /api/session login the workspace already uses.
  expect(home).toContain("<Landing signIn={hostedSignIn} />");
  expect(home).toContain("isAuthenticated || intent ? ( <HostedWorkspace />");
  // Local AuthKit: the provider's own signIn redirect.
  expect(home).toMatch(
    /if \(!user && !intent\) return \( <Landing signIn=\{\(\) => signIn\(\)/,
  );
  // Signed-in users keep the workspace with sign out.
  expect(home).toContain(
    "signOut({ returnTo: process.env.NEXT_PUBLIC_WORKOS_REDIRECT_URI })",
  );
  const hosted = read("app/hosted.tsx");
  expect(hosted).toContain(
    'export const hostedSignIn = () => redirect("login");',
  );
  expect(hosted).toContain(
    'await redirect(isAuthenticated ? "logout" : "login");',
  );
  const landing = read("components/landing/Landing.tsx");
  expect(landing).not.toMatch(/\/api\/session|fetch\(|@workos/);
});
test("hosted Sign in posts login to /api/session and follows the WorkOS URL", async () => {
  const assign = vi.fn();
  const alert = vi.fn();
  vi.stubGlobal("window", { location: { assign }, alert });
  const fetchSpy = vi.fn(async () => ({
    ok: true,
    json: async () => ({ url: "https://auth.example/authorize?state=s" }),
  }));
  vi.stubGlobal("fetch", fetchSpy);
  await hostedSignIn();
  expect(fetchSpy).toHaveBeenCalledTimes(1);
  const [path, init] = fetchSpy.mock.calls[0] as unknown as [
    string,
    RequestInit,
  ];
  expect(path).toBe("/api/session");
  expect(init.method).toBe("POST");
  expect(JSON.parse(String(init.body))).toEqual({ action: "login" });
  expect(assign).toHaveBeenCalledWith("https://auth.example/authorize?state=s");
  expect(alert).not.toHaveBeenCalled();
  // WorkOS unavailable: one clear message, the landing stays.
  assign.mockClear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: false, json: async () => ({}) })),
  );
  await hostedSignIn();
  expect(assign).not.toHaveBeenCalled();
  expect(alert).toHaveBeenCalledWith(
    "WorkOS is unavailable. Please try again.",
  );
});
test("Sign in stays visible beside Open demo down to 320px", () => {
  const css = read("components/landing/landing.module.css");
  expect(css).toMatch(/\.root \.signIn \{[^}]*color: var\(--ink\)/);
  expect(css).toMatch(
    /\.root \.signIn:hover \{[^}]*color: var\(--safety-ink\)/,
  );
  expect(css).toMatch(/\.open,\s*\.root \.signIn \{[^}]*flex-shrink: 0/);
  // Only the quiet section links hide on small screens.
  for (const rule of css.match(/[^{}]+\{[^}]*display: none[^}]*\}/g) ?? [])
    expect(rule).not.toMatch(/signIn|\.open|\.brand|\.links/);
  expect(css).toMatch(
    /@media \(max-width: 400px\) \{[\s\S]*?\.brand \{[^}]*font-size: 16px/,
  );
  // The shared orange focus outline covers the button.
  expect(css).toMatch(
    /\.root button:focus-visible[^{]*\{[^}]*outline: 3px solid var\(--safety\)/,
  );
});
