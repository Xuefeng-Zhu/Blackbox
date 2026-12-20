import type { Incident } from "./incident";
import { exampleFor, examples, targetFor } from "./replayTarget";
import type { Infer } from "convex/values";
import type { receipt } from "../convex/schema";

export const replayPhrase = "Reproduce the incident and verify the fix";
export type ReplayLanguage = "en" | "zh";

// Match the entire spoken instruction. Questions about a previous run,
// negations and arbitrary extra instructions must never launch a sandbox.
export function replayCommand(input: string): ReplayLanguage | null {
  if (!input.trim() || input.length > 500) return null;
  const text = input
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[，,。.!！?？]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const en = text
    .replace(/^(?:black ?box )?(?:(?:can|could|would) you )?(?:please )?/, "")
    .replace(/ please$/, "")
    .replace(/^(?:use daytona to |in daytona )/, "")
    .replace(/ (?:in|on|with|using) daytona$/, "");
  if (
    /^(?:run daytona(?: checks| tests| verification)?|run (?:the )?(?:sandbox|regression tests|checkout checks))$/.test(
      en,
    )
  )
    return "en";
  const actions = en.split(/ (?:and then|and|then) /);
  if (
    actions.length <= 2 &&
    actions.every(
      (s) =>
        /^(?:reproduce|replay|recreate) (?:the |this )?(?:incident|failure|bug|error|issue|fault)$/.test(
          s,
        ) ||
        /^(?:test|verify|validate|check) (?:the |this )?(?:candidate |proposed |checkout )?(?:fix|patch)$/.test(
          s,
        ),
    )
  )
    return "en";

  const zh = text
    .replace(/\s/g, "")
    .replace(
      /^(?:blackbox)?(?:请|請)?(?:帮我|幫我)?(?:(?:用|使用|在)daytona(?:里|裡|中)?)?/,
      "",
    )
    .replace(/(?:一下|一遍|一次)/g, "");
  if (/^(?:运行|執行|启动|跑)daytona(?:测试|验证)?$/.test(zh)) return "zh";
  const reproduce =
    /^(?:复现|復現|重现|重現)(?:这次|这个|這次|這個)?(?:故障|问题|問題|错误|錯誤|异常|事故|报错)/;
  const validate =
    /^(?:验证|驗證|测试|測試)(?:候选|这个)?(?:修复|修復|补丁)(?:方案|结果|效果|是否有效)?$/;
  if (validate.test(zh)) return "zh";
  if (reproduce.test(zh)) {
    const rest = zh
      .replace(reproduce, "")
      .replace(/^(?:并且|并|並|然后|再|和|同时)/, "");
    if (!rest || validate.test(rest)) return "zh";
  }
  return null;
}

export function supportsReplay(data: Incident) {
  return (
    !!exampleFor(data) ||
    typeof targetFor(data, process.env.REPLAY_GITHUB_REPO ?? "") !== "string"
  );
}

type Replay = { result: Infer<typeof receipt>; cached: boolean };

// Speak only a verified receipt from this invocation. Never fall back to
// another caller's last successful result on an error.
export async function voiceReplay(
  language: ReplayLanguage,
  run: () => Promise<Replay | undefined>,
) {
  const zh = language === "zh";
  let response: Replay | undefined;
  try {
    response = await run();
  } catch {
    // Do not read provider errors or credentials aloud.
  }
  if (!response)
    return {
      ok: false,
      text: zh
        ? "Daytona 本次未能完成验证。请稍后重试。"
        : "Daytona could not complete verification. Please try again later.",
    };
  const { cached, result } = response;
  const [invalid, welcome, annual] = result.results;
  // BB-CLOCK: TypeScript, checked in Node.js and again through Next.js.
  if (
    result.detail?.issue === "BB-CLOCK" &&
    result.detail.method === "clock" &&
    result.results.length === 3
  ) {
    const checks = result.results.length * 4;
    return {
      ok: true,
      text: zh
        ? (cached
            ? "这是 Daytona 十分钟内的共享结果。"
            : "Daytona 新一轮验证完成。") +
          `${checks} 项检查全部通过：Node.js 中 6 项，Next.js 路由中 6 项。第 ${result.detail.line} 行的 RangeError 已复现。候选方案对无效时间显示破折号，两个正常时间保持为 ${welcome.candidate} 和 ${annual.candidate}。仅在沙箱验证，未部署修复。`
        : (cached
            ? "Using a shared Daytona result from the last ten minutes."
            : "New Daytona run complete.") +
          ` All ${checks} checks passed, 6 in Node.js and 6 through a Next.js route. The RangeError reproduced on line ${result.detail.line}. The candidate shows a dash for invalid times. Valid times stayed at ${welcome.candidate} and ${annual.candidate}. No fix was deployed.`,
    };
  }
  const line = invalid.original.split(" L")[1];
  const count = result.results.length * 2;
  if (
    result.detail &&
    (!result.detail.observed ||
      result.detail.issue !== examples.coupon.issue ||
      result.commit !== examples.coupon.commit)
  ) {
    const detail = result.detail;
    const name = detail.method.replaceAll("_", " ");
    const period =
      detail.issue === examples.period.issue &&
      detail.method === examples.period.method;
    const zhOutcome = period
      ? "候选方案会先校验计费周期。"
      : "候选方案会提前拦截无效输入。";
    const enOutcome = period
      ? "The candidate validates the billing period first."
      : "The candidate rejects the invalid input before the call.";
    const prefix = zh
      ? cached
        ? "这是 Daytona 十分钟内的共享结果。"
        : "Daytona 新一轮验证完成。"
      : cached
        ? "Using a shared Daytona result from the last ten minutes."
        : "New Daytona run complete.";
    return {
      ok: true,
      text: zh
        ? prefix +
          (detail.observed ? "" : "使用推测输入。") +
          `第 ${detail.line} 行复现了异常。${zhOutcome}两组正常输入的结果保持不变。仅在沙箱验证，未部署修复。`
        : prefix +
          " " +
          (detail.observed ? "" : "With inferred inputs, ") +
          `${name} reproduced the error on line ${detail.line}. ${enOutcome} Both valid results were unchanged. No fix was deployed.`,
    };
  }
  const text = zh
    ? (cached
        ? "这是 Daytona 十分钟内的共享结果。"
        : "Daytona 新一轮验证完成。") +
      `${count} 项检查全部通过。无效优惠码在第 ${line} 行触发异常。候选修复提示更换优惠码，两种有效优惠码的金额保持不变，分别是 ${welcome.candidate.slice(1)} 和 ${annual.candidate.slice(1)} 美元。仅在沙箱验证，未部署修复。`
    : (cached
        ? "Using a shared Daytona result from the last ten minutes."
        : "New Daytona run complete.") +
      ` All ${count} checks passed. The unknown coupon error reproduced on line ${line}. The candidate asks for another code. Valid totals stayed at ${welcome.candidate} and ${annual.candidate}. No fix was deployed.`;
  return { ok: true, text };
}
