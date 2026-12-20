import { expect, test } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ts from "typescript";
import {
  buildTypeScriptProgram,
  tsInstructions,
  withKnownCases,
} from "../lib/typescriptReplay";
import { parsePlan } from "../lib/replayPlan";
import { clock } from "../lib/incident";
import type { Target, Receipt } from "../lib/replayTarget";
import { verificationKind, verificationReport } from "../lib/verification";
import { wavBytes, sampleRate } from "../lib/voiceClip";
import { caseIds, caseReport, demoCases } from "../lib/demoCases";
import { teamReport } from "../lib/teamReport";
import { demo } from "../lib/incident";

// The reviewed two-line extract at lines 204-205 of lib/incident.ts.
const source =
  "export const clock = (time: string | number) =>\n  new Date(time).toISOString().slice(11, 19);\n";
const known = [
  { arg0: 9000000000000000 },
  { arg0: 0 },
  { arg0: "2026-12-20T14:32:11Z" },
];
const target: Target = {
  repo: "Xuefeng-Zhu/Blackbox",
  issue: "BLACKBOX-3",
  time: "2026-12-20T14:32:11Z",
  commit: "815d16776e87047f81251e1a255fb04087646b61",
  checkpoint: "",
  error: "RangeError",
  method: "clock",
  frame: "lib/incident.ts",
  line: 205,
  inputs: known,
};
// Luna sometimes adds expected outputs to cases. Known inputs replace them.
const luna = JSON.stringify({
  guard: "invalidDateDisplay:0",
  message: "Show a dash for invalid dates",
  cases: [
    JSON.stringify({ arg0: 8.64e15 + 1, expected: "RangeError" }),
    JSON.stringify({ arg0: 1, expected: "00:00:00" }),
    JSON.stringify({ arg0: 2, expected: "00:00:00" }),
  ],
});

test("clock renders an em dash for invalid dates and UTC time otherwise", () => {
  expect(clock("2026-12-20T14:32:11Z")).toBe("14:32:11");
  expect(clock(0)).toBe("00:00:00");
  expect(clock(9000000000000000)).toBe("—");
  expect(clock("not a date")).toBe("—");
  expect(clock(NaN)).toBe("—");
});

test("three known TypeScript inputs are authoritative cases", () => {
  const replaced = JSON.parse(withKnownCases(luna, target));
  expect(replaced.guard).toBe("invalidDateDisplay:0");
  expect(replaced.cases).toEqual(known.map((k) => JSON.stringify(k)));
  const plan = parsePlan(withKnownCases(luna, target), target);
  expect(plan.cases).toEqual(known);
  // Without the substitution the expected-output keys fail strict parsing.
  expect(() => parsePlan(luna, target)).toThrow();
});

test("substitution applies only to TypeScript with exactly three inputs", () => {
  expect(withKnownCases(luna, { ...target, frame: "src/a.py" })).toBe(luna);
  expect(withKnownCases(luna, { ...target, inputs: known.slice(0, 2) })).toBe(
    luna,
  );
  expect(withKnownCases(luna, { ...target, inputs: undefined })).toBe(luna);
  expect(() => withKnownCases("[]", target)).toThrow();
  expect(() => withKnownCases("not json", target)).toThrow();
});

test("strict checks and guard validation still apply after substitution", () => {
  const with_ = (patch: object) =>
    withKnownCases(JSON.stringify({ ...JSON.parse(luna), ...patch }), target);
  expect(() => parsePlan(with_({ message: "x" }), target)).toThrow();
  expect(() => parsePlan(with_({ guard: "" }), target)).toThrow();
  const plan = (guard: string) => parsePlan(with_({ guard }), target);
  expect(() =>
    buildTypeScriptProgram(source, target, plan("eval:0"), 203),
  ).toThrow("Unsupported guard");
  expect(() =>
    buildTypeScriptProgram(source, target, plan("zero:1"), 203),
  ).toThrow("Invalid TypeScript plan");
  expect(() =>
    parsePlan(with_({ guard: "zero:0; process.exit()" }), target),
  ).toThrow();
  expect(() =>
    buildTypeScriptProgram(source, target, plan("zero:0 || true"), 203),
  ).toThrow("Invalid TypeScript plan");
  expect(() =>
    buildTypeScriptProgram(
      source,
      { ...target, method: "a.b" },
      plan("zero:0"),
      203,
    ),
  ).toThrow("Invalid TypeScript plan");
});

test("Luna is told to use invalidDateDisplay:0 and omit expected outputs", () => {
  expect(tsInstructions).toContain("invalidDateDisplay:0");
  expect(tsInstructions).toMatch(/Never add expected/);
});

test("the sandbox script writes a TypeScript route handler", () => {
  const plan = parsePlan(withKnownCases(luna, target), target);
  const program = buildTypeScriptProgram(source, target, plan, 203);
  expect(program.script).toContain('dir + "route.ts"');
  expect(program.script).not.toContain("route.js");
  expect(program.script).toContain('"\\n".repeat(203)');
  expect(program.outcome).toBe("—");
  expect(program.candidate).toContain('return "—"');
});

test("the generated test reproduces RangeError at L205 and passes offline", () => {
  const plan = parsePlan(withKnownCases(luna, target), target);
  const program = buildTypeScriptProgram(source, target, plan, 203);
  const dir = mkdtempSync(join(tmpdir(), "blackbox-ts-"));
  try {
    const src = "\n".repeat(203) + source;
    const compiled = ts.transpileModule(src, {
      fileName: "subject.ts",
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        inlineSourceMap: true,
        inlineSources: true,
      },
    });
    writeFileSync(join(dir, "subject.mjs"), compiled.outputText);
    writeFileSync(
      join(dir, "check.mjs"),
      program.tests
        .replace('"./subject"', '"./subject.mjs"')
        .replace(
          /await compare\(invoke, true\);$/,
          "console.log(JSON.stringify(await compare(invoke, true)));",
        ),
    );
    const run = spawnSync(
      process.execPath,
      ["--enable-source-maps", "check.mjs"],
      { cwd: dir, encoding: "utf8", timeout: 20000 },
    );
    expect(run.stderr).toBe("");
    expect(run.status).toBe(0);
    expect(JSON.parse(run.stdout)).toEqual([
      ["00:00:00", "00:00:00"],
      ["14:32:11", "14:32:11"],
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// Use the real generated code so exports are checked against duplication.
const generated = buildTypeScriptProgram(
  source,
  target,
  parsePlan(withKnownCases(luna, target), target),
  203,
);
const count = (text: string, part: string) => text.split(part).length - 1;
const receipt = (frame: string): Receipt => ({
  commit: target.commit,
  finishedAt: Date.UTC(2026, 11, 20),
  elapsedMs: 1234,
  results: [
    { code: "Incident", original: "RangeError L205", candidate: "—" },
    { code: "Control 1", original: '"00:00:00"', candidate: '"00:00:00"' },
    { code: "Control 2", original: '"14:32:11"', candidate: '"14:32:11"' },
  ],
  detail: {
    key: "k",
    issue: target.issue,
    checkpoint: "",
    repo: target.repo,
    frame,
    method: "clock",
    line: 205,
    model: "gpt-6-luna",
    candidate: frame.endsWith(".py")
      ? "def checked_apply_coupon(*, amount_cents, code):\n    return 1"
      : generated.candidate,
    tests: frame.endsWith(".py")
      ? "def test_incident():\n    return []"
      : generated.tests,
    digest: "d",
    observed: true,
  },
});

test("verification labels match the language and the checks that ran", () => {
  const tsKind = verificationKind(receipt("lib/incident.ts"));
  expect(tsKind.language).toBe("TypeScript");
  expect(tsKind.checks).toBe(12);
  expect(tsKind.summary).toMatch(/6 in Node\.js, 6 through a Next\.js route/);
  expect(verificationKind(receipt("app/page.tsx")).language).toBe("TypeScript");
  const py = verificationKind(receipt("src/orbit/billing/coupons.py"));
  expect([py.language, py.checks, py.testLabel]).toEqual([
    "Python",
    6,
    "Generated Python test",
  ]);
  const tsReport = verificationReport(receipt("lib/incident.ts"));
  expect(tsReport).toContain("~~~ts");
  expect(tsReport).toContain("Daytona verification · TypeScript");
  expect(tsReport).not.toMatch(/python|test_incident/i);
  expect(tsReport).toContain("Save the pinned original module as subject.ts.");
  expect(tsReport).toMatch(/separate ES module/);
  expect(tsReport).toMatch(/TypeScript support and source maps/);
  expect(verificationReport(receipt("app/page.tsx"))).toContain("subject.tsx");
  // d.tests already defines the candidate wrapper. Print it exactly once.
  expect(generated.tests).toContain(generated.candidate);
  expect(count(tsReport, "async function checked(")).toBe(1);
  expect(count(tsReport, "async function invoke(")).toBe(1);
  const pyReport = verificationReport(receipt("src/orbit/billing/coupons.py"));
  expect(pyReport).toContain("~~~python");
  expect(pyReport).toContain("test_incident()");
  expect(count(pyReport, "def checked_apply_coupon(")).toBe(1);
  expect(count(pyReport, "def test_incident(")).toBe(1);
});

test("browser WAV wrapper produces a 16 kHz mono PCM container", () => {
  const pcm = new Int16Array([1, -1, 300]).buffer;
  const view = new DataView(wavBytes(pcm));
  const text = (at: number) =>
    String.fromCharCode(...new Uint8Array(view.buffer, at, 4));
  expect([text(0), text(8), text(36)]).toEqual(["RIFF", "WAVE", "data"]);
  expect(view.getUint32(24, true)).toBe(sampleRate);
  expect(view.getUint16(22, true)).toBe(1);
  expect(view.getUint32(40, true)).toBe(6);
  expect(view.getInt16(44 + 4, true)).toBe(300);
});

test("Demo Mode has exactly the three public cases with scoped exports", () => {
  expect(caseIds).toEqual(["coupon", "period", "clock"]);
  const turns = [
    {
      question: "What failed?",
      text: "A coupon [Sentry]",
      model: "gpt-6-luna",
    },
  ];
  const coupon = caseReport(demoCases.coupon, "", turns);
  const period = caseReport(
    demoCases.period,
    "\n\n## Daytona verification\n\nok",
    [],
  );
  expect(coupon).toContain(demoCases.coupon.issue);
  expect(coupon).toContain("What failed?");
  expect(coupon).toContain("Not run in this session.");
  expect(coupon).not.toContain(demoCases.period.issue);
  expect(period).toContain(demoCases.period.checkpoint);
  expect(period).not.toContain(demoCases.coupon.issue);
  expect(period).not.toContain("What failed?");
  expect(demoCases.coupon.matched && demoCases.period.matched).toBe(true);
  // Homepage share links; the legacy guided pages remain separate.
  expect([demoCases.coupon.share, demoCases.period.share]).toEqual([
    "/#case=coupon",
    "/#case=period",
  ]);
  expect([
    demoCases.coupon.guide,
    demoCases.period.guide,
    demoCases.clock.guide,
  ]).toEqual(["/demo", "/demo/period", undefined]);
  // BB-CLOCK: synthetic aliases, date only, no Entire, no public links.
  const c = demoCases.clock;
  expect([c.share, c.source, c.matched, c.time]).toEqual([
    "/#case=clock",
    "extract",
    false,
    "2026-12-20",
  ]);
  expect([c.checkpoint, c.commit, c.release]).toEqual([
    undefined,
    undefined,
    undefined,
  ]);
  const clockExport = caseReport(c, "", []);
  expect(clockExport).toContain("No Entire checkpoint");
  expect(clockExport).not.toMatch(/https?:|coupon|orbit|python/i);
  expect(JSON.stringify(c)).not.toMatch(/https?:|coupon|orbit|lib\/incident/i);
  expect(JSON.stringify(demoCases)).not.toMatch(/BLACKBOX-3|lib\/incident\.ts/);
});

test("team export contains only the team incident and its receipt", () => {
  const team = {
    ...demo,
    id: "TEAM-1",
    title: "Team error",
    evidence: undefined,
  };
  const text = teamReport(team, receipt("lib/incident.ts"), []);
  expect(text).toContain("TEAM-1");
  expect(text).toContain("Daytona verification · TypeScript");
  expect(count(text, "async function checked(")).toBe(1);
  const demoExport = caseReport(
    demoCases.coupon,
    verificationReport(receipt("lib/incident.ts")),
    [],
  );
  expect(count(demoExport, "async function checked(")).toBe(1);
  expect(text).not.toMatch(/BLACKBOX-TEST|INC-042/);
});
