"use client";

import { useRef, useState, type ReactNode } from "react";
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
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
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
          <Button
            variant="link"
            size="inline"
            className="inline align-baseline text-sm underline"
            key={i}
            onClick={() => go(citations[part], part)}
          >
            {part}
          </Button>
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
      <div className="mt-3 first:mt-0">
        <strong dir="auto" className="font-semibold">
          {turn.question}
        </strong>
        <div dir="auto" className="my-2 max-w-[92ch] whitespace-pre-wrap">
          <EvidenceText text={turn.text} go={go} />
        </div>
        <small className="block font-mono text-xs font-medium text-success">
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
      className="mt-5 scroll-mt-[18px] [overflow-wrap:anywhere] max-[650px]:mt-3"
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
        <InputGroup className="h-auto rounded-xl p-[7px] pl-4 shadow-[0_2px_6px_hsl(240_10%_10%/0.07)] max-[650px]:gap-1.5 max-[650px]:p-1.5 max-[650px]:pl-2.5">
          <InputGroupAddon className="border-r py-1 pl-0 pr-4 text-sm font-semibold text-foreground max-[650px]:border-0 max-[650px]:pr-1">
            <Label
              htmlFor="public-question"
              className="flex items-center gap-2 text-sm font-semibold"
            >
              <Sparkles size={18} aria-hidden className="text-[#d34d00]" />
              <span className="max-[650px]:sr-only">GPT-6 Luna</span>
            </Label>
          </InputGroupAddon>
          <InputGroupInput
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
            className="h-9 px-2 text-base placeholder:text-[#76767f] max-[650px]:placeholder:text-[13px] md:text-base"
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onChange={(ev) => chat.setDraft(ev.target.value)}
          />
          <InputGroupAddon align="inline-end" className="gap-2 py-0 pr-0">
            <InputGroupButton
              size="icon-sm"
              variant="secondary"
              className="size-[38px] rounded-[9px] hover:bg-brand-soft hover:text-brand-ink max-[650px]:w-8"
              disabled={!!pending}
              aria-label="Ask by microphone"
              title="Ask by microphone"
              onClick={() => setVoice("mic")}
            >
              <Mic className="size-[19px]" aria-hidden />
            </InputGroupButton>
            <Button
              type="submit"
              disabled={!!pending || !draft.trim()}
              aria-label="Ask GPT-6 Luna live"
              className="max-[650px]:w-[38px] max-[650px]:px-0"
            >
              {pending ? (
                <LoaderCircle
                  data-icon="inline-start"
                  aria-hidden
                  className="animate-spin text-[#ff8b4b] motion-reduce:animate-none"
                />
              ) : (
                <ArrowUp
                  data-icon="inline-start"
                  aria-hidden
                  className="text-[#ff8b4b]"
                />
              )}
              <span className="max-[650px]:hidden">
                {pending ? "Asking…" : "Ask Luna"}
              </span>
            </Button>
          </InputGroupAddon>
        </InputGroup>
      </form>
      <div className="flex min-h-[26px] items-baseline gap-3 px-[3px] pt-[7px] text-xs text-muted-foreground max-[650px]:flex-wrap max-[650px]:gap-1.5 max-[650px]:text-[11px]">
        <span
          id="luna-notice"
          className="mr-auto max-[650px]:min-w-40 max-[650px]:flex-1"
        >
          {focused || draft || hasActivity
            ? (chat.scope?.active ??
              "OpenAI receives this question and the previous one. Omit private details.")
            : (chat.scope?.idle ??
              "Live Q&A on the public test data. No sign-in needed.")}
        </span>
        <Button
          type="button"
          variant="link"
          size="inline"
          className="text-[13px] text-success max-[650px]:text-xs"
          disabled={!!pending}
          onClick={() => setVoice("call")}
        >
          <PhoneIncoming size={14} aria-hidden />
          Try on-call
        </Button>
        {(focused || draft) && (
          <span className="whitespace-nowrap">{draft.length}/500</span>
        )}
        {hasActivity && (
          <Button
            type="button"
            variant="link"
            size="inline"
            className="text-xs"
            aria-expanded={expanded}
            onClick={() => chat.setExpanded(!expanded)}
          >
            {expanded ? "Hide" : "Show"} Q&A{" "}
            {expanded ? (
              <ChevronUp size={14} aria-hidden />
            ) : (
              <ChevronDown size={14} aria-hidden />
            )}
          </Button>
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
        <Card className="mt-2.5 rounded-xl px-[22px] py-[18px] leading-relaxed max-[650px]:p-3.5">
          {turns.length > 1 && (
            <Earlier key={turns.length} count={turns.length - 1}>
              {turns.slice(0, -1).map((turn, i) => (
                <div key={i}>{exchange(turn)}</div>
              ))}
            </Earlier>
          )}
          <div aria-live="polite" aria-atomic="true">
            {last && exchange(last)}
            {pending && (
              <p className="mt-2.5">Checking the evidence for “{pending}”</p>
            )}
            {failure && (
              <p role="alert" className="mt-2.5 text-destructive">
                {failure}
              </p>
            )}
          </div>
          {!pending && (
            <Button
              variant="ghost"
              size="xs"
              className="-ml-2.5 mt-3 text-[13px] font-normal text-muted-foreground"
              onClick={chat.clear}
            >
              <Trash2 size={14} aria-hidden /> Clear Q&A
            </Button>
          )}
        </Card>
      )}
    </div>
  );
}

// "Earlier questions (n)" disclosure for a chat transcript.
export function Earlier({
  count,
  children,
}: {
  count: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="mb-3.5 border-b pb-3"
    >
      <CollapsibleTrigger asChild>
        <Button
          variant="link"
          size="inline"
          className="text-[13px] font-medium text-muted-foreground"
        >
          <ChevronDown
            aria-hidden
            className={cn("transition-transform", open && "rotate-180")}
          />
          Earlier questions ({count})
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>{children}</CollapsibleContent>
    </Collapsible>
  );
}
