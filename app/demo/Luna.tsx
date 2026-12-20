"use client";

import { useRef, useState } from "react";
import {
  ArrowUp,
  ChevronDown,
  ChevronUp,
  LoaderCircle,
  Mic,
  PhoneIncoming,
  Sparkles,
  Trash2,
} from "lucide-react";
import { ConvexHttpClient } from "convex/browser";
import { ConvexError } from "convex/values";
import { api } from "@/convex/_generated/api";
import type { useDaytona } from "./Daytona";
import { voiceReplay, type ReplayLanguage } from "@/lib/voiceReplay";
import { OnCall } from "./OnCall";
import styles from "./oncall.module.css";
import { confirmLike, parseTriage, type VoiceTriage } from "@/lib/voiceTriage";

const url = process.env.NEXT_PUBLIC_CONVEX_URL;
const citations: Record<string, number> = {
  "[Sentry]": 0,
  "[Entire]": 1,
  "[AssemblyAI]": 2,
  "[Inputs]": 4,
  "[Daytona]": 4,
};

export function EvidenceText({
  text,
  go,
}: {
  text: string;
  go: (n: number, citation?: string) => void;
}) {
  return text
    .split(
      /(\[(?:Sentry|Entire|Inputs|Daytona|AssemblyAI)\]|`[^`]+`|\*\*[^*]+\*\*)/,
    )
    .map((part, i) => {
      if (Object.hasOwn(citations, part))
        return (
          <button
            className="cite"
            key={i}
            onClick={() => go(citations[part], part)}
          >
            {part}
          </button>
        );
      if (part.startsWith("`")) return <code key={i}>{part.slice(1, -1)}</code>;
      if (part.startsWith("**"))
        return <strong key={i}>{part.slice(2, -2)}</strong>;
      return part;
    });
}

type Turn = { question: string; text: string; model: string };
// Optional team backend. Without it, the chat uses the public demo endpoints.
export type ChatBackend = {
  transcribe: (pcm: ArrayBuffer) => Promise<string>;
  ask: (
    question: string,
    previousQuestion?: string,
  ) => Promise<{ text: string; model: string }>;
};
// Case-specific copy for the voice panels and notices.
export type ChatScope = {
  issue: string;
  briefing: string;
  samples: boolean;
  idle: string;
  active: string;
  footer: string;
};
export function useDemoChat(
  replay: ReturnType<typeof useDaytona>["replay"],
  period: boolean | "clock" = false,
  backend?: ChatBackend,
  scope?: ChatScope,
) {
  const [draft, setDraft] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState("");
  const [failure, setFailure] = useState("");
  const [expanded, setExpanded] = useState(false);
  const visitor = useRef("");
  const active = useRef<symbol | null>(null);
  async function transcribe(pcm: ArrayBuffer) {
    if (backend) return backend.transcribe(pcm);
    if (!url) throw new ConvexError("Live transcription unavailable.");
    visitor.current ||= crypto.randomUUID();
    return new ConvexHttpClient(url, { logger: false }).action(
      api.demoVoice.transcribe,
      { visitor: visitor.current, pcm },
    );
  }
  function clear() {
    active.current = null;
    setTurns([]);
    setFailure("");
    setDraft("");
    setPending("");
    setExpanded(false);
  }
  async function ask(value: string, command?: ReplayLanguage) {
    const question = value.trim();
    if (!question || active.current) return false;
    const request = Symbol();
    active.current = request;
    setExpanded(true);
    setFailure("");
    setPending(question);
    requestAnimationFrame(() =>
      document.getElementById("luna-qa")?.scrollIntoView({ block: "start" }),
    );
    try {
      if (!url && !backend)
        throw new ConvexError(
          "Live questions are unavailable. You can still review the recorded findings.",
        );
      if (command) {
        const { ok, text } = await voiceReplay(command, replay);
        if (active.current !== request) return false;
        const turn = {
          question,
          text: text + (ok ? " [Daytona]" : ""),
          model: "Daytona",
        };
        setTurns((previous) => [...previous.slice(-7), turn]);
        return turn;
      }
      visitor.current ||= crypto.randomUUID();
      const reply = backend
        ? await backend.ask(question, turns.at(-1)?.question)
        : await new ConvexHttpClient(url!, { logger: false }).action(
            api.demoAsk.ask,
            {
              visitor: visitor.current,
              question,
              ...(period === "clock" ? { clock: true } : { period }),
              previousQuestion: turns.at(-1)?.question,
            },
          );
      if (active.current !== request) return false;
      setTurns((previous) => [...previous.slice(-7), { question, ...reply }]);
      if (question === draft.trim()) setDraft("");
      return reply;
    } catch (error) {
      if (active.current === request) {
        setFailure(
          error instanceof ConvexError && typeof error.data === "string"
            ? error.data
            : "Live answer unavailable. Try again or explore the recorded findings.",
        );
        if (!draft) setDraft(question);
      }
      return false;
    } finally {
      if (active.current === request) {
        active.current = null;
        setPending("");
      }
    }
  }
  return {
    period,
    scope,
    // Per-tab fairness hint for public quotas, also used by the live agent.
    visitorId: () => (visitor.current ||= crypto.randomUUID()),
    draft,
    setDraft,
    turns,
    pending,
    failure,
    expanded,
    setExpanded,
    clear,
    transcribe,
    ask,
  };
}

export function Luna({
  chat,
  go,
  triage,
}: {
  chat: ReturnType<typeof useDemoChat>;
  go: (n: number, citation?: string) => void;
  // Optional voice triage for the selected team incident (null: loading).
  triage?: VoiceTriage | null;
}) {
  const { turns, pending, expanded, draft, failure } = chat;
  const [focused, setFocused] = useState(false);
  const [voice, setVoice] = useState<"call" | "mic" | null>(null);
  const [command, setCommand] = useState<string>();
  const last = turns.at(-1);
  const hasActivity = !!(pending || last || failure);
  function exchange(turn: Turn) {
    return (
      <div className="exchange">
        <strong dir="auto">{turn.question}</strong>
        <div dir="auto" className="live-response">
          <EvidenceText text={turn.text} go={go} />
        </div>
        <small>
          {turn.model === "Daytona"
            ? "Daytona · Voice command"
            : turn.model === "local"
              ? "Local lookup · Rule-based answer"
              : "Live answer · OpenAI · " + turn.model}
        </small>
      </div>
    );
  }
  return (
    <div
      id="luna-qa"
      className="luna"
      role="region"
      aria-label="Live incident questions"
    >
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          // Triage commands never go to Luna; preview them instead.
          if (
            triage !== undefined &&
            (confirmLike(draft) || parseTriage(draft, triage?.roster ?? []))
          ) {
            setCommand(draft);
            chat.setDraft("");
            setVoice("mic");
            return;
          }
          void chat.ask(draft);
        }}
      >
        <label htmlFor="public-question">
          <Sparkles size={18} />
          <span>GPT-6 Luna</span>
        </label>
        <input
          id="public-question"
          aria-label="Ask about this incident"
          aria-describedby="luna-notice"
          placeholder={
            last ? "Ask a follow-up…" : "Ask anything about this incident…"
          }
          autoComplete="off"
          maxLength={500}
          value={draft}
          readOnly={!!pending}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(ev) => chat.setDraft(ev.target.value)}
        />
        <button
          type="button"
          className={styles.mic}
          disabled={!!pending}
          aria-label="Ask by microphone"
          title="Ask by microphone"
          onClick={() => setVoice("mic")}
        >
          <Mic size={19} />
        </button>
        <button
          className="btn primary"
          type="submit"
          disabled={!!pending || !draft.trim()}
          aria-label="Ask GPT-6 Luna live"
        >
          {pending ? <LoaderCircle className="spin" /> : <ArrowUp />}
          <span>{pending ? "Asking…" : "Ask Luna"}</span>
        </button>
      </form>
      <div className="luna-meta">
        <span id="luna-notice">
          {focused || draft || hasActivity
            ? (chat.scope?.active ??
              "OpenAI receives this question and the previous one. Omit private details.")
            : (chat.scope?.idle ??
              "Live Q&A on the public test data. No sign-in needed.")}
        </span>
        <button
          type="button"
          className={styles.launch}
          disabled={!!pending}
          onClick={() => setVoice("call")}
        >
          <PhoneIncoming size={14} />
          Try on-call
        </button>
        {(focused || draft) && <span>{draft.length}/500</span>}
        {hasActivity && (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => chat.setExpanded(!expanded)}
          >
            {expanded ? "Hide" : "Show"} Q&A{" "}
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        )}
      </div>
      {voice && (
        <OnCall
          chat={chat}
          call={voice === "call"}
          close={() => {
            setVoice(null);
            setCommand(undefined);
          }}
          triage={triage}
          command={command}
        />
      )}
      {expanded && hasActivity && (
        <div className="conversation">
          {turns.length > 1 && (
            <details key={turns.length}>
              <summary>Earlier questions ({turns.length - 1})</summary>
              {turns.slice(0, -1).map((turn, i) => (
                <div key={i}>{exchange(turn)}</div>
              ))}
            </details>
          )}
          <div aria-live="polite" aria-atomic="true">
            {last && exchange(last)}
            {pending && (
              <p className="waiting">Checking the evidence for “{pending}”</p>
            )}
            {failure && <p role="alert">{failure}</p>}
          </div>
          {!pending && (
            <button className="clear-qa" onClick={chat.clear}>
              <Trash2 size={14} /> Clear Q&A
            </button>
          )}
        </div>
      )}
    </div>
  );
}
