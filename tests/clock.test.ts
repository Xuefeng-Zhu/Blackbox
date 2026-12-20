import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { convexTest } from "convex-test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import {
  clockHarness,
  resultSummary,
  verificationReport,
} from "../lib/verification";
import { voiceReplay } from "../lib/voiceReplay";
import { caseReport, demoCases } from "../lib/demoCases";
const modules = import.meta.glob("../convex/**/*.ts");
const sandbox = vi.hoisted(() => ({
  exec: vi.fn(),
  delete: vi.fn(),
  create: vi.fn(),
  close: vi.fn(),
}));
vi.mock("@daytona/sdk", () => ({
  Daytona: class {
    v2 = { create: sandbox.create };
    close = sandbox.close;
  },
}));
const generate = vi.hoisted(() => vi.fn());
vi.mock("openai", () => ({
  default: class {
    responses = { create: generate };
  },
}));
const fetchStub = vi.fn();
const visitor = "6f1c2a4e-8b3d-4c5e-9a7f-1b2c3d4e5f60";
// Private provenance of the real event and extract. None may leave the server.
const privateMarkers = [
  /Xuefeng/i,
  /815d1677/,
  /7908838958/,
  /8b6ad4c0/,
  /a59f75aa/,
  /new Date\(time\)\.toISOString/,
  /lib\/incident\.ts/,
  /blackbox@/i,
];
const expectSafe = (value: unknown) => {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  for (const marker of privateMarkers) expect(text).not.toMatch(marker);
};
// Luna may add expected outputs; the known inputs replace its cases.
const plan = (guard = "invalidDateDisplay:0") => ({
  status: "completed",
  model: "gpt-6-luna",
  output_text: JSON.stringify({
    guard,
    message: "Show a dash for invalid dates",
    cases: [JSON.stringify({ arg0: 1, expected: "—" }), "{}", "{}"],
  }),
});
const passing = JSON.stringify([
  ["00:00:00", "00:00:00"],
  ["14:32:11", "14:32:11"],
]);
beforeEach(() => {
  vi.stubEnv("DAYTONA_API_KEY", "server-only-value");
  vi.stubEnv("OPENAI_API_KEY", "test-only");
  vi.stubEnv("PUBLIC_DEMO_QA", "enabled");
  vi.stubEnv("WORKOS_ORG_ID", "test-team");
  vi.stubGlobal("fetch", fetchStub);
  generate.mockResolvedValue(plan());
  sandbox.create.mockResolvedValue(sandbox);
  sandbox.exec.mockResolvedValue({ exitCode: 0, stdout: passing });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

test("BB-CLOCK runs the hashed extract at L205 in Node and Next.js, with a redacted receipt", async () => {
  const t = convexTest(schema, modules);
  const fresh = await t.action(api.daytona.replay, { clock: true });
  expect(fresh.cached).toBe(false);
  // No third-party source lookup for the pinned case.
  expect(fetchStub).not.toHaveBeenCalled();
  const request = generate.mock.calls[0][0];
  expect(request.instructions).toContain("invalidDateDisplay:0");
  const input = JSON.parse(request.input);
  expect(input).toMatchObject({
    exception: "RangeError",
    method: "clock",
    line: 205,
    file: "display.ts",
    checkpoint: "",
    knownInputs: [
      { arg0: 9000000000000000 },
      { arg0: 0 },
      { arg0: "2026-12-20T14:32:11Z" },
    ],
  });
  expect(input.source).toMatch(/^204 \| export const clock/);
  expect(input.source).toContain("TARGET 205 |   new Date(time)");
  expectSafe({ ...input, source: "", targetBranch: "" });
  expect(sandbox.create).toHaveBeenCalledWith(
    "blackbox-next-16-5-3",
    expect.objectContaining({ networkPolicy: { blockAll: true } }),
  );
  const argv: string[] = sandbox.exec.mock.calls[0][0].argv;
  expect(argv.slice(0, 2)).toEqual(["node", "--enable-source-maps"]);
  expect(argv[4]).toContain('dir + "route.ts"');
  expect(argv[4]).toContain('"\\n".repeat(203)');
  expect(argv[4]).toContain(
    'const cases = [[9000000000000000],[0],["2026-12-20T14:32:11Z"]]',
  );
  expect(sandbox.delete).toHaveBeenCalledOnce();
  const { result } = fresh;
  expect(result.results).toEqual([
    { code: "Incident", original: "RangeError L205", candidate: "—" },
    { code: "Control 1", original: "00:00:00", candidate: "00:00:00" },
    { code: "Control 2", original: "14:32:11", candidate: "14:32:11" },
  ]);
  expect(result.commit).toBe("reviewed-git-extract");
  expect(result.detail).toMatchObject({
    key: "public:BB-CLOCK",
    issue: "BB-CLOCK",
    repo: "Blackbox",
    frame: "display.ts",
    checkpoint: "",
    digest: "",
    observed: true,
  });
  expect(result.detail?.candidate).toContain('return "—"');
  expectSafe(result);
  // Exports and voice use the same redacted receipt.
  const report = verificationReport(result);
  expect(report).toContain("No Entire checkpoint");
  expect(report).toContain("12 checks passed");
  expect(report).not.toContain("SHA-256");
  // The extract is private: no local rerun instructions in the export.
  expect(report).toContain("The original extract is private and not included");
  expect(report).toContain("use Generate and test in Blackbox");
  expect(report).not.toMatch(
    /Save the pinned original module|subject\.ts\. Save/,
  );
  expect(clockHarness(result)).toMatchObject({
    nodeChecks: 6,
    nextRouteChecks: 6,
    incidentHttp: "500 → 200",
  });
  expect(resultSummary(result.results, true)).toBe(
    "RangeError L205 → —. Controls unchanged: 00:00:00, 14:32:11. Shared result.",
  );
  expectSafe(caseReport(demoCases.clock, report, []));
  expect((await voiceReplay("en", async () => fresh)).text).toContain(
    "All 12 checks passed, 6 in Node.js and 6 through a Next.js route",
  );
  expect((await voiceReplay("zh", async () => fresh)).text).toContain(
    "12 项检查全部通过",
  );
  // Isolated storage: only the clock slot holds it, and it is cached.
  expect(await t.query(api.replays.latest, { clock: true })).toEqual(result);
  expect(await t.query(api.replays.latest, {})).toBeNull();
  expect(await t.query(api.replays.latest, { period: true })).toBeNull();
  const row = await t.run((ctx) => ctx.db.query("sandboxRuns").unique());
  expect([row?.last, row?.period, row?.team, row?.teamOrg]).toEqual([
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
  expectSafe(row);
  expect(await t.action(api.daytona.replay, { clock: true })).toEqual({
    ...fresh,
    cached: true,
  });
  expect(sandbox.create).toHaveBeenCalledOnce();
});

test("BB-CLOCK fails closed without the display guard, exact controls or a clean run", async () => {
  const cases: [string, () => void][] = [
    ["guard", () => generate.mockResolvedValue(plan("invalidDate:0"))],
    [
      "empty plan",
      () => generate.mockResolvedValue({ ...plan(), output_text: "{}" }),
    ],
    [
      "incomplete",
      () => generate.mockResolvedValue({ ...plan(), status: "incomplete" }),
    ],
    [
      "control",
      () =>
        sandbox.exec.mockResolvedValue({
          exitCode: 0,
          stdout: '[["00:00:00","00:00:00"],["14:32:12","14:32:12"]]',
        }),
    ],
    [
      "quoted control",
      () =>
        sandbox.exec.mockResolvedValue({
          exitCode: 0,
          stdout: '[["00:00:00","00:00:00"],["14:32:11 ","14:32:11 "]]',
        }),
    ],
    [
      "exit",
      () => sandbox.exec.mockResolvedValue({ exitCode: 1, stdout: passing }),
    ],
  ];
  for (const [, arrange] of cases) {
    vi.clearAllMocks();
    generate.mockResolvedValue(plan());
    sandbox.create.mockResolvedValue(sandbox);
    sandbox.exec.mockResolvedValue({ exitCode: 0, stdout: passing });
    arrange();
    const t = convexTest(schema, modules);
    await expect(t.action(api.daytona.replay, { clock: true })).rejects.toThrow(
      /could not/,
    );
    expect(await t.query(api.replays.latest, { clock: true })).toBeNull();
    if (sandbox.create.mock.calls.length)
      expect(sandbox.delete).toHaveBeenCalledOnce();
  }
  expect(fetchStub).not.toHaveBeenCalled();
});

test("the clock flag is guest-only, fixed and never combined with period or team", async () => {
  const t = convexTest(schema, modules);
  const team = { issue: "X", time: "t", checkpoint: "c" };
  for (const args of [
    { clock: true, period: true },
    { clock: true, period: false },
    { clock: false },
    { clock: true, team },
  ])
    await expect(t.action(api.daytona.replay, args)).rejects.toThrow(
      /one public case/,
    );
  await expect(
    t.action(api.daytona.replay, { clock: true, source: "x" } as never),
  ).rejects.toThrow();
  await expect(
    t.action(api.daytona.replay, { clock: true, inputs: [] } as never),
  ).rejects.toThrow();
  expect(generate).not.toHaveBeenCalled();
  expect(sandbox.create).not.toHaveBeenCalled();
  // A signed-in admin gets the same public run, never a team receipt.
  const admin = t.withIdentity({
    subject: "a",
    org_id: "test-team",
    role: "admin",
  });
  await admin.action(api.daytona.replay, { clock: true });
  const row = await t.run((ctx) => ctx.db.query("sandboxRuns").unique());
  expect(row?.clock?.detail?.key).toBe("public:BB-CLOCK");
  expect([row?.team, row?.teamOrg]).toEqual([undefined, undefined]);
});

test("BB-CLOCK shares the launch quota and leaves other receipts untouched", async () => {
  const t = convexTest(schema, modules);
  const now = Date.now();
  await t.run((ctx) =>
    ctx.db.insert("sandboxRuns", {
      starts: Array.from({ length: 24 }, (_, i) => now - 1000 - i),
      retryAt: 0,
    }),
  );
  await expect(t.action(api.daytona.replay, { clock: true })).rejects.toThrow(
    /limit/,
  );
  expect(generate).not.toHaveBeenCalled();
});

test("without a verified receipt, BB-CLOCK Q&A never asserts that checks passed", async () => {
  const t = convexTest(schema, modules);
  generate.mockResolvedValue({
    status: "completed",
    model: "gpt-6-luna",
    output_text: "No verified run [Sentry]",
  });
  await t.action(api.demoAsk.ask, {
    visitor,
    question: "Did it pass?",
    clock: true,
  });
  const { evidence } = JSON.parse(generate.mock.calls[0][0].input);
  expect(evidence.Daytona).toBeUndefined();
  expect(evidence.DaytonaStatus).toMatch(/No verified Daytona run/);
  expect(generate.mock.calls[0][0].input).not.toMatch(/checksPassed|500 → 200/);
  // A tampered or unrelated receipt is not a verified harness result.
  const good = {
    commit: "reviewed-git-extract",
    finishedAt: 1,
    elapsedMs: 1,
    results: [
      { code: "Incident", original: "RangeError L205", candidate: "—" },
      { code: "Control 1", original: "00:00:00", candidate: "00:00:00" },
      { code: "Control 2", original: "14:32:11", candidate: "14:32:11" },
    ],
    detail: {
      key: "public:BB-CLOCK",
      issue: "BB-CLOCK",
      checkpoint: "",
      repo: "Blackbox",
      frame: "display.ts",
      method: "clock",
      line: 205,
      model: "m",
      candidate: "c",
      tests: "t",
      digest: "",
      observed: true,
    },
  };
  expect(clockHarness(good)).not.toBeNull();
  expect(clockHarness(null)).toBeNull();
  expect(
    clockHarness({ ...good, results: good.results.slice(0, 2) }),
  ).toBeNull();
  expect(
    clockHarness({ ...good, detail: { ...good.detail, digest: "x" } }),
  ).toBeNull();
  expect(
    clockHarness({
      ...good,
      results: [
        good.results[0],
        good.results[1],
        { ...good.results[2], candidate: "—" },
      ],
    }),
  ).toBeNull();
});

test("result summaries never double sentence punctuation", () => {
  expect(
    resultSummary(
      [
        {
          original: "UnknownCouponError L23",
          candidate: "Ask for another code.",
        },
        { original: "$10.80", candidate: "$10.80" },
        { original: "$9.60", candidate: "$9.60" },
      ],
      false,
    ),
  ).toBe(
    "UnknownCouponError L23 → Ask for another code. Controls unchanged: $10.80, $9.60. New run.",
  );
});

test("public Q&A for BB-CLOCK uses only synthetic, case-scoped evidence", async () => {
  const t = convexTest(schema, modules);
  await t.action(api.daytona.replay, { clock: true });
  generate.mockResolvedValue({
    status: "completed",
    model: "gpt-6-luna",
    output_text: "RangeError [Sentry]",
  });
  const reply = await t.action(api.demoAsk.ask, {
    visitor,
    question: "Why did the clock crash?",
    clock: true,
  });
  expect(reply.text).toContain("[Sentry]");
  const request = generate.mock.calls.at(-1)![0];
  expect(request.instructions).toMatch(/no Entire checkpoint/i);
  expect(request.instructions).toContain("Next.js route handler");
  const { evidence } = JSON.parse(request.input);
  expect(evidence.Sentry).toMatchObject({
    issue: "BB-CLOCK",
    location: "display.ts:205",
    date: "2026-12-20",
  });
  expect(evidence.Entire).toBeUndefined();
  expect(evidence.Daytona.detail.digest).toBe("");
  // Only a matching verified receipt carries the enforced harness facts.
  expect(evidence.Daytona.harness).toEqual({
    checksPassed: 12,
    nodeChecks: 6,
    nextRouteChecks: 6,
    incidentHttp: "500 → 200",
    incident: "RangeError at display.ts:205 → —",
    controlsUnchanged: ["00:00:00", "14:32:11"],
  });
  expect(evidence.DaytonaStatus).toBeUndefined();
  expect(request.instructions).toContain(
    "6 Node.js checks and 6 Next.js route checks",
  );
  expect(request.input).not.toMatch(
    /coupon|orbit|apply_coupon|BLACKBOX-TEST|python/i,
  );
  expectSafe(request.input);
  await expect(
    t.action(api.demoAsk.ask, {
      visitor,
      question: "Why?",
      clock: true,
      period: true,
    }),
  ).rejects.toThrow(/one public case/);
});

test("browser-reachable sources hold no private BB-CLOCK provenance", () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(tsx?|mjs|css|json)$/.test(name)) files.push(path);
    }
  };
  for (const dir of ["app", "components", "lib"]) walk(dir);
  expect(files.length).toBeGreaterThan(20);
  for (const file of files) expectSafe(readFileSync(file, "utf8"));
  // The approved extract and its hash live only in the server action.
  const server = readFileSync("convex/daytona.ts", "utf8");
  expect(server.startsWith('"use node";')).toBe(true);
  expect(server).toContain(
    "a59f75aa220616672b18e8c7560fe7775b5b87906282a89944a13fb33df59efa",
  );
  for (const file of readdirSync("convex").filter((f) => f.endsWith(".ts")))
    if (file !== "daytona.ts")
      expect(readFileSync(join("convex", file), "utf8")).not.toMatch(
        /a59f75aa|new Date\(time\)\.toISOString/,
      );
});
