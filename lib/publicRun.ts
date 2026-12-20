// Manually reviewed snapshot, independent of the mutable team workspace.
// Keep only fields cleared for public display. Do not spread provider payloads here.
export const event = {
  issue: "BLACKBOX-TEST-1",
  time: "2026-12-19T23:20:13.507Z",
  environment: "blackbox-test",
  release: "orbit-billing@29fe61172dd583f5adb0220c26563328f964ab38",
  error: "UnknownCouponError",
  coupon: "BLACKBOX_INVALID_TEST",
  frame: "src/orbit/billing/coupons.py",
  line: 23,
  method: "apply_coupon",
};
// Selected successful tool calls from session 0. Record numbers are 1-based
// lines in the pinned Entire transcript. Never embed prompts or raw tool output.
export const decisionReplay = {
  revision: "496d1e9001adde12e27fed677f88d885f5199fcb",
  session: 0,
  frames: [
    {
      record: 20,
      at: "2026-08-18T10:30:37.909Z",
      tool: "Write",
      label: "Rule",
      title: "Reject unknown coupons",
      detail:
        "Claude Code wrote a lookup for two coupon codes. A missing code raises UnknownCouponError at the same line Sentry later captured.",
      file: event.frame,
      lines: "L20-L23",
    },
    {
      record: 22,
      at: "2026-08-18T10:30:47.913Z",
      tool: "Write",
      label: "Test",
      title: "Expect the exception",
      detail:
        "The new test uses pytest.raises to require UnknownCouponError for “NOPE” on 1,000 cents. The later Sentry test used a different invalid code on 1,200 cents.",
      file: "tests/billing/test_coupons.py",
      lines: "L14-L16",
    },
    {
      record: 23,
      at: "2026-08-18T10:30:50.181Z",
      tool: "Edit",
      label: "Edit",
      title: "Correct the test syntax",
      detail:
        "The edit removed a stray colon after the test call. The test still expects the exception and the coupon rule stayed unchanged.",
      file: "tests/billing/test_coupons.py",
      lines: "L16",
    },
    {
      record: 25,
      at: "2026-08-18T10:30:54.576Z",
      tool: "Bash",
      label: "Run",
      title: "Why green tests and a Sentry error can coexist",
      detail:
        "The recorded pytest run reached 100% with 71 passing dots. The test expects the error Blackbox later triggered. The session does not show how a checkout should handle it.",
    },
  ],
};
export const checkpoint = {
  id: "d6c619d8c184",
  commit: "29fe61172dd583f5adb0220c26563328f964ab38",
  created: "2026-08-18T10:31:49.095Z",
  agent: "Claude Code",
  decisionReplay,
  files: [
    ".github/workflows/ci.yml",
    ".herve.yml",
    "CONTEXT.md",
    "README.md",
    "docs/prd/gift-cards.md",
    "src/orbit/billing/coupons.py",
    "tests/billing/test_coupons.py",
  ],
};
export const repository = "https://github.com/ffelten/orbit-billing";
export const sourceLink = (file: string) =>
  repository + "/blob/" + checkpoint.commit + "/" + file;
export const model = "gpt-6-luna";
export const voice = {
  transcript: "How many files were changed in this checkpoint?",
  answer: "The checkpoint lists **7 changed files** [Entire].",
};
export const findings = {
  en: {
    question:
      "What failed, which file should I inspect first, and does this prove the change caused the error?",
    answer:
      "Observed: `UnknownCouponError` was raised for `BLACKBOX_INVALID_TEST` in the `blackbox-test` environment [Sentry]. Inspect `src/orbit/billing/coupons.py` first; the related tests are `tests/billing/test_coupons.py` [Entire].\n\nThis does **not** prove the change caused the error. Sentry’s release commit matches the recorded checkpoint commit, but that match establishes neither deployment timing nor causation [Sentry] [Entire]. The snapshot does not include a traceback or code diff.\n\nNext, check the full stack trace and compare the deployed coupon-handling code with the relevant change and tests. [Sentry] [Entire]",
  },
  zh: {
    question:
      "发生了什么错误？哪个变更文件最值得检查？分别引用 Sentry 和 Entire，并说明能否证明因果。",
    answer:
      "发生的错误是 `UnknownCouponError: unknown coupon code: 'BLACKBOX_INVALID_TEST'`，出现在 [Sentry] 的 `blackbox-test` 环境，事件时间为 `2026-12-19T23:20:13.507Z`。观察到该错误只在当天 23:00 桶内出现 1 次。\n\n最值得检查的变更文件是 [Entire] 中的 `src/orbit/billing/coupons.py`，其次是 `tests/billing/test_coupons.py` 和 `docs/prd/gift-cards.md`；因为错误直接涉及 coupon 校验逻辑。\n\n但目前不能证明因果：仅有 release/commit 与 checkpoint 的匹配，不能说明该变更导致了错误；且最新事件时间也不是部署时间。缺少的是该 commit 的具体 diff、上线时间，以及错误在其他版本/环境中的对比。",
  },
};
// Results from calling apply_coupon(1200, code) at this exact revision.
// The invalid input is the incident. The other two are local comparison runs.
export const controls = [
  { code: event.coupon, cents: null },
  { code: "WELCOME10", cents: 1080 },
  { code: "ANNUAL20", cents: 960 },
];
export function publicReport(lang: keyof typeof findings) {
  const qa = findings[lang];
  return (
    [
      "# Blackbox · " + event.issue,
      "Recorded investigation of a controlled test event. No customer traffic.",
      "## Sentry",
      event.time +
        " · " +
        event.environment +
        " · " +
        event.error +
        " · " +
        event.coupon,
      event.release,
      "[" +
        event.method +
        " at line " +
        event.line +
        "](" +
        sourceLink(event.frame) +
        "#L" +
        event.line +
        ")",
      "## Entire",
      checkpoint.id + " · " + checkpoint.created + " · " + checkpoint.agent,
      "[" +
        checkpoint.commit +
        "](" +
        repository +
        "/commit/" +
        checkpoint.commit +
        ")",
      checkpoint.files
        .map((file) => "- [" + file + "](" + sourceLink(file) + ")")
        .join("\n"),
      "## AI Decision Replay",
      "Selected Claude Code actions from ffelten/orbit-billing · Entire session 0 · UTC. Times refer to the coding session, not the later Sentry test.",
      "Entire transcript revision `" + decisionReplay.revision + "`",
      decisionReplay.frames
        .map(
          (frame) =>
            "- " +
            frame.at +
            " · Record " +
            frame.record +
            " · " +
            frame.tool +
            " · **" +
            frame.title +
            "** — " +
            frame.detail +
            (frame.file
              ? " [Source](" + sourceLink(frame.file) + "#" + frame.lines + ")"
              : ""),
        )
        .join("\n"),
      "## AssemblyAI transcript and recorded " + model + " responses",
      voice.transcript,
      voice.answer,
      qa.question,
      qa.answer,
      "## Input comparison at this revision · 1,200 cents",
      controls
        .map(
          (x) =>
            "- " +
            x.code +
            " → " +
            (x.cents === null ? event.error : x.cents + " cents"),
        )
        .join("\n"),
      "Only the invalid input was sent to Sentry. No production patch was tested. The commit match cannot establish causation.",
    ].join("\n\n") + "\n"
  );
}
