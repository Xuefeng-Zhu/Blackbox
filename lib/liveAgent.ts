import { statusLabel, type Status } from "./triage";
import type { Plan, Rejection } from "./voiceTriage";

// Pure helpers for the live on-call agent (AssemblyAI streaming STT →
// Luna and Blackbox tools → AssemblyAI TTS).
export const sampleRate = 16000;
export const frameSamples = 1600; // 100 ms of 16 kHz mono PCM s16le
export const streamUrl = (token: string) =>
  "wss://streaming.assemblyai.com/v3/ws?speech_model=assemblyai-stt-3-7-realtime-agent&sample_rate=" +
  sampleRate +
  "&encoding=pcm_s16le&token=" +
  encodeURIComponent(token);

// AudioWorklet: averages each source window down to 16 kHz, converts to
// signed 16-bit and posts 100 ms frames. No input (sample mode between
// clips) streams silence, so the session stays alive.
export const workletSource = `
class BlackboxPcm16 extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / ${sampleRate};
    this.pos = 0;
    this.buf = new Int16Array(${frameSamples});
    this.n = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    const len = ch ? ch.length : 128;
    for (; this.pos < len; this.pos += this.ratio) {
      const i = this.pos | 0;
      let s = 0;
      if (ch) {
        const end = Math.min(len, Math.ceil(this.pos + this.ratio));
        let sum = 0, c = 0;
        for (let k = i; k < end; k++) { sum += ch[k]; c++; }
        s = c ? sum / c : 0;
      }
      const v = s < -1 ? -1 : s > 1 ? 1 : s;
      this.buf[this.n++] = v < 0 ? v * 32768 : v * 32767;
      if (this.n === ${frameSamples}) {
        this.port.postMessage(this.buf.buffer, [this.buf.buffer]);
        this.buf = new Int16Array(${frameSamples});
        this.n = 0;
      }
    }
    this.pos -= len;
    return true;
  }
}
registerProcessor("blackbox-pcm16", BlackboxPcm16);
`;

export type LiveEvent =
  | { kind: "begin" }
  | { kind: "speech" }
  | { kind: "end" }
  // First message of a turn whose transcript is still empty.
  | { kind: "start"; order: number }
  | { kind: "partial" | "final"; order: number; text: string; first: boolean };
// Streaming v3 messages → events. A turn is dispatched exactly once, on the
// first non-empty end_of_turn for its turn_order. The first message of every
// turn is reported, even when its transcript is empty.
export class TurnTracker {
  private started = new Map<number, number>();
  private done = new Set<number>();
  handle(raw: unknown, now = Date.now()): LiveEvent | null {
    let m: Record<string, unknown>;
    try {
      m =
        typeof raw === "string"
          ? JSON.parse(raw)
          : (raw as Record<string, unknown>);
    } catch {
      return null;
    }
    if (!m || typeof m !== "object") return null;
    if (m.type === "Begin") return { kind: "begin" };
    if (m.type === "SpeechStarted") return { kind: "speech" };
    if (m.type === "Termination") return { kind: "end" };
    if (m.type !== "Turn") return null;
    const order = m.turn_order;
    const text = typeof m.transcript === "string" ? m.transcript.trim() : "";
    if (!Number.isSafeInteger(order) || (order as number) < 0) return null;
    const n = order as number;
    if (this.done.has(n)) return null;
    const first = !this.started.has(n);
    if (first) this.started.set(n, now);
    for (const k of this.started.keys()) if (k < n - 20) this.started.delete(k);
    for (const k of this.done) if (k < n - 20) this.done.delete(k);
    if (m.end_of_turn === true && text) {
      this.done.add(n);
      return { kind: "final", order: n, text: text.slice(0, 500), first };
    }
    if (text)
      return { kind: "partial", order: n, text: text.slice(0, 500), first };
    return first ? { kind: "start", order: n } : null;
  }
  startedAt(order: number) {
    return this.started.get(order) ?? 0;
  }
}

// When each utterance began and what it saw. SpeechStarted opens the
// utterance and freezes the snapshot then; the next turn takes it, even if
// that turn's first message has no words yet. Without a recent
// SpeechStarted the turn's first message is the start.
export class Utterances<T> {
  private pending: { at: number; value: T } | null = null;
  private turns = new Map<number, { at: number; value: T }>();
  constructor(private maxGap = 3000) {}
  speech(now: number, value: () => T) {
    if (!this.pending || now - this.pending.at > this.maxGap)
      this.pending = { at: now, value: value() };
  }
  bind(order: number, now: number, value: () => T) {
    const known = this.turns.get(order);
    if (known) return known;
    const p = this.pending;
    this.pending = null;
    const u = p && now - p.at <= this.maxGap ? p : { at: now, value: value() };
    this.turns.set(order, u);
    for (const k of this.turns.keys()) if (k < order - 20) this.turns.delete(k);
    return u;
  }
  take(order: number) {
    const u = this.turns.get(order);
    this.turns.delete(order);
    return u ?? null;
  }
  clear() {
    this.pending = null;
    this.turns.clear();
  }
}
// One voice at a time. Starting new speech, a click or a barge-in stops
// the current one; every pending step (TTS fetch, decode, playback end)
// checks its id, so superseded speech can never play or report late.
export class Voice {
  private seq = 0;
  private stops: (() => void)[] = [];
  text = "";
  // Infinity while speech is pending or playing, else when it last ended.
  until = 0;
  get speaking() {
    return this.until === Infinity;
  }
  start(text: string, onStop?: () => void) {
    this.stop();
    this.text = text;
    this.until = Infinity;
    if (onStop) this.stops.push(onStop);
    return ++this.seq;
  }
  live(id: number) {
    return id === this.seq && this.speaking;
  }
  // Adds a way to stop this speech; runs it at once if already superseded.
  onStop(id: number, stop: () => void) {
    if (!this.live(id)) return void stop();
    this.stops.push(stop);
  }
  finish(id: number, now = Date.now()) {
    if (!this.live(id)) return false;
    this.stops = [];
    this.until = now;
    return true;
  }
  stop(now = Date.now()) {
    const stops = this.stops;
    this.stops = [];
    this.seq++;
    if (this.speaking) this.until = now;
    for (const s of stops)
      try {
        s();
      } catch {}
  }
  reset() {
    this.stop();
    this.text = "";
    this.until = 0;
  }
}
// Fixed demo clips are accepted only when the agent is idle and listening:
// not while a clip loads or plays, its transcript is pending, the agent
// thinks, saves or speaks. While a preview is open only “Confirm.” is
// allowed, and only after the question finished.
export type SampleState = "idle" | "loading" | "playing" | "hearing";
export function sampleReady(
  s: {
    listening: boolean;
    sample: SampleState;
    preview: boolean;
    asked: boolean;
  },
  confirm: boolean,
) {
  if (!s.listening || s.sample !== "idle") return false;
  return s.preview ? confirm && s.asked : !confirm;
}
// A spoken answer to a preview counts only for an utterance that began
// after the question finished (barge-ins and echoes started earlier).
export const answersPreview = (startedAt: number, askedAt: number) =>
  startedAt > askedAt;
const words = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
// A turn that began while (or just after) the agent spoke and mostly
// repeats its words is the agent's own voice, not the user.
export function isEcho(heard: string, spoken: string) {
  const h = words(heard);
  if (!h.length || !spoken) return false;
  const s = new Set(words(spoken));
  return h.filter((w) => s.has(w)).length / h.length >= 0.6;
}

// Concise, safe text for speech: no citations, markdown or long dumps.
export function spokenReply(text: string, max = 420) {
  const clean = text
    .replace(/\[(?:Sentry|Entire|AssemblyAI|Inputs|Daytona|Simulation)\]/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\b[0-9a-f]{40}\b/gi, (sha) => sha.slice(0, 7))
    .replace(/[`*#>_]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const end = Math.max(
    cut.lastIndexOf(". "),
    cut.lastIndexOf("。"),
    cut.lastIndexOf("? "),
  );
  return (
    end > max / 3 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, "") + "…"
  ).trim();
}
const zhStatus: Record<Status, string> = {
  open: "待处理",
  investigating: "调查中",
  mitigated: "已缓解",
  resolved: "已解决",
};
// What the agent says about a proposed or saved change. Team speech never
// names people: details stay in the visible preview.
export function changeSpeech(
  plan: Plan,
  team: boolean,
  lang: string,
  stage: "ask" | "done",
) {
  if (!team) return stage === "ask" ? plan.ask : plan.done;
  const zh = lang === "zh";
  const status = plan.change.kind === "status" ? plan.change.status : null;
  if (stage === "ask")
    return status
      ? zh
        ? "将状态改为" + zhStatus[status] + "？请说“确认”或“取消”。"
        : "Change the status to " +
          statusLabel[status] +
          "? Say Confirm or Cancel."
      : zh
        ? "已准备更改负责人。请查看预览，然后说“确认”或“取消”。"
        : "Proposed owner change. Check the preview, then say Confirm or Cancel.";
  return status
    ? zh
      ? "已保存。状态现在是" + zhStatus[status] + "。"
      : "Saved. The status is now " + statusLabel[status] + "."
    : zh
      ? "已保存。负责人已更新。"
      : "Saved. The owner was updated.";
}
// Team speech for rejected or no-op commands never names people or
// incidents (AssemblyAI TTS receives it); the details stay on screen.
export function rejectionSpeech(
  reason: Rejection,
  speech: string,
  team: boolean,
  lang: string,
) {
  if (!team || (reason !== "unknown" && reason !== "ambiguous")) return speech;
  if (lang === "zh")
    return reason === "unknown"
      ? "名单中没有这位成员，未做更改。"
      : "这个名字对应多位成员，请说全名或编号，未做更改。";
  return reason === "unknown"
    ? "That name isn't in this roster. Check the screen. Nothing changed."
    : "That name matches more than one teammate. Use the full name or number. Nothing changed.";
}
export function noopSpeech(message: string, team: boolean, lang: string) {
  if (!team) return message;
  return lang === "zh"
    ? "未做更改，详情见屏幕。"
    : "Nothing changed. The details are on screen.";
}
export const liveSamples = [
  {
    id: "claim",
    url: "/demo/claim.mp3",
    label: "“Assign this incident to me.”",
  },
  {
    id: "handoff",
    url: "/demo/handoff.mp3",
    label: "“Assign this incident to Casey.”",
  },
  {
    id: "resolve",
    url: "/demo/resolve.mp3",
    label: "“Mark this incident as resolved.”",
  },
  {
    id: "question",
    url: "/demo/question.wav",
    label: "“How many files were changed?”",
  },
] as const;
export const confirmSample = "/demo/confirm.mp3";
