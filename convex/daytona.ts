"use node";

import { createHash } from "node:crypto";
import { Daytona } from "@daytona/sdk";
import { ConvexError, type Infer } from "convex/values";
import { action } from "./_generated/server";
import { internal } from "./_generated/api";
import type { receipt } from "./schema";
import { checkpoint, controls, event } from "../lib/publicRun";

type Receipt = Infer<typeof receipt>;
const digest =
  "e67dbcc299cf79a08859ed28d433cf4ed3a7fdb3630c22622c7cdea713e6680b";

// Only the reviewed module crosses into the sandbox. The candidate is a new
// caller around the original function, never a patch to the upstream project.
function script(source: string) {
  return `import json, traceback
exec(compile(${JSON.stringify(source)}, ${JSON.stringify(event.frame)}, "exec"))

def checkout(code):
    try:
        return apply_coupon(1200, code)
    except UnknownCouponError:
        return "Ask for another code"

def baseline(code):
    try:
        return apply_coupon(1200, code)
    except UnknownCouponError as error:
        frame = traceback.extract_tb(error.__traceback__)[-1]
        return f"{type(error).__name__} L{frame.lineno}"

print(json.dumps([[baseline(code), checkout(code)] for code in ${JSON.stringify(controls.map((c) => c.code))}]))
`;
}

function verify(stdout: string) {
  const actual: unknown = JSON.parse(stdout);
  if (!Array.isArray(actual) || actual.length !== controls.length)
    throw Error();
  return controls.map(({ code, cents }, i) => {
    const pair = actual[i];
    if (
      !Array.isArray(pair) ||
      pair.length !== 2 ||
      pair[0] !== (cents ?? `${event.error} L${event.line}`) ||
      pair[1] !== (cents ?? "Ask for another code")
    )
      throw Error();
    const display = (v: number | string) =>
      typeof v === "number" ? "$" + (v / 100).toFixed(2) : v;
    return { code, original: display(pair[0]), candidate: display(pair[1]) };
  });
}

async function execute(apiKey: string) {
  const response = await fetch(
    `https://raw.githubusercontent.com/ffelten/orbit-billing/${checkpoint.commit}/${event.frame}`,
    {
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!response.ok) throw Error();
  const source = await response.text();
  if (createHash("sha256").update(source).digest("hex") !== digest)
    throw Error();
  const client = new Daytona({ apiKey });
  try {
    const sandbox = await client.v2.create({
      networkPolicy: { blockAll: true },
      lifecyclePolicy: { timeoutSeconds: 120, onTimeout: "delete" },
      waitSeconds: 30,
    });
    try {
      const run = await sandbox.exec(
        { argv: ["python3", "-I", "-c", script(source)] },
        { executionTimeoutSeconds: 15, timeoutSeconds: 22 },
      );
      if (run.exitCode !== 0) throw Error();
      return verify(run.stdout);
    } finally {
      await sandbox.delete({ timeoutSeconds: 15 });
    }
  } finally {
    await client.close();
  }
}

export const replay = action({
  args: {},
  handler: async (ctx): Promise<{ result: Receipt; cached: boolean }> => {
    const key = process.env.DAYTONA_API_KEY;
    if (!key)
      throw new ConvexError(
        "Daytona is offline. The recorded results are still available.",
      );
    const slot = await ctx.runMutation(internal.replays.reserve, {});
    if (slot.status === "cached") return { result: slot.last, cached: true };
    if (slot.status === "busy")
      throw new ConvexError(
        "A run is in progress or cooling down. Try again shortly.",
      );
    if (slot.status === "limit")
      throw new ConvexError(
        "The shared sandbox limit has been reached. Check back later.",
      );
    const { startedAt } = slot;
    try {
      const results = await execute(key);
      const finishedAt = Date.now();
      const result = {
        results,
        commit: checkpoint.commit,
        finishedAt,
        elapsedMs: finishedAt - startedAt,
      };
      await ctx.runMutation(internal.replays.finish, { startedAt, result });
      return { result, cached: false };
    } catch (error) {
      console.warn(
        "Sandbox replay failed",
        error instanceof Error ? error.name : "unknown",
      );
      await ctx.runMutation(internal.replays.finish, { startedAt });
      throw new ConvexError(
        "Daytona could not verify all six checks. Try again shortly.",
      );
    }
  },
});
