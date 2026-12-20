import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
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
beforeEach(() => {
  vi.stubEnv("DAYTONA_API_KEY", "server-only-value");
  vi.stubGlobal("fetch", fetchSource);
  fetchSource.mockImplementation(async () => new Response("fixture"));
  sandbox.create.mockResolvedValue(sandbox);
  sandbox.exec.mockResolvedValue({
    exitCode: 0,
    stdout: JSON.stringify([
      ["UnknownCouponError L23", "Ask for another code"],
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
  await expect(t.action(api.daytona.replay, {})).rejects.toThrow(
    /could not verify/,
  );
  expect(sandbox.create).not.toHaveBeenCalled();
});

test("a changed total cannot pass or publish a receipt, and the sandbox is deleted", async () => {
  const t = convexTest(schema, modules);
  sandbox.exec.mockResolvedValue({
    exitCode: 0,
    stdout:
      '[["UnknownCouponError L23","Ask for another code"],[1080,1081],[960,960]]',
  });
  await expect(t.action(api.daytona.replay, {})).rejects.toThrow(
    /could not verify/,
  );
  expect(sandbox.delete).toHaveBeenCalledOnce();
  expect(sandbox.close).toHaveBeenCalledOnce();
  expect(await t.query(api.replays.latest, {})).toBeNull();
  await expect(t.action(api.daytona.replay, {})).rejects.toThrow(/cooling/);
});

test("deletion errors are private and never produce a verified receipt", async () => {
  const t = convexTest(schema, modules);
  sandbox.delete.mockRejectedValue(new Error("private diagnostics"));
  await expect(t.action(api.daytona.replay, {})).rejects.toThrow(
    /could not verify/,
  );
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
