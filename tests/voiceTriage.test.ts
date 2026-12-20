import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { convexTest } from "convex-test";
import { readFileSync } from "node:fs";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { demo } from "../lib/incident";
import { personas } from "../lib/demoTriage";
import { replayCommand } from "../lib/voiceReplay";
import {
  freeze,
  parseConfirm,
  parseTriage,
  planChange,
  confirmLike,
  rejectionText,
  rosterChoices,
  type Parsed,
  type RosterEntry,
  type VoiceTriage,
} from "../lib/voiceTriage";
const modules = import.meta.glob("../convex/**/*.ts");
const demoRoster: RosterEntry[] = personas.map((p) => ({
  id: p.id,
  name: p.name,
}));
const ok = (text: string, roster = demoRoster) => {
  const p = parseTriage(text, roster);
  expect(p, text).not.toBeNull();
  expect(p!.ok, text).toBe(true);
  return (p as Extract<Parsed, { ok: true }>).command;
};
const no = (text: string, reason: string, roster = demoRoster) => {
  const p = parseTriage(text, roster);
  expect(p, text).toMatchObject({ ok: false, reason });
};

test("English commands match whole utterances, including short variants", () => {
  for (const t of [
    "Assign this incident to me.",
    "Claim this incident",
    "claim it",
    "Take ownership",
    "I'll take it.",
    "Please assign it to me",
    "Okay, Blackbox, claim this incident please.",
  ])
    expect(ok(t)).toEqual({ kind: "owner", owner: "me" });
  for (const t of [
    "Assign this incident to Casey.",
    "Hand off to Casey",
    "hand it over to casey",
    "Give this incident to Casey (Demo)",
    "Reassign to teammate three",
    "assign to member 3",
  ])
    expect(ok(t)).toEqual({
      kind: "owner",
      owner: { id: "casey", name: "Casey (Demo)" },
    });
  expect(ok("Unassign this incident")).toEqual({
    kind: "owner",
    owner: "none",
  });
  expect(ok("Remove the owner")).toEqual({ kind: "owner", owner: "none" });
  expect(ok("Mark this incident as investigating")).toEqual({
    kind: "status",
    status: "investigating",
  });
  expect(ok("mark as mitigated")).toEqual({
    kind: "status",
    status: "mitigated",
  });
  expect(ok("Mark this incident as resolved.")).toEqual({
    kind: "status",
    status: "resolved",
  });
  expect(ok("Resolve it")).toEqual({ kind: "status", status: "resolved" });
  expect(ok("Reopen this incident")).toEqual({
    kind: "status",
    status: "open",
    reopen: true,
  });
});

test("Chinese commands and confirmations", () => {
  expect(ok("我来认领这个事件")).toEqual({ kind: "owner", owner: "me" });
  expect(ok("把这个事件分配给我")).toEqual({ kind: "owner", owner: "me" });
  expect(ok("把这个事件转派给 Casey。")).toMatchObject({
    owner: { id: "casey" },
  });
  expect(ok("转派给第2位")).toMatchObject({ owner: { id: "blake" } });
  expect(ok("标记为调查中")).toEqual({
    kind: "status",
    status: "investigating",
  });
  expect(ok("把这个事件标记为已缓解")).toEqual({
    kind: "status",
    status: "mitigated",
  });
  expect(ok("请标记为已解决")).toEqual({ kind: "status", status: "resolved" });
  expect(ok("重新打开这个事件")).toEqual({
    kind: "status",
    status: "open",
    reopen: true,
  });
  expect(ok("取消分配")).toEqual({ kind: "owner", owner: "none" });
  expect(parseConfirm("Confirm.")).toBe("confirm");
  expect(parseConfirm("yes, confirm")).toBe("confirm");
  expect(parseConfirm("确认")).toBe("confirm");
  expect(parseConfirm("Cancel")).toBe("cancel");
  expect(parseConfirm("取消。")).toBe("cancel");
  for (const t of [
    "confirm and resolve",
    "yes",
    "sure",
    "I confirm the coupon",
    "确认一下吗",
  ])
    expect(parseConfirm(t), t).toBeNull();
});

test("negations, questions, compounds, other incidents and unknown names are rejected, never forwarded", () => {
  no("Don't assign this incident to Casey", "negation");
  no("Do not resolve this incident", "negation");
  no("Mark this incident as not resolved", "negation");
  no("不要把这个事件转派给 Casey", "negation");
  // Questions to Luna stay questions (no write); commands phrased as
  // questions are rejected.
  expect(
    parseTriage("Should I assign this incident to Casey?", demoRoster),
  ).toBeNull();
  no("Assign this incident to Casey?", "question");
  no("Can you claim this incident?", "question");
  no("转派给 Casey 吗", "question");
  no("把这个事件转派给 Casey？", "question");
  no("Assign this incident to me and mark it resolved", "compound");
  no("Claim this incident then resolve it", "compound");
  no("认领这个事件并标记为已解决", "compound");
  no("Assign BB-CLOCK to Casey", "scope");
  no("Assign the clock incident to Casey", "scope");
  no("Mark the other incident as resolved", "scope");
  no("Assign this incident to Mallory", "unknown");
  no("Hand off to Cas", "unknown");
  no("转派给 Mallory", "unknown");
  expect(
    rejectionText({ ok: false, reason: "unknown", lang: "en", name: "Mallory" })
      .text,
  ).toMatch(/Mallory.*Nothing changed/);
  expect(
    rejectionText({ ok: false, reason: "scope", lang: "zh" }).speech,
  ).toMatch(/当前事件/);
  // Normal questions and Daytona replay commands keep their own paths.
  for (const t of [
    "Who owns this incident?",
    "What changed in the checkpoint?",
    "Reproduce the incident and verify the fix",
    "Take a look at the logs",
    "Give me a summary",
    "为什么会失败",
  ])
    expect(parseTriage(t, demoRoster), t).toBeNull();
  expect(replayCommand("Reproduce the incident and verify the fix")).toBe("en");
  expect(parseTriage("Assign this incident to me", demoRoster)).not.toBeNull();
  expect(replayCommand("Assign this incident to me")).toBeNull();
});

test("team rosters resolve exact unique names, first names and numbers only", () => {
  const team: RosterEntry[] = [
    { id: "m1", name: "Ada Lovelace" },
    { id: "m2", name: "Ada Admin" },
    { id: "m3", name: "Grace Hopper" },
    { id: "m4", name: "Teammate 7Q2X" },
  ];
  expect(ok("Assign this incident to Grace", team)).toMatchObject({
    owner: { id: "m3" },
  });
  expect(ok("Hand off to Ada Lovelace", team)).toMatchObject({
    owner: { id: "m1" },
  });
  expect(ok("Assign to teammate 4", team)).toMatchObject({
    owner: { id: "m4" },
  });
  expect(ok("Assign to teammate two", team)).toMatchObject({
    owner: { id: "m2" },
  });
  expect(ok("Assign to teammate 7Q2X", team)).toMatchObject({
    owner: { id: "m4" },
  });
  no("Assign this incident to Ada", "ambiguous", team);
  no("Assign this incident to Lovelace", "unknown", team);
  no("Assign this incident to Grac", "unknown", team);
  no("Assign to teammate 9", "unknown", team);
  // Duplicate display names are never assignable by name.
  no("Assign to Sam Lee", "ambiguous", [
    { id: "a", name: "Sam Lee" },
    { id: "b", name: "Sam Lee" },
  ]);
  const choices = rosterChoices(team);
  expect(choices.map((c) => c.n)).toEqual([1, 2, 3, 4]);
  expect(choices[0].aliases).not.toContain("ada");
  expect(choices[2].aliases).toContain("grace");
});

test("plans show old → new, reject no-ops and speak in the command's language", () => {
  const base = {
    issue: "BB-CLOCK",
    actor: demoRoster[0],
    status: "open" as const,
    owner: null,
  };
  const claim = planChange({ kind: "owner", owner: "me" }, base, "en");
  expect(claim).toMatchObject({
    ok: true,
    plan: {
      from: "Unassigned",
      to: "Avery (Demo)",
      change: { kind: "owner", owner: "me" },
    },
  });
  if (claim.ok) {
    expect(claim.plan.ask).toBe(
      "Assign BB-CLOCK to Avery (Demo)? Say Confirm or Cancel.",
    );
    expect(claim.plan.done).toBe(
      "Done. BB-CLOCK is now assigned to Avery (Demo).",
    );
  }
  const zh = planChange({ kind: "owner", owner: demoRoster[2] }, base, "zh");
  expect(zh.ok && zh.plan.ask).toBe(
    "将 BB-CLOCK 转派给 Casey (Demo)？请说“确认”或“取消”。",
  );
  expect(zh.ok && zh.plan.change).toEqual({ kind: "owner", owner: "casey" });
  const resolved = planChange(
    { kind: "status", status: "resolved" },
    base,
    "zh",
  );
  expect(resolved.ok && resolved.plan.done).toBe(
    "已完成。BB-CLOCK 已标记为已解决。",
  );
  // No-ops never write.
  expect(
    planChange({ kind: "status", status: "open", reopen: true }, base, "en"),
  ).toMatchObject({ ok: false });
  expect(
    planChange({ kind: "owner", owner: "none" }, base, "en"),
  ).toMatchObject({ ok: false, message: /already unassigned/ });
  expect(
    planChange(
      { kind: "owner", owner: demoRoster[0] },
      { ...base, owner: demoRoster[0] },
      "en",
    ),
  ).toMatchObject({ ok: false });
  expect(
    planChange({ kind: "owner", owner: "me" }, { ...base, actor: null }, "en"),
  ).toMatchObject({ ok: false, message: /not registered/ });
});

test("a frozen snapshot keeps its target and version; live changes invalidate it", async () => {
  const writes: unknown[] = [];
  let version = 4;
  const make = (room: string, caseId: string): VoiceTriage => ({
    mode: "demo",
    issue: caseId,
    key: JSON.stringify([room, caseId, version, "avery"]),
    roster: demoRoster,
    actor: demoRoster[0],
    status: "open",
    owner: null,
    samples: true,
    bind: () => {
      const bound = { room, caseId, version };
      return async (change) => void writes.push({ ...bound, change });
    },
  });
  const f = freeze(make("room-1", "clock"));
  version = 5;
  const later = make("room-2", "coupon");
  expect(later.key).not.toBe(f.key);
  await f.apply({ kind: "status", status: "resolved" });
  // The writer still targets the room, case and version from recording time.
  expect(writes).toEqual([
    {
      room: "room-1",
      caseId: "clock",
      version: 4,
      change: { kind: "status", status: "resolved" },
    },
  ]);
});

const room = "0b9a6f4e-2c1d-4e8f-9a7b-3c2d1e0f9a8b";
test("demo voice writes persist via demoTriage.act with history; stale versions are rejected", async () => {
  const t = convexTest(schema, modules);
  const writer =
    (version: number, actor: "avery" | "blake" | "casey") =>
    (
      change:
        | { kind: "status"; status: "resolved" }
        | { kind: "owner"; owner: "casey" | "none" | "avery" },
    ) =>
      t.mutation(api.demoTriage.act, {
        room,
        caseId: "clock",
        version,
        actor,
        change,
      });
  const parsed = parseTriage("Assign this incident to Casey.", demoRoster);
  if (!parsed?.ok) throw Error("parse");
  const plan = planChange(
    parsed.command,
    { issue: "BB-CLOCK", actor: demoRoster[0], status: "open", owner: null },
    "en",
  );
  if (!plan.ok || plan.plan.change.kind !== "owner") throw Error("plan");
  expect(
    await writer(
      0,
      "avery",
    )({ kind: "owner", owner: plan.plan.change.owner as "casey" }),
  ).toBe(1);
  // A preview frozen at version 0 can no longer write.
  await expect(
    writer(0, "avery")({ kind: "status", status: "resolved" }),
  ).rejects.toThrow(/changed/);
  expect(await writer(1, "casey")({ kind: "status", status: "resolved" })).toBe(
    2,
  );
  const state = (await t.query(api.demoTriage.room, { room }))!;
  expect(state.clock).toMatchObject({
    owner: "casey",
    status: "resolved",
    version: 2,
  });
  expect(state.clock.history.map((h) => [h.by, h.kind, h.to])).toEqual([
    ["avery", "owner", "casey"],
    ["casey", "status", "resolved"],
  ]);
  // Other cases and rooms are untouched; no transcript is stored.
  expect(state.coupon.version).toBe(0);
  const rows = await t.run((ctx) => ctx.db.query("demoRooms").collect());
  expect(JSON.stringify(rows)).not.toMatch(/Assign this incident|Casey\./);
});

test("team voice writes reuse incidents.assign / setStatus with roles, tenancy and versions", async () => {
  vi.stubEnv("WORKOS_ORG_ID", "org");
  const t = convexTest(schema, modules);
  const member = t.withIdentity({
    subject: "u1",
    org_id: "org",
    role: "member",
    name: "Grace Hopper",
  });
  const other = t.withIdentity({
    subject: "u2",
    org_id: "org",
    role: "member",
    name: "Ada Lovelace",
  });
  const outsider = t.withIdentity({
    subject: "x",
    org_id: "else",
    role: "admin",
    name: "Mallory",
  });
  for (const id of ["A", "B"])
    await t.mutation(internal.incidents.save, {
      org: "org",
      data: { ...demo, id, evidence: undefined },
    });
  await member.mutation(api.incidents.join, {});
  await other.mutation(api.incidents.join, {});
  const roster = (await member.query(api.incidents.members, {}))!.map((m) => ({
    id: m.id as string,
    name: m.name,
  }));
  const parsed = parseTriage("Hand off to Ada", roster);
  if (
    !parsed?.ok ||
    parsed.command.kind !== "owner" ||
    typeof parsed.command.owner !== "object"
  )
    throw Error("parse");
  const target = parsed.command.owner.id as never;
  const v = (await member.query(api.incidents.team, { issue: "B" }))!.triage!
    .version;
  expect(
    await member.mutation(api.incidents.assign, {
      issue: "B",
      version: v,
      owner: target,
    }),
  ).toBe(v + 1);
  await expect(
    member.mutation(api.incidents.setStatus, {
      issue: "B",
      version: v,
      status: "resolved",
    }),
  ).rejects.toThrow(/changed/);
  await member.mutation(api.incidents.setStatus, {
    issue: "B",
    version: v + 1,
    status: "mitigated",
  });
  const b = (await other.query(api.incidents.team, { issue: "B" }))!;
  expect(b.triage).toMatchObject({
    status: "mitigated",
    owner: { name: "Ada Lovelace" },
  });
  expect(
    (await other.query(api.incidents.team, { issue: "A" }))!.triage,
  ).toMatchObject({ status: "open", owner: null, version: 0 });
  await expect(
    outsider.mutation(api.incidents.setStatus, {
      issue: "B",
      version: v + 2,
      status: "resolved",
    }),
  ).rejects.toThrow(/WorkOS/);
  vi.unstubAllEnvs();
});

beforeEach(() => vi.useRealTimers());
afterEach(() => vi.unstubAllEnvs());

test("voice triage is wired into OnCall for Team and Demo only, with fixed sample URLs", () => {
  const capture = readFileSync("app/demo/capture.ts", "utf8");
  for (const f of ["claim", "handoff", "resolve", "confirm"])
    expect(capture).toContain('"/demo/' + f + '.mp3"');
  const oncall = readFileSync("app/demo/OnCall.tsx", "utf8");
  expect(oncall).toContain("if (checkTriage(text)) return;");
  expect(oncall.indexOf("if (checkTriage(text)) return;")).toBeLessThan(
    oncall.indexOf("if (call && replayCommand(text))"),
  );
  expect(oncall).toContain("await f.apply(p.change);");
  expect(oncall).not.toMatch(/autoFocus|getUserMedia/);
  expect(readFileSync("components/DemoMode.tsx", "utf8")).toContain(
    "triage={triage}",
  );
  expect(readFileSync("components/TeamMode.tsx", "utf8")).toContain(
    "triage={voice}",
  );
  // Legacy guided pages render OnCall without triage.
  expect(readFileSync("app/demo/period/page.tsx", "utf8")).not.toContain(
    "triage",
  );
  expect(readFileSync("app/demo/Replay.tsx", "utf8")).not.toContain("triage");
});

test("review fixes: ambiguous confirmations, Chinese forms and real questions", () => {
  // Questions and negations never confirm, and never reach Luna either.
  for (const t of [
    "Confirm?",
    "确认？",
    "Don't confirm",
    "not confirm",
    "不确认",
    "取消吗",
  ]) {
    expect(parseConfirm(t), t).toBeNull();
    expect(confirmLike(t), t).toBe(true);
  }
  expect(confirmLike("Confirm the coupon was rejected")).toBe(false);
  expect(confirmLike("Why did the confirm step fail?")).toBe(false);
  // Chinese questions about the incident stay with Luna.
  for (const t of [
    "为什么分配失败？",
    "看一下状态",
    "分配给谁",
    "谁负责这个事件",
    "状态是什么",
  ])
    expect(parseTriage(t, demoRoster), t).toBeNull();
  expect(ok("认领这个故障")).toEqual({ kind: "owner", owner: "me" });
  expect(ok("我来负责")).toEqual({ kind: "owner", owner: "me" });
  expect(ok("把这个事件转派给二号")).toMatchObject({ owner: { id: "blake" } });
  expect(ok("转派给第2位")).toMatchObject({ owner: { id: "blake" } });
  expect(ok("转派给第三位")).toMatchObject({ owner: { id: "casey" } });
  expect(ok("把状态改成已解决")).toEqual({
    kind: "status",
    status: "resolved",
  });
  expect(ok("把这个事件的状态更新为调查中")).toEqual({
    kind: "status",
    status: "investigating",
  });
  expect(ok("mark as resolved")).toEqual({
    kind: "status",
    status: "resolved",
  });
  no("把这个事件转派给 Mallory", "unknown");
  no("把这个故障标记为已解决并转派给 Casey", "compound");
});

test("review fixes: shared first names stay ambiguous and empty aliases never match", () => {
  const roster: RosterEntry[] = [
    { id: "c1", name: "Casey" },
    { id: "c2", name: "Casey Smith" },
    { id: "e", name: "🙂" },
    { id: "g", name: "Grace Hopper" },
  ];
  no("Assign this incident to Casey", "ambiguous", roster);
  no("转派给 Casey", "ambiguous", roster);
  expect(ok("Assign this incident to Casey Smith", roster)).toMatchObject({
    owner: { id: "c2" },
  });
  expect(ok("Assign this incident to teammate 1", roster)).toMatchObject({
    owner: { id: "c1" },
  });
  expect(ok("Assign this incident to teammate 3", roster)).toMatchObject({
    owner: { id: "e" },
  });
  const choices = rosterChoices(roster);
  expect(
    choices.every((c) => c.aliases.every((a) => a.trim().length > 0)),
  ).toBe(true);
  expect(choices[2].aliases.some((a) => /teammate 3/.test(a))).toBe(true);
  no("Assign this incident to 🙂", "scope", roster);
});

test("review fixes: OnCall binds hands-free confirmation to the exact live preview", () => {
  const src = readFileSync("app/demo/OnCall.tsx", "utf8");
  // A ref mirrors the preview; auto-capture uses a token rechecked after the
  // permission query and answers exactly the preview it was started for.
  expect(src).toContain("previewRef.current = p;");
  expect(src).toMatch(/auto\.current === token &&\s*previewRef\.current === p/);
  expect(src).toMatch(/if \(!wanted\(\)\) return;\s*const state = await/);
  expect(src).toMatch(/\.catch\(\(\) => null\);\s*if \(!wanted\(\)\) return;/);
  expect(src).toContain(
    'if (purpose === "confirm" && (!target || isStale(target))) return;',
  );
  expect(src).toContain("return answerPreview(text, target!);");
  expect(src).toContain("if (previewRef.current !== p) return;");
  // Stale previews cannot be confirmed; there is an explicit restart.
  expect(src).toContain('disabled={phase === "applying" || stale}');
  expect(src).toContain("Start over");
  expect(src).toContain("Edit transcript");
  expect(src).toContain("Heard · synthetic demo sample");
  expect(src).toContain("Type a command");
  expect(src).not.toContain("Type instead");
  // While triage is loading, triage-like text is held back from Luna.
  expect(src).toContain(
    "Voice triage is unavailable until this incident finishes loading.",
  );
  const team = readFileSync("components/TeamMode.tsx", "utf8");
  expect(team).toMatch(/roster\.map\(\(r\) => r\.id \+ ":" \+ r\.name\)/);
  // The voice writer uses the same incident ID as the manual controls.
  expect(team).toMatch(/const issue = d\.id;/);
  expect(team).toContain(
    "const base = { issue: d.id, version: triage.version };",
  );
  for (const f of ["app/demo/Luna.tsx", "components/DemoMode.tsx"])
    expect(readFileSync(f, "utf8")).toContain("confirmLike(");
});
