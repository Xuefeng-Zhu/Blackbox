import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { spawnSync } from "node:child_process";
import { normalize, demo } from "../lib/incident";
import { buildProgram, parsePlan } from "../lib/replayPlan";
import { targetFor, type Target, examples } from "../lib/replayTarget";
import { checkpoint, event } from "../lib/publicRun";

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

// Never depend on GitHub or the upstream Python source for offline tests.
vi.mock("node:crypto", async (original) => ({
  ...(await original<typeof import("node:crypto")>()),
  createHash: () => ({
    update: (s: string) => ({
      digest: () =>
        s === "fixture"
          ? "e67dbcc299cf79a08859ed28d433cf4ed3a7fdb3630c22622c7cdea713e6680b"
          : "unreviewed",
    }),
  }),
}));

const fetchSource = vi.fn();
const generate = vi.hoisted(() => vi.fn());
vi.mock("openai", () => ({
  default: class {
    responses = { create: generate };
  },
}));

beforeEach(() => {
  vi.stubEnv("DAYTONA_API_KEY", "server-only-value");
  vi.stubEnv("OPENAI_API_KEY", "test-only");
  vi.stubGlobal("fetch", fetchSource);
  fetchSource.mockImplementation(async (url: string) =>
    url.endsWith("/metadata.json")
      ? Response.json({
          checkpoint_id: checkpoint.id,
          files_touched: [event.frame],
        })
      : new Response("fixture"),
  );
  generate.mockResolvedValue({
    status: "completed",
    model: "gpt-6-luna",
    output_text: JSON.stringify({
      guard: "code not in _PERCENT_OFF",
      message: "Ask for another code",
      cases: examples.coupon.inputs.map((a) => JSON.stringify(a)),
    }),
  });
  sandbox.create.mockResolvedValue(sandbox);
  sandbox.exec.mockResolvedValue({
    exitCode: 0,
    stdout: JSON.stringify([
      [1080, 1080],
      [960, 960],
    ]),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

test("only reviewed code runs, offline, with a short lifetime and shared receipt", async () => {
  const t = convexTest(schema, modules);
  const fresh = await t.action(api.daytona.replay, {});
  expect(fresh.cached).toBe(false);
  expect(fresh.result.results[1].candidate).toBe("$10.80");
  expect(fetchSource.mock.calls[0][0]).toContain(
    checkpoint.commit + "/" + event.frame,
  );
  expect(sandbox.create).toHaveBeenCalledWith(
    expect.objectContaining({
      networkPolicy: { blockAll: true },
      lifecyclePolicy: { timeoutSeconds: 120, onTimeout: "delete" },
    }),
  );
  expect(JSON.stringify(sandbox.exec.mock.calls)).not.toContain(
    "server-only-value",
  );
  expect(sandbox.delete).toHaveBeenCalledOnce();
  expect(sandbox.close).toHaveBeenCalledOnce();
  expect(await t.action(api.daytona.replay, {})).toEqual({
    ...fresh,
    cached: true,
  });
  expect(await t.query(api.replays.latest, {})).toEqual(fresh.result);
  expect(sandbox.create).toHaveBeenCalledOnce();
});

test("no public parameters, missing key or unreviewed source can launch a sandbox", async () => {
  const t = convexTest(schema, modules);
  await expect(
    t.action(api.daytona.replay, { command: "anything" } as never),
  ).rejects.toThrow();
  vi.stubEnv("DAYTONA_API_KEY", "");
  await expect(t.action(api.daytona.replay, {})).rejects.toThrow(/offline/);
  expect(fetchSource).not.toHaveBeenCalled();
  vi.stubEnv("DAYTONA_API_KEY", "server-only-value");
  fetchSource.mockResolvedValue(new Response("changed"));
  await expect(t.action(api.daytona.replay, {})).rejects.toThrow(/could not/);
  expect(sandbox.create).not.toHaveBeenCalled();
});

test("a changed total cannot pass or publish a receipt, and the sandbox is deleted", async () => {
  const t = convexTest(schema, modules);
  sandbox.exec.mockResolvedValue({
    exitCode: 0,
    stdout: "[[1080,1081],[960,960]]",
  });
  await expect(t.action(api.daytona.replay, {})).rejects.toThrow(/could not/);
  expect(sandbox.delete).toHaveBeenCalledOnce();
  expect(sandbox.close).toHaveBeenCalledOnce();
  expect(await t.query(api.replays.latest, {})).toBeNull();
  await expect(t.action(api.daytona.replay, {})).rejects.toThrow(/cooling/);
});

test("deletion errors are private and never produce a verified receipt", async () => {
  const t = convexTest(schema, modules);
  sandbox.delete.mockRejectedValue(new Error("private diagnostics"));
  await expect(t.action(api.daytona.replay, {})).rejects.toThrow(/could not/);
  expect(sandbox.close).toHaveBeenCalledOnce();
  expect(await t.query(api.replays.latest, {})).toBeNull();
});

test("leases serialize guests and cap attempts over rolling windows", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(internal.replays.reserve, {});
  await expect(t.action(api.daytona.replay, {})).rejects.toThrow(/in progress/);
  for (const [count, age] of [
    [24, 3600000],
    [300, 2 * 86400000],
  ]) {
    await t.run(async (ctx) => {
      const row = await ctx.db.query("sandboxRuns").unique();
      await ctx.db.patch(row!._id, {
        retryAt: 0,
        starts: Array(count).fill(Date.now() - age),
      });
    });
    await expect(t.action(api.daytona.replay, {})).rejects.toThrow(/limit/);
  }
  expect(sandbox.create).not.toHaveBeenCalled();
});

const sourceText = `def ratio(value, divisor):
    if divisor == 0:
        raise ValueError("zero")
    if divisor < 0:
        raise ValueError("negative")
    return value // divisor`;
const target: Target = {
  issue: "TEST-7",
  commit: "a".repeat(40),
  frame: "src/metrics.py",
  repo: "example/sample",
  time: "2026-12-19T00:00:00.000Z",
  checkpoint: "abcabcabcabc",
  error: "ValueError",
  line: 3,
  method: "ratio",
};
const inputs = {
  guard: "divisor == 0",
  message: "Choose a nonzero divisor.",
  cases: [0, 2, 4].map((divisor) => JSON.stringify({ value: 12, divisor })),
};
const incident = {
  ...demo,
  id: target.issue,
  release: "release@" + target.commit,
  time: target.time,
  fault: {
    path: "metrics.py",
    method: target.method,
    line: 3,
    type: target.error,
  },
  evidence: {
    agent: "agent",
    commit: target.commit,
    checkpoint: target.checkpoint,
    files: [target.frame],
    created: "",
    intent: "private intent",
  },
};

test("imports the in-app location without stack locals or absolute paths and requires a unique file", () => {
  const frame = {
    filename: "/Users/someone/project/src/metrics.py",
    function: "ratio",
    lineNo: 3,
    vars: { session: "private" },
  };
  const data = normalize(
    { shortId: "TEST-7", title: "ratio" },
    {
      dateCreated: target.time,
      entries: [
        {
          type: "exception",
          data: {
            values: [{ type: "ValueError", stacktrace: { frames: [frame] } }],
          },
        },
      ],
    },
    "test",
  );
  expect(data.fault).toEqual(incident.fault);
  expect(JSON.stringify(data)).not.toMatch(/private|someone/);
  expect(targetFor(incident, target.repo)).toEqual(target);
  expect(
    targetFor(
      {
        ...incident,
        evidence: {
          ...incident.evidence,
          files: ["a/metrics.py", "b/metrics.py"],
        },
      },
      target.repo,
    ),
  ).toMatch(/exactly one/);
  expect(targetFor({ ...incident, release: "wrong" }, target.repo)).toMatch(
    /SHA/,
  );
  expect(targetFor(incident, "")).toMatch(/REPLAY_GITHUB_REPO/);
});

test("actual isolated Python harness checks the exact error branch, controls and guard grammar", () => {
  const run = (overrides: Partial<typeof inputs>) => {
    const plan = parsePlan(JSON.stringify({ ...inputs, ...overrides }), target);
    // Only the local test fixture above is ever executed by this test.
    return spawnSync(
      "python3",
      ["-I", "-c", buildProgram(sourceText, target, plan).script],
      { encoding: "utf8", timeout: 3000 },
    );
  };
  expect(JSON.parse(run({}).stdout)).toEqual([
    [6, 6],
    [3, 3],
  ]);
  expect(
    run({
      cases: [
        JSON.stringify({ value: 12, divisor: -1 }),
        ...inputs.cases.slice(1),
      ],
    }).status,
  ).not.toBe(0);
  expect(run({ guard: "divisor >= 0" }).status).not.toBe(0);
  expect(run({ guard: "abs(divisor) == 0" }).status).not.toBe(0);
  expect(() =>
    parsePlan(
      JSON.stringify({ ...inputs, cases: Array(3).fill(inputs.cases[0]) }),
      target,
    ),
  ).toThrow();
});

test("a new team incident uses verified Git metadata, isolates its evidence and blocks stale or unauthorized requests", async () => {
  const t = convexTest(schema, modules);
  vi.stubEnv("WORKOS_ORG_ID", "org");
  vi.stubEnv("REPLAY_GITHUB_REPO", target.repo);
  const admin = t.withIdentity({
    subject: "test",
    role: "admin",
    org_id: "org",
  });
  const viewer = t.withIdentity({
    subject: "member",
    role: "member",
    org_id: "org",
  });
  await t.mutation(internal.incidents.save, { org: "org", data: incident });
  const team = {
    issue: target.issue,
    time: target.time,
    checkpoint: target.checkpoint,
  };
  await expect(viewer.action(api.daytona.replay, { team })).rejects.toThrow(
    /WorkOS/,
  );
  await expect(
    admin.action(api.daytona.replay, { team: { ...team, time: "old" } }),
  ).rejects.toThrow(/changed/);
  expect(fetchSource).not.toHaveBeenCalled();
  fetchSource.mockImplementation(async (url: string) =>
    url.endsWith("metadata.json")
      ? Response.json({
          checkpoint_id: target.checkpoint,
          files_touched: [target.frame],
          prompt: "private prompt",
        })
      : url.includes("/commits/")
        ? Response.json({
            sha: target.commit,
            commit: { message: "Entire-Checkpoint: " + target.checkpoint },
          })
        : new Response(sourceText),
  );
  generate.mockResolvedValue({
    status: "completed",
    model: "gpt-6-luna",
    output_text: JSON.stringify(inputs),
  });
  sandbox.exec.mockResolvedValue({ exitCode: 0, stdout: "[[6,6],[3,3]]" });
  const { result } = await admin.action(api.daytona.replay, { team });
  expect(result.detail?.candidate).toContain("if divisor == 0");
  expect(result.detail?.observed).toBe(false);
  expect(generate.mock.calls[0][0].input).toContain("TARGET 3");
  expect(generate.mock.calls[0][0].input).not.toContain("private");
  expect((await viewer.query(api.incidents.team, {}))?.verification).toEqual(
    result,
  );
  expect(await t.query(api.replays.latest, {})).toBeNull();
  expect(await t.query(api.replays.latest, { period: true })).toBeNull();
  expect(await t.query(api.incidents.team, {})).toBeNull();
  await t.mutation(internal.incidents.save, {
    org: "org",
    data: { ...incident, time: "next" },
  });
  expect((await viewer.query(api.incidents.team, {}))?.verification).toBeNull();
});
