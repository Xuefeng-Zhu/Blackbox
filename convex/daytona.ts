"use node";

import { createHash } from "node:crypto";
import { Daytona } from "@daytona/sdk";
import OpenAI from "openai";
import { ConvexError, v } from "convex/values";
import { action, type ActionCtx } from "./_generated/server";
import { api, internal } from "./_generated/api";
import { requireTeam } from "./permissions";
import { replayFile } from "../lib/incident";
import {
  buildTypeScriptProgram,
  tsInstructions,
  withKnownCases,
} from "../lib/typescriptReplay";
import { controls, model } from "../lib/publicRun";
import {
  clockKey,
  publicTarget,
  targetKey,
  targetFor,
  type Receipt,
  type Target,
} from "../lib/replayTarget";
import {
  planInstructions,
  planFormat,
  parsePlan,
  buildProgram,
} from "../lib/replayPlan";

type ResponseData = { result: Receipt; cached: boolean };
async function read(url: string, max = 32000) {
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(12000),
    headers: { "User-Agent": "Blackbox-replay" },
  });
  if (!response.ok || Number(response.headers.get("content-length")) > max)
    throw Error();
  const text = await response.text();
  if (!text || text.length > max) throw Error();
  return text;
}

async function sources(t: Target) {
  const raw = "https://raw.githubusercontent.com/" + t.repo + "/";
  const base = raw + t.commit + "/";
  const checkpointPath = t.checkpoint.slice(0, 2) + "/" + t.checkpoint.slice(2);
  const [source, metadata] = await Promise.all([
    read(base + t.frame),
    read(
      raw + "entire/checkpoints/v1/" + checkpointPath + "/0/metadata.json",
      250000,
    ),
  ]);
  const digest = createHash("sha256").update(source).digest("hex");
  if (t.digest && digest !== t.digest) throw Error();
  const session = JSON.parse(metadata);
  if (
    session.checkpoint_id !== t.checkpoint ||
    (session.commit_sha && session.commit_sha !== t.commit) ||
    !Array.isArray(session.files_touched) ||
    !session.files_touched.includes(t.frame)
  )
    throw Error();
  if (!t.digest) {
    const revision = JSON.parse(
      await read(
        "https://api.github.com/repos/" + t.repo + "/commits/" + t.commit,
        1000000,
      ),
    );
    if (
      revision.sha !== t.commit ||
      !revision.commit?.message
        ?.split("\n")
        .some((s: string) => s.trim() === "Entire-Checkpoint: " + t.checkpoint)
    )
      throw Error();
  }
  const files: string[] = session.files_touched
    .filter((f: unknown) => typeof f === "string" && replayFile(f))
    .slice(0, 40);
  const test = files.find((f) =>
    t.frame.endsWith(".py")
      ? f.endsWith("/test_" + t.frame.split("/").pop())
      : f.endsWith(
          t.frame
            .split("/")
            .pop()!
            .replace(/\.tsx?$/, ".test.ts"),
        ),
  );
  const tests = test ? await read(base + test).catch(() => "") : "";
  return { source, digest, files, tests: tests.slice(0, 6000) };
}

// BB-CLOCK: reviewed two-line Git extract (lines 204-205) of Blackbox's own
// clock formatter. Server-only. Sent only to GPT-6 Luna and the Daytona
// sandbox after the hash check, never returned, stored or exported. Public
// provenance uses the safe aliases below.
const clockSource =
  "export const clock = (time: string | number) =>\n  new Date(time).toISOString().slice(11, 19);\n";
const clockDigest =
  "a59f75aa220616672b18e8c7560fe7775b5b87906282a89944a13fb33df59efa";
const clockOffset = 203;
const clockOutputs = ["00:00:00", "14:32:11"];
export const clockTarget: Target = {
  repo: "Blackbox",
  issue: "BB-CLOCK",
  time: "2026-12-20",
  commit: "reviewed-git-extract",
  checkpoint: "",
  error: "RangeError",
  frame: "display.ts",
  line: 205,
  method: "clock",
  digest: clockDigest,
  inputs: [
    { arg0: 9000000000000000 },
    { arg0: 0 },
    { arg0: "2026-12-20T14:32:11Z" },
  ],
};
function pinnedClock(t: Target) {
  const digest = createHash("sha256").update(clockSource).digest("hex");
  if (
    t !== clockTarget ||
    Buffer.byteLength(clockSource) !== 94 ||
    digest !== clockDigest ||
    t.digest !== clockDigest
  )
    throw Error();
  return { source: clockSource, digest, files: [t.frame], tests: "" };
}
export async function runReplay(
  ctx: ActionCtx,
  t: Target,
  org?: string,
  period = false,
  clock = false,
): Promise<ResponseData> {
  if (clock && (org || period || t !== clockTarget))
    throw new ConvexError("Choose one public case.");
  const apiKey = process.env.DAYTONA_API_KEY;
  if (!apiKey)
    throw new ConvexError(
      "Daytona is offline. The recorded results are still available.",
    );
  const scope = clock
    ? { key: clockKey, clock: true }
    : { key: targetKey(t), org, period };
  const slot = await ctx.runMutation(internal.replays.reserve, scope);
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
  let stage = "verify the commit, checkpoint and source";
  try {
    const ts = /\.tsx?$/.test(t.frame);
    // The pinned case never fetches third-party source.
    const { source, digest, files, tests } = clock
      ? pinnedClock(t)
      : await sources(t);
    const offset = clock ? clockOffset : 0;
    stage = "generate a valid regression test and input check";
    if (!process.env.OPENAI_API_KEY) throw Error();
    const client = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
      timeout: 45000,
      maxRetries: 0,
    });
    const response = await client.responses.create({
      model,
      store: false,
      max_output_tokens: 1800,
      instructions: ts ? tsInstructions : planInstructions,
      text: { format: planFormat },
      input: JSON.stringify({
        exception: t.error,
        method: t.method,
        line: t.line,
        file: t.frame,
        commit: t.commit,
        checkpoint: t.checkpoint,
        changedFiles: files,
        source: source
          .split("\n")
          .map(
            (line, i) =>
              (i + 1 + offset === t.line ? "TARGET " : "") +
              (i + 1 + offset) +
              " | " +
              line,
          )
          .join("\n"),
        targetBranch: source
          .split("\n")
          .slice(Math.max(0, t.line - offset - 5), t.line - offset)
          .join("\n"),
        tests,
        knownInputs: t.inputs ?? [],
      }),
    });
    if (response.status !== "completed") throw Error();
    const plan = parsePlan(
      ts ? withKnownCases(response.output_text, t) : response.output_text,
      t,
    );
    // The clock case accepts only the display guard on its single argument.
    if (clock && plan.guard !== "invalidDateDisplay:0") throw Error();
    const program = ts
      ? buildTypeScriptProgram(source, t, plan, offset)
      : { ...buildProgram(source, t, plan), outcome: plan.message };
    if (clock && program.outcome !== "—") throw Error();
    stage =
      "reproduce the exception and verify the proposed guard in isolation";
    const daytona = new Daytona({ apiKey });
    let output: string;
    try {
      const options = {
        networkPolicy: { blockAll: true },
        lifecyclePolicy: { timeoutSeconds: 120, onTimeout: "delete" as const },
        waitSeconds: 30,
      };
      const sandbox = ts
        ? await daytona.v2.create("blackbox-next-16-5-3", options)
        : await daytona.v2.create(options);
      try {
        const run = await sandbox.exec(
          {
            argv: ts
              ? [
                  "node",
                  "--enable-source-maps",
                  "--input-type=module",
                  "-e",
                  program.script,
                ]
              : ["python3", "-I", "-c", program.script],
          },
          {
            executionTimeoutSeconds: ts ? 45 : 15,
            timeoutSeconds: ts ? 52 : 22,
          },
        );
        if (run.exitCode !== 0 || run.stdout.length > 1500) throw Error();
        output = run.stdout;
      } finally {
        await sandbox.delete({ timeoutSeconds: 15 });
      }
    } finally {
      await daytona.close();
    }
    const pairs: unknown = JSON.parse(output);
    if (!Array.isArray(pairs) || pairs.length !== 2) throw Error();
    const coupon = !!t.inputs && t.method === "apply_coupon";
    const results = plan.cases.map((args, i) => {
      const code = coupon
        ? String(args.code)
        : i === 0
          ? "Incident"
          : "Control " + i;
      if (!i)
        return {
          code,
          original: t.error + " L" + t.line,
          candidate: program.outcome,
        };
      const pair = pairs[i - 1];
      if (
        !Array.isArray(pair) ||
        pair.length !== 2 ||
        pair[0] !== pair[1] ||
        !(
          typeof pair[0] === "string" ||
          typeof pair[0] === "number" ||
          typeof pair[0] === "boolean"
        ) ||
        (coupon && pair[0] !== controls[i].cents) ||
        (clock && pair[0] !== clockOutputs[i - 1])
      )
        throw Error();
      const amount = coupon
        ? "$" + (Number(pair[0]) / 100).toFixed(2)
        : clock
          ? String(pair[0])
          : JSON.stringify(pair[0]).slice(0, 150);
      return { code, original: amount, candidate: amount };
    });
    const finishedAt = Date.now();
    // Public clock receipts carry placeholder provenance, never a digest.
    const result = {
      commit: t.commit,
      finishedAt,
      elapsedMs: finishedAt - startedAt,
      results,
      detail: {
        key: scope.key,
        issue: t.issue,
        repo: t.repo,
        checkpoint: t.checkpoint,
        method: t.method,
        frame: t.frame,
        line: t.line,
        digest: clock ? "" : digest,
        observed: !!t.inputs,
        model: response.model,
        candidate: program.candidate,
        tests: program.tests,
      },
    };
    await ctx.runMutation(internal.replays.finish, {
      ...scope,
      startedAt,
      result,
    });
    return { result, cached: false };
  } catch {
    await ctx.runMutation(internal.replays.finish, { startedAt });
    throw new ConvexError(
      "Blackbox could not " + stage + ". No fix was verified.",
    );
  }
}

export const replay = action({
  args: {
    period: v.optional(v.boolean()),
    // Guest-only fixed selection of the pinned BB-CLOCK case. Clients never
    // supply its source, arguments or provenance.
    clock: v.optional(v.boolean()),
    team: v.optional(
      v.object({ issue: v.string(), time: v.string(), checkpoint: v.string() }),
    ),
  },
  handler: async (ctx, { period, clock, team }): Promise<ResponseData> => {
    if (clock !== undefined && (!clock || period !== undefined || team))
      throw new ConvexError("Choose one public case.");
    if (clock) return runReplay(ctx, clockTarget, undefined, false, true);
    if (!team)
      return runReplay(
        ctx,
        publicTarget(period ? "period" : "coupon"),
        undefined,
        period,
      );
    const org = await requireTeam(ctx, true);
    const data = (await ctx.runQuery(api.incidents.team, { issue: team.issue }))
      ?.data;
    if (
      !data ||
      data.id !== team.issue ||
      data.time !== team.time ||
      data.evidence?.checkpoint !== team.checkpoint
    )
      throw new ConvexError("The evidence changed. Reload the incident.");
    const target = targetFor(data, process.env.REPLAY_GITHUB_REPO ?? "");
    if (typeof target === "string") throw new ConvexError(target);
    return runReplay(ctx, target, org);
  },
});
