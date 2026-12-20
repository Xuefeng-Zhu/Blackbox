import { statusLabel, type Status } from "./triage";

// Deterministic voice triage. A command must match a whole utterance for the
// current incident only. Anything that looks like a triage command but does
// not match exactly is rejected and never forwarded to Luna or Daytona.
export type RosterEntry = { id: string; name: string };
export type Lang = "en" | "zh";
export type Command =
  | { kind: "owner"; owner: "me" | "none" | RosterEntry }
  | { kind: "status"; status: Status; reopen?: boolean };
export type Rejection =
  | "negation"
  | "question"
  | "compound"
  | "scope"
  | "unknown"
  | "ambiguous";
export type Parsed =
  | { ok: true; command: Command; lang: Lang }
  | { ok: false; reason: Rejection; lang: Lang; name?: string };

const words = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
];
const plain = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\(demo\)/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
const tight = (s: string) => plain(s).replace(/ /g, "");

// Exact aliases: full name, unique first name, and numbered aliases
// ("teammate 2", "member two", "2号", "第2位") in roster order.
const zhNum = [
  "零",
  "一",
  "二",
  "三",
  "四",
  "五",
  "六",
  "七",
  "八",
  "九",
  "十",
  "十一",
  "十二",
];
const firstOf = (name: string) => plain(name).split(" ")[0] ?? "";
function firstCounts(roster: RosterEntry[]) {
  const counts = new Map<string, number>();
  for (const r of roster) {
    const f = firstOf(r.name);
    if (f) counts.set(f, (counts.get(f) ?? 0) + 1);
  }
  return counts;
}
export function rosterChoices(roster: RosterEntry[]) {
  const firsts = firstCounts(roster);
  return roster.map((entry, i) => {
    const n = i + 1;
    const full = plain(entry.name);
    const first = firstOf(entry.name);
    // Empty names (symbols only) get numbered aliases only.
    const aliases = new Set<string>();
    if (full) aliases.add(full);
    if (first && firsts.get(first) === 1) aliases.add(first);
    for (const num of [String(n), ...(words[n] ? [words[n]] : [])])
      for (const p of ["teammate", "member", "number"])
        aliases.add(p + " " + num);
    for (const num of [String(n), ...(zhNum[n] ? [zhNum[n]] : [])])
      for (const z of [
        num + "号",
        "队友" + num,
        "成员" + num,
        "第" + num + "位",
      ])
        aliases.add(z);
    return { n, entry, aliases: [...aliases] };
  });
}
function resolve(name: string, roster: RosterEntry[]) {
  const key = tight(name);
  if (!key) return null;
  // A first name shared by several teammates is ambiguous, even when one of
  // them is named just that ("Casey" and "Casey Smith"). Never a guess.
  const firsts = firstCounts(roster);
  if ([...firsts].some(([f, n]) => n > 1 && tight(f) === key))
    return "ambiguous";
  const hits = rosterChoices(roster).filter((c) =>
    c.aliases.some((a) => tight(a) === key),
  );
  const unique = new Set(hits.map((h) => h.entry.id));
  if (unique.size === 1) return hits[0].entry;
  return unique.size ? "ambiguous" : null;
}
const OBJ = "(?: (?:this|the|current|it))?(?: (?:incident|issue|case|one))?";
const STATUS = "(open|investigating|mitigated|resolved)";
const en: [RegExp, (m: RegExpMatchArray) => Command | string][] = [
  [
    new RegExp("^(?:claim|take|take over|own)" + OBJ + "$"),
    () => ({ kind: "owner", owner: "me" }),
  ],
  [
    /^(?:i ll|i will) take (?:it|this|this one|this incident|this issue)$/,
    () => ({ kind: "owner", owner: "me" }),
  ],
  [
    new RegExp("^take ownership(?: of" + OBJ + ")?$"),
    () => ({ kind: "owner", owner: "me" }),
  ],
  [
    new RegExp(
      "^(?:assign|reassign|give|transfer|hand off|handoff|hand" +
        OBJ +
        " (?:off|over))" +
        OBJ +
        " to (.+)$",
    ),
    (m) => m[1],
  ],
  [
    new RegExp("^(?:unassign|un assign|release)" + OBJ + "$"),
    () => ({ kind: "owner", owner: "none" }),
  ],
  [
    /^(?:remove|clear) (?:the )?owner$/,
    () => ({ kind: "owner", owner: "none" }),
  ],
  [
    new RegExp(
      "^(?:mark|set|move|change|update)" +
        OBJ +
        "(?: status)?(?: as| to)? " +
        STATUS +
        "$",
    ),
    (m) => ({ kind: "status", status: m[1] as Status }),
  ],
  [
    new RegExp("^resolve" + OBJ + "$"),
    () => ({ kind: "status", status: "resolved" }),
  ],
  [
    new RegExp("^mitigate" + OBJ + "$"),
    () => ({ kind: "status", status: "mitigated" }),
  ],
  [
    new RegExp("^start investigating" + OBJ + "$"),
    () => ({ kind: "status", status: "investigating" }),
  ],
  [
    new RegExp("^(?:reopen|re open)" + OBJ + "$"),
    () => ({ kind: "status", status: "open", reopen: true }),
  ],
];
const enVerb =
  /^(?:assign|reassign|claim|unassign|un assign|reopen|re open|hand|handoff|mark|resolve|mitigate|transfer|take over|take ownership|i ll take|i will take|start investigating)\b/;

const ZOBJ = "(?:这个|此|当前|该)?(?:事件|事故|故障|问题|工单)?";
const zhStatus: Record<string, Status> = {
  调查中: "investigating",
  处理中: "investigating",
  已缓解: "mitigated",
  缓解: "mitigated",
  已解决: "resolved",
  解决: "resolved",
  打开: "open",
  待处理: "open",
};
const zh: [RegExp, (m: RegExpMatchArray) => Command | string][] = [
  [
    new RegExp("^(?:我来|我)?(?:认领|接手|接管|负责)" + ZOBJ + "$"),
    () => ({ kind: "owner", owner: "me" }),
  ],
  [
    new RegExp("^把?" + ZOBJ + "(?:分配|指派|转派|转交|交)给我(?:自己)?$"),
    () => ({ kind: "owner", owner: "me" }),
  ],
  [
    new RegExp(
      "^把?" + ZOBJ + "(?:转派给|转交给|转给|分配给|指派给|移交给|交给)(.+)$",
    ),
    (m) => m[1],
  ],
  [
    new RegExp("^(?:取消分配|取消指派|取消认领|解除分配)" + ZOBJ + "$"),
    () => ({ kind: "owner", owner: "none" }),
  ],
  [
    new RegExp("^把?" + ZOBJ + "设为未分配$"),
    () => ({ kind: "owner", owner: "none" }),
  ],
  [
    new RegExp(
      "^把?" +
        ZOBJ +
        "(?:的)?(?:状态)?(?:标记|设置|设|改|更新)(?:为|成)(" +
        Object.keys(zhStatus).join("|") +
        ")$",
    ),
    (m) => ({ kind: "status", status: zhStatus[m[1]] }),
  ],
  [
    new RegExp("^(?:重新打开|重开)" + ZOBJ + "$"),
    () => ({ kind: "status", status: "open", reopen: true }),
  ],
];
// A Chinese command starts with its verb (after 把/我来 and the object), so
// requests like 看一下状态 still reach Luna.
const zhVerb = new RegExp(
  "^(?:把|我来|我)?" +
    ZOBJ +
    "(?:的)?(?:状态)?(?:认领|接手|接管|负责|转派|转交|转给|分配|指派|移交|交给|标记|设|改|更新|重新打开|重开|取消分配|取消指派|取消认领|解除分配)",
);
// Interrogatives mark a real question for Luna, e.g. 为什么分配失败？
const zhAsk = /为什么|为何|怎么|如何|谁|什么|是否|能否|可以|哪|多少/;

// Returns null when the utterance is not a triage command at all, so normal
// questions and Daytona replay commands keep their existing paths.
export function parseTriage(
  input: string,
  roster: RosterEntry[],
): Parsed | null {
  if (!input.trim() || input.length > 200) return null;
  const raw = input.normalize("NFKC");
  const question = /[?？]/.test(raw);
  if (/[\u3400-\u9fff]/.test(raw)) {
    let t = tight(raw)
      .replace(/^(?:blackbox|请|麻烦|帮我|帮忙)+/, "")
      .replace(/(?:吧|一下|谢谢)+$/, "");
    const negated =
      /^(?:不要|别|不用|先不|不)/.test(t) || /不要|别|不用/.test(t);
    t = t.replace(/^(?:不要|别|不用|先不|不)/, "");
    const bare = t.replace(/[吗呢]$/, "");
    const exact = zh.some(([re]) => re.test(bare));
    if (!zhVerb.test(bare) && !exact) return null;
    if (zhAsk.test(t)) return null;
    if (question || bare !== t)
      // A command phrased as a question is rejected; anything else is a
      // normal question for Luna.
      return exact ? { ok: false, reason: "question", lang: "zh" } : null;
    if (negated) return { ok: false, reason: "negation", lang: "zh" };
    if (/并且|并|然后|同时|和|再/.test(t))
      return { ok: false, reason: "compound", lang: "zh" };
    return match(t, zh, roster, "zh");
  }
  let t = plain(raw)
    .replace(
      /^(?:hey |ok |okay )?(?:blackbox |black box )?(?:please |can you |could you |would you |kindly )?/,
      "",
    )
    .replace(/ (?:please|now|thanks|thank you)$/, "");
  const neg = /^(?:don t|do not|dont|never|please don t) /;
  const negated = neg.test(t) || /\b(?:not|never|don t|dont|do not)\b/.test(t);
  t = t.replace(neg, "");
  if (!enVerb.test(t) && !en.some(([re]) => re.test(t))) return null;
  if (negated) return { ok: false, reason: "negation", lang: "en" };
  if (question) return { ok: false, reason: "question", lang: "en" };
  if (/\b(?:and|then|also|after that|plus)\b/.test(t))
    return { ok: false, reason: "compound", lang: "en" };
  return match(t, en, roster, "en");
}
function match(
  t: string,
  rules: [RegExp, (m: RegExpMatchArray) => Command | string][],
  roster: RosterEntry[],
  lang: Lang,
): Parsed {
  for (const [re, make] of rules) {
    const m = t.match(re);
    if (!m) continue;
    const out = make(m);
    if (typeof out !== "string") return { ok: true, command: out, lang };
    const name = out.trim();
    if (/^(?:me|myself)$/.test(name) || /^我(?:自己)?$/.test(name))
      return { ok: true, command: { kind: "owner", owner: "me" }, lang };
    const who = resolve(name, roster);
    if (who === "ambiguous")
      return { ok: false, reason: "ambiguous", lang, name };
    if (!who) return { ok: false, reason: "unknown", lang, name };
    return { ok: true, command: { kind: "owner", owner: who }, lang };
  }
  return { ok: false, reason: "scope", lang };
}

export function parseConfirm(input: string): "confirm" | "cancel" | null {
  // A question ("Confirm?", "确认？") is never a confirmation.
  if (/[?？]/.test(input)) return null;
  const t = plain(input);
  if (
    /^(?:yes |ok |okay )?(?:confirm|confirmed|confirm it|confirm change|confirm the change)(?: please)?$/.test(
      t,
    )
  )
    return "confirm";
  if (
    /^(?:no |ok |okay )?(?:cancel|cancel it|cancel that|never mind|nevermind|stop)(?: please)?$/.test(
      t,
    )
  )
    return "cancel";
  const z = tight(input);
  if (/^(?:确认|确定|确认修改|确认更改)$/.test(z)) return "confirm";
  if (/^(?:取消|算了|不用了)$/.test(z)) return "cancel";
  return null;
}

// Confirm/cancel-shaped text, including questions and negations. Such text
// never reaches Luna, and only an exact parseConfirm result can write.
export function confirmLike(input: string) {
  if (parseConfirm(input)) return true;
  const t = plain(input);
  return (
    /^(?:(?:yes|no|ok|okay|please|don t|do not|dont|not|never) )*(?:confirm|confirmed|cancel)(?: (?:it|that|change|the change|please))*$/.test(
      t,
    ) || /^(?:不|不要|别)?(?:确认|确定|取消)(?:吗|呢)?$/.test(tight(input))
  );
}

// What a confirmed command would change, from the frozen snapshot.
export type Snapshot = {
  issue: string;
  actor: RosterEntry | null;
  status: Status;
  owner: RosterEntry | null;
};
export type Plan = {
  kind: "owner" | "status";
  from: string;
  to: string;
  change:
    | { kind: "status"; status: Status }
    | { kind: "owner"; owner: "me" | "none" | string };
  ask: string;
  done: string;
};
const zhLabel: Record<Status, string> = {
  open: "待处理",
  investigating: "调查中",
  mitigated: "已缓解",
  resolved: "已解决",
};
export function planChange(
  command: Command,
  s: Snapshot,
  lang: Lang,
): { ok: true; plan: Plan } | { ok: false; message: string } {
  const z = lang === "zh";
  if (command.kind === "status") {
    const to = command.status;
    if (to === s.status)
      return {
        ok: false,
        message:
          s.issue + " is already " + statusLabel[to] + ". Nothing changed.",
      };
    const reopen = to === "open";
    return {
      ok: true,
      plan: {
        kind: "status",
        from: statusLabel[s.status],
        to: statusLabel[to],
        change: { kind: "status", status: to },
        ask: z
          ? (reopen
              ? "重新打开 " + s.issue
              : "将 " + s.issue + " 标记为" + zhLabel[to]) +
            "？请说“确认”或“取消”。"
          : (reopen
              ? "Reopen " + s.issue
              : "Mark " + s.issue + " as " + statusLabel[to]) +
            "? Say Confirm or Cancel.",
        done: z
          ? "已完成。" +
            s.issue +
            (reopen ? " 已重新打开。" : " 已标记为" + zhLabel[to] + "。")
          : "Done. " +
            s.issue +
            (reopen ? " is reopened." : " is now " + statusLabel[to] + "."),
      },
    };
  }
  let target: RosterEntry | null;
  if (command.owner === "me") {
    if (!s.actor)
      return {
        ok: false,
        message:
          "You are not registered as a teammate yet. Reload, then try again.",
      };
    target = s.actor;
  } else target = command.owner === "none" ? null : command.owner;
  if ((target?.id ?? null) === (s.owner?.id ?? null))
    return {
      ok: false,
      message: target
        ? s.issue +
          " is already assigned to " +
          target.name +
          ". Nothing changed."
        : s.issue + " is already unassigned. Nothing changed.",
    };
  const self = !!target && target.id === s.actor?.id;
  return {
    ok: true,
    plan: {
      kind: "owner",
      from: s.owner?.name ?? "Unassigned",
      to: target?.name ?? "Unassigned",
      change: {
        kind: "owner",
        owner: !target ? "none" : self ? "me" : target.id,
      },
      ask: z
        ? (target
            ? "将 " + s.issue + " 转派给 " + target.name
            : "取消 " + s.issue + " 的负责人") + "？请说“确认”或“取消”。"
        : (target
            ? "Assign " + s.issue + " to " + target.name
            : "Unassign " + s.issue) + "? Say Confirm or Cancel.",
      done: z
        ? "已完成。" +
          s.issue +
          (target ? " 已转派给 " + target.name + "。" : " 已取消负责人。")
        : "Done. " +
          s.issue +
          (target
            ? " is now assigned to " + target.name + "."
            : " is unassigned."),
    },
  };
}
export function rejectionText(p: Extract<Parsed, { ok: false }>) {
  const en = {
    negation: "That sounded like a negative instruction. Nothing changed.",
    question: "Say it as a command, not a question. Nothing changed.",
    compound: "Say one change at a time. Nothing changed.",
    scope:
      "Voice commands only change the current incident, for example “Assign this incident to me”. Nothing changed.",
    unknown:
      "No teammate named “" +
      (p.name ?? "") +
      "” in this roster. Nothing changed.",
    ambiguous:
      "“" +
      (p.name ?? "") +
      "” matches more than one teammate. Use the full name or number. Nothing changed.",
  }[p.reason];
  const zhText = {
    negation: "这像是否定的指令，未做更改。",
    question: "请用指令而不是问题，未做更改。",
    compound: "请一次只说一个更改，未做更改。",
    scope: "语音指令只能更改当前事件，未做更改。",
    unknown: "名单中没有这位成员，未做更改。",
    ambiguous: "这个名字对应多位成员，请说全名或编号，未做更改。",
  }[p.reason];
  return { text: en, speech: p.lang === "zh" ? zhText : en };
}

// What a workspace gives the voice panel. `key` identifies the incident,
// room, actor and version; it is compared, never shown. `bind` returns a
// writer fixed to that identity and version.
export type VoiceTriage = Snapshot & {
  mode: "team" | "demo";
  key: string;
  roster: RosterEntry[];
  samples: boolean;
  bind: () => (change: Plan["change"]) => Promise<unknown>;
};
export type Frozen = Snapshot & {
  key: string;
  roster: RosterEntry[];
  apply: (change: Plan["change"]) => Promise<unknown>;
};
export const freeze = (t: VoiceTriage): Frozen => ({
  key: t.key,
  issue: t.issue,
  actor: t.actor,
  status: t.status,
  owner: t.owner,
  roster: t.roster,
  apply: t.bind(),
});
