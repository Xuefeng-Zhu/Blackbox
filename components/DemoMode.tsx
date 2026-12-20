"use client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  Box,
  Calendar,
  Check,
  ChevronRight,
  CircleAlert,
  X,
  FileCode2,
  FlaskConical,
  Mic,
  PhoneIncoming,
  Play,
  Server,
  Square,
  Upload,
} from "lucide-react";
import { useDaytona } from "@/app/demo/Daytona";
import {
  Earlier,
  EvidenceText,
  useDemoChat,
  type ChatScope,
} from "@/app/demo/Luna";
import { OnCall } from "@/app/demo/OnCall";
import DecisionReplay from "@/app/demo/DecisionReplay";
import {
  caseReport,
  demoCases,
  downloadMarkdown,
  readCase,
  recordedInputs,
  sourceUrl,
  type CaseId,
  type DemoCase,
  type Entry,
} from "@/lib/demoCases";
import { replayPhrase } from "@/lib/voiceReplay";
import { resultSummary, verificationKind } from "@/lib/verification";
import { demoRepo } from "@/lib/replayTarget";
import { repository } from "@/lib/publicRun";
import { Timeline } from "./Panels";
import QueueLayout, { useQueueReveal } from "./QueueLayout";
import { CaseLinkStatus, CopyLinkButton, useCaseLink } from "./CaseLink";
import VoiceHints from "./VoiceHints";
import DemoVolume from "./DemoVolume";
import {
  caseVolume,
  dayLabel,
  relative,
  volumeBrief,
  volumeStats,
} from "@/lib/demoVolume";
import { confirmLike, parseTriage, type VoiceTriage } from "@/lib/voiceTriage";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { statusLabel } from "@/lib/triage";
import {
  demoCaseIds,
  initialRoom,
  personaName,
  personas,
  type Persona,
  triageMarkdown,
  type DemoTriage,
} from "@/lib/demoTriage";
import {
  DemoQueue,
  DemoTriageBar,
  useDemoActions,
  useDemoQueue,
  useDemoRoom,
  type DemoMenu,
} from "./DemoTriage";
import {
  EvidenceCard,
  MetaRow,
  evidenceTabs,
  goToEvidence,
  revealEvidence,
  utcDate,
  type EvidenceTab,
} from "./CaseKit";
import { Badge } from "@/components/ui/badge";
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
import { InputsCard, VerificationCard } from "./Verification";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import evidence from "@/app/demo/evidence.module.css";
import { cn } from "@/lib/utils";

// BB-CLOCK voice copy. Synthetic evidence only.
const clockScope: ChatScope = {
  issue: "BB-CLOCK",
  briefing:
    "Sentry caught one RangeError in Blackbox's clock display during a controlled test. The source is a reviewed Git extract with no Entire checkpoint. To test a display fix in Daytona, say, " +
    replayPhrase +
    ". Or ask a question.",
  samples: true,
  idle: "Live Q&A on the synthetic test evidence. No sign-in needed.",
  active:
    "OpenAI receives this question and the previous one. Omit private details.",
  footer: "Synthetic test evidence only. Omit private details.",
};
type Sandbox = ReturnType<typeof useDaytona>;
type Chat = ReturnType<typeof useDemoChat>;

// Demo Mode with the three public cases. Each case owns its chat and Daytona
// state, so switching never mixes questions, receipts or exports.
export default function DemoMode({
  onMenu,
}: {
  // Receives what the workspace menu needs for "Reset demo".
  onMenu?: (menu: DemoMenu | null) => void;
}) {
  const [active, setActive] = useState<CaseId>("coupon");
  useEffect(() => {
    const sync = () => setActive(readCase(location.hash));
    const frame = requestAnimationFrame(sync);
    window.addEventListener("hashchange", sync);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", sync);
    };
  }, []);
  const sandboxes = {
    coupon: useDaytona(active === "coupon"),
    period: useDaytona(active === "period", true),
    clock: useDaytona(active === "clock", "clock"),
  };
  const chats = {
    coupon: useDemoChat(sandboxes.coupon.replay),
    period: useDemoChat(sandboxes.period.replay, true),
    clock: useDemoChat(sandboxes.clock.replay, "clock", undefined, clockScope),
  };
  // Demo triage lives in a per-browser (or invited) room, separate from
  // receipts and chat. Before the room exists, defaults are shown.
  const room = useDemoRoom();
  const remote = useQuery(
    api.demoTriage.room,
    room.room ? { room: room.room } : "skip",
  );
  const triage = remote ?? initialRoom();
  const ready = !!room.room && remote !== undefined;
  const actions = useDemoActions(room, triage, active);
  // The workspace menu gets a stable reset that always uses the latest
  // actions; it resets only the room its confirmation was opened for.
  const latestReset = useRef(actions.reset);
  useEffect(() => {
    latestReset.current = actions.reset;
  });
  const reset = useCallback(
    (target: string) => latestReset.current(target),
    [],
  );
  useEffect(() => {
    onMenu?.({ room: room.room, ready, busy: actions.busy, reset });
  }, [onMenu, room.room, ready, actions.busy, reset]);
  useEffect(() => () => onMenu?.(null), [onMenu]);
  // Queue filters and invite live here, so the sidebar can unmount (mobile
  // sheet) without losing them.
  const queue = useDemoQueue(room, active);
  // Voice triage for the selected case, bound to its room, case, version and
  // persona at recording time. Uses the same versioned demo mutation.
  const act = useMutation(api.demoTriage.act);
  const roster = personas.map((p) => ({ id: p.id, name: p.name }));
  const t = triage[active];
  // null while the room loads: triage-like text is held back, not sent.
  const voice: VoiceTriage | null =
    room.room && ready
      ? {
          mode: "demo",
          issue: demoCases[active].issue,
          key: JSON.stringify([room.room, active, t.version, room.actor]),
          roster,
          actor: roster.find((r) => r.id === room.actor) ?? null,
          status: t.status,
          owner: roster.find((r) => r.id === t.owner) ?? null,
          samples: true,
          bind: () => {
            const target = room.room!;
            const caseId = active;
            const version = t.version;
            const by = room.actor;
            return (change) =>
              act({
                room: target,
                caseId,
                version,
                actor: by,
                change:
                  change.kind === "status"
                    ? { kind: "status", status: change.status }
                    : {
                        kind: "owner",
                        owner:
                          change.owner === "me"
                            ? by
                            : (change.owner as Persona | "none"),
                      },
              });
          },
        }
      : null;
  // The queue lives in the left sidebar (drawer on small screens). Detail
  // stays mounted when the sidebar collapses; switching cases remounts it,
  // which ends any live agent session for the previous case.
  return (
    <QueueLayout
      label="Incidents"
      count={demoCaseIds.length}
      sidebar={(pick) => (
        <DemoQueue
          active={active}
          triage={triage}
          ready={ready}
          room={room}
          actions={actions}
          queue={queue}
          onPick={pick}
        />
      )}
    >
      <CaseView
        key={active}
        c={demoCases[active]}
        sandbox={sandboxes[active]}
        chat={chats[active]}
        triage={triage[active]}
        voice={voice}
        toolbar={
          <DemoTriageBar
            caseId={active}
            triage={triage[active]}
            actor={room.actor}
            ready={ready}
            actions={actions}
          />
        }
      />
    </QueueLayout>
  );
}

function CaseView({
  c,
  sandbox,
  chat,
  triage,
  toolbar,
  voice,
}: {
  c: DemoCase;
  sandbox: Sandbox;
  chat: Chat;
  triage: DemoTriage;
  toolbar: ReactNode;
  voice?: VoiceTriage | null;
}) {
  const receipt = sandbox.run?.result;
  const events: Entry[] = receipt
    ? [
        ...c.timeline,
        {
          kind: "verify",
          time: new Date(receipt.finishedAt).toISOString(),
          title: "Daytona verification",
          summary: verificationKind(receipt).summary,
          detail:
            "Original and candidate compared on three inputs in an offline sandbox. No fix was deployed.",
        },
      ]
    : c.timeline;
  const [step, setStep] = useState<number | null>(null);
  useEffect(() => {
    if (step === null) return;
    const timer = setTimeout(
      () => setStep(step + 1 < events.length ? step + 1 : null),
      2200,
    );
    return () => clearTimeout(timer);
  }, [step, events.length]);
  const errorAt = c.timeline.findIndex((e) => e.kind === "error");
  // "Incidents" shows and focuses the real sidebar (or opens the sheet).
  const showQueue = useQueueReveal();
  const link = useCaseLink(c.id);
  return (
    <>
      <nav aria-label="Breadcrumb" className="bb-crumb">
        <Button
          variant="link"
          size="inline"
          className="bb-crumb-parent font-normal text-foreground/75"
          onClick={showQueue}
        >
          Incidents
        </Button>
        {/* <= 900 px the sheet trigger above replaces "Incidents /". */}
        <span aria-hidden className="bb-crumb-parent">
          /
        </span>
        {c.issue}
      </nav>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-[1_1_340px] flex-wrap items-center gap-x-4 gap-y-2 max-[1100px]:gap-2">
          <h1 className="bb-title">{c.title}</h1>
          {/* Triage status is a team decision; the sandbox badge is a real
              receipt. Nothing is deployed, so it never says "fixed". */}
          <Badge
            variant="brand"
            className="rounded-[7px] px-2.5 py-1 text-sm font-[540] max-[650px]:text-xs"
            title="Demo triage status"
          >
            {statusLabel[triage.status]} · {personaName(triage.owner)}
          </Badge>
          {receipt && (
            <Badge
              variant="success"
              className="rounded-[7px] px-2.5 py-1 text-sm font-[540] max-[650px]:text-xs"
              title="Daytona · No change deployed"
            >
              Sandbox checks passed
              <span className="sr-only"> · Daytona · No change deployed</span>
            </Badge>
          )}
        </div>
        {/* Wraps instead of overflowing, down to 320 px. */}
        <div className="flex flex-wrap gap-3 max-[650px]:w-full max-[650px]:gap-2 max-[650px]:[&>*]:flex-[1_1_auto] max-[650px]:[&>*]:px-2.5">
          <Button
            className="px-5"
            onClick={() => setStep(step === null ? 0 : null)}
          >
            {step === null ? (
              <Play data-icon="inline-start" fill="currentColor" aria-hidden />
            ) : (
              <Square
                data-icon="inline-start"
                fill="currentColor"
                aria-hidden
              />
            )}
            {step === null ? "Replay incident" : "Stop replay"}
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              downloadMarkdown(
                c.issue + "-investigation.md",
                caseReport(
                  c,
                  sandbox.report,
                  chat.turns,
                  triageMarkdown(triage),
                ),
              )
            }
          >
            <Upload data-icon="inline-start" aria-hidden />
            Export
          </Button>
          <CopyLinkButton link={link} />
        </div>
      </div>
      <CaseLinkStatus link={link} />
      <MetaRow
        className="mb-0 mt-4 max-[650px]:mt-3.5"
        items={[
          { icon: <Box aria-hidden />, label: c.service },
          { icon: <Server aria-hidden />, label: c.environment },
          {
            icon: <Calendar aria-hidden />,
            label:
              utcDate(c.time) +
              (c.dateOnly ? "" : " " + c.time.slice(11, 16) + " UTC"),
          },
        ]}
      />
      {toolbar}
      <div className="ws-split">
        <div className="flex min-w-0 flex-col gap-[18px] max-[650px]:gap-[13px]">
          <EventChart c={c} shown={step === null || step >= errorAt} />
          <Timeline events={events} step={step} />
        </div>
        <Investigation c={c} sandbox={sandbox} chat={chat} voice={voice} />
      </div>
      <Details c={c} sandbox={sandbox} />
    </>
  );
}
// Real Sentry volume: the original event and the later controlled repeats.
// Bars and counts stay hidden until the replay reaches the error step.
function EventChart({ c, shown }: { c: DemoCase; shown: boolean }) {
  return <DemoVolume c={c} shown={shown} />;
}
function Investigation({
  c,
  sandbox,
  chat,
  voice: triage,
}: {
  c: DemoCase;
  sandbox: Sandbox;
  chat: Chat;
  voice?: VoiceTriage | null;
}) {
  const [voice, setVoice] = useState<"call" | "mic" | null>(null);
  const [command, setCommand] = useState<string>();
  const receipt = sandbox.run?.result;
  const kind = receipt ? verificationKind(receipt) : null;
  const last = chat.turns.at(-1);
  const rows = receipt?.results ?? [];
  return (
    <Card
      role="region"
      aria-labelledby="investigation-title"
      className="flex min-w-0 flex-col px-[22px] py-5 [overflow-wrap:anywhere] max-[650px]:p-4"
    >
      {/* Heading and action stay siblings so the region name is just
          "Investigation"; the button wraps below on very narrow panels. */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id="investigation-title" className="bb-h2 min-w-0">
          <AudioLines
            size={28}
            color="#ff630e"
            aria-hidden
            className="shrink-0"
          />
          Investigation
        </h2>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ml-auto border-success/30 text-success shadow-none hover:bg-success-soft/60 hover:text-success max-[650px]:h-7 max-[650px]:px-2.5 max-[650px]:text-xs"
          aria-haspopup="dialog"
          disabled={!!chat.pending}
          onClick={() => setVoice("call")}
        >
          <PhoneIncoming data-icon="inline-start" aria-hidden />
          Try on-call
        </Button>
      </div>
      <p className="mt-[15px] leading-normal max-[650px]:text-sm">
        {c.finding}
      </p>
      <h3 className="bb-h3">Evidence</h3>
      <ol className="grid gap-2.5">
        {c.evidence.map((text, i) => (
          <li key={text} className="flex gap-[11px] text-sm leading-[1.44]">
            <span aria-hidden className="bb-num">
              {i + 1}
            </span>
            <div className="min-w-0">
              <EvidenceText text={text} go={goToEvidence} />
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-3 flex flex-wrap items-center gap-[11px] text-xs text-muted-foreground">
        <Button
          className="px-[18px]"
          disabled={sandbox.pending}
          onClick={() => void sandbox.replay()}
          // Visible text stays first in the name (WCAG 2.5.3).
          aria-label={
            receipt && !sandbox.pending
              ? `Run again: ${c.issue} sandbox test`
              : undefined
          }
        >
          <FlaskConical
            data-icon="inline-start"
            aria-hidden
            className="text-[#ff8b4b]"
          />
          {sandbox.pending
            ? "Verifying…"
            : receipt
              ? "Run again"
              : "Generate and test"}
        </Button>
        <span>
          GPT-6 Luna + Daytona ·{" "}
          {c.language === "TypeScript"
            ? "Node.js and Next.js"
            : "Python sandbox"}
          {receipt && " · Runs from the last 10 minutes may be reused"}
        </span>
      </div>
      <div role="status">
        {sandbox.pending && (
          <p className="bb-note mt-2.5">
            Generating a test and running three inputs in Daytona…
          </p>
        )}
        {sandbox.failure && (
          <p className="mt-2.5 text-[13.5px] text-destructive">
            {sandbox.failure}
          </p>
        )}
        {receipt && kind && !sandbox.pending && (
          <div className="mt-3 rounded-lg bg-success-soft/60 p-3 text-sm text-success">
            <b className="flex items-center gap-1.5 font-semibold">
              <Check size={15} aria-hidden /> {kind.summary}
            </b>
            <p className="mt-1">
              {resultSummary(rows, !!sandbox.run?.cached)}{" "}
              {/* A button, not a hash link: the hash selects the case. */}
              <Button
                type="button"
                variant="link"
                size="inline"
                className="text-success underline"
                onClick={() => goToEvidence(4)}
              >
                Full receipt
              </Button>
            </p>
          </div>
        )}
      </div>
      {receipt?.detail && (
        // Closed by default: a generated candidate, not the deployed change.
        <Collapsible key={c.id} className="mt-2.5 rounded-lg border">
          <CollapsibleTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              className="group h-auto w-full justify-start gap-2 whitespace-normal rounded-lg px-3 py-2 text-left"
            >
              <ChevronRight
                aria-hidden
                className="text-muted-foreground transition-transform group-data-[state=open]:rotate-90"
              />
              <span className="min-w-0 flex-1">
                <span className="block">Proposed fix</span>
                <code className="block text-xs font-normal text-muted-foreground">
                  {receipt.detail.frame} · L{receipt.detail.line}
                </code>
              </span>
              <Badge variant="muted" className="shrink-0">
                Sandbox only
              </Badge>
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="border-t px-3 pb-3 pt-2">
            <p className="text-xs text-muted-foreground">
              Generated by GPT-6 Luna and tested only in a Daytona sandbox. Not
              committed or deployed.
            </p>
            {/* Generated candidate only. The original source is never shown. */}
            <div
              className="bb-diff mt-2"
              aria-label="Proposed fix, sandbox only"
            >
              <div className="head">
                {receipt.detail.frame} · generated caller-side validation
              </div>
              <div className="hunk">
                @@ {receipt.detail.method} · L{receipt.detail.line} @@
              </div>
              <div className="del">
                − {receipt.detail.method}(…) without validation
              </div>
              {receipt.detail.candidate.split("\n").map((line, i) => (
                <div className="add" key={i}>
                  + {line}
                </div>
              ))}
            </div>
          </CollapsibleContent>
        </Collapsible>
      )}
      <div className="mt-auto pt-1" id="luna-qa">
        {last || chat.pending || chat.failure ? (
          <div
            className="mt-3 rounded-lg bg-muted p-3 text-sm"
            role="status"
            aria-live="polite"
          >
            <div className="mb-1.5 flex items-start justify-between gap-3">
              <strong dir="auto" className="font-semibold">
                {chat.pending || last?.question}
              </strong>
              <Button
                variant="ghost"
                size="icon-xs"
                className="-mr-1 -mt-1 text-muted-foreground"
                disabled={!!chat.pending}
                onClick={chat.clear}
                aria-label="Show suggested questions"
              >
                <X aria-hidden />
              </Button>
            </div>
            {chat.pending ? (
              "Checking the evidence…"
            ) : chat.failure ? (
              <span role="alert" className="text-destructive">
                {chat.failure}
              </span>
            ) : last ? (
              <>
                <div dir="auto" className="whitespace-pre-wrap">
                  <EvidenceText text={last.text} go={goToEvidence} />
                </div>
                <small className="mt-1 block font-mono text-xs text-muted-foreground">
                  {last.model === "Daytona"
                    ? "Daytona · Voice command"
                    : "GPT-6 Luna · OpenAI · " + last.model}
                </small>
              </>
            ) : null}
            {chat.turns.length > 1 && !chat.pending && (
              <div className="mt-2.5">
                <Earlier count={chat.turns.length - 1}>
                  {chat.turns.slice(0, -1).map((t, i) => (
                    <p key={i} className="mt-2">
                      <strong dir="auto">{t.question}</strong>
                      <br />
                      <EvidenceText text={t.text} go={goToEvidence} />
                    </p>
                  ))}
                </Earlier>
              </div>
            )}
          </div>
        ) : (
          <>
            <h3 className="bb-h3">Suggested follow-up questions</h3>
            <div className="flex flex-wrap gap-[7px]">
              {c.prompts.map((q) => (
                <Button
                  key={q}
                  variant="outline"
                  size="sm"
                  className="h-auto min-h-8 whitespace-normal rounded-full py-1 pl-3 pr-2 text-left font-[480] shadow-none"
                  onClick={() => void chat.ask(q)}
                >
                  {q}
                  <ChevronRight size={14} data-icon="inline-end" aria-hidden />
                </Button>
              ))}
            </div>
          </>
        )}
        <VoiceHints
          issue={c.issue}
          roster={personas.map((p) => ({ id: p.id, name: p.name }))}
        />
        <div className="mt-3 text-xs text-muted-foreground">
          <span>
            {chat.scope?.idle ??
              "GPT-6 Luna · Sends your question and the public test evidence"}
          </span>
        </div>
        <form
          className="mt-[7px]"
          onSubmit={(e) => {
            e.preventDefault();
            // Triage commands never go to Luna; preview them instead.
            if (
              triage !== undefined &&
              (confirmLike(chat.draft) ||
                parseTriage(chat.draft, triage?.roster ?? []))
            ) {
              setCommand(chat.draft);
              chat.setDraft("");
              setVoice("mic");
              return;
            }
            void chat.ask(chat.draft);
          }}
        >
          <InputGroup className="h-auto rounded-[10px] p-[7px]">
            <InputGroupInput
              placeholder="Ask about this incident…"
              aria-label="Ask about this incident"
              value={chat.draft}
              maxLength={500}
              readOnly={!!chat.pending}
              className="h-8 px-1.5 text-sm md:text-sm"
              onChange={(e) => chat.setDraft(e.target.value)}
            />
            <InputGroupAddon align="inline-end" className="gap-2 py-0 pr-0">
              <InputGroupButton
                size="icon-sm"
                className="rounded-full"
                aria-label="Ask by microphone with AssemblyAI"
                title="Ask by microphone with AssemblyAI"
                disabled={!!chat.pending}
                onClick={() => setVoice("mic")}
              >
                <Mic className="size-[19px]" aria-hidden />
              </InputGroupButton>
              <InputGroupButton
                type="submit"
                variant="brand"
                size="icon-sm"
                className="rounded-full disabled:opacity-70"
                disabled={!!chat.pending || !chat.draft.trim()}
                aria-label="Send question"
              >
                <ArrowRight className="size-5" aria-hidden />
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
        </form>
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
    </Card>
  );
}
// Below the fold: one tabbed section. Error (default), Changes, Inputs and
// Verification; only the selected panel is visible. Panels stay mounted so
// their ids and local state survive tab switches; citations and Full receipt
// select the tab through revealEvidence (goToEvidence). Functional wording
// only: no vendor names in this section. Generate and test lives above only.
export function Details({ c, sandbox }: { c: DemoCase; sandbox: Sandbox }) {
  const inputs = recordedInputs(c.id);
  const link = sourceUrl(c);
  const ts = c.language === "TypeScript";
  const volume = caseVolume(c.id);
  const stats = volumeStats(volume);
  const others = (c.files ?? []).filter((f) => f !== c.frame);
  const replay = c.id === "coupon";
  // File paths may wrap after a slash, never mid-name, in narrow cards.
  const path = (f: string) =>
    f
      .split("/")
      .flatMap((part, i, all) =>
        i < all.length - 1 ? [part + "/", <wbr key={i} />] : [part],
      );
  // CaseView is keyed by case, so the tab resets to Error on case change.
  const [tab, setTab] = useState<EvidenceTab>("error");
  const [jump, setJump] = useState<{ id: string; n: number } | null>(null);
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    const reveal = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      const target = evidenceTabs[id];
      if (!target) return;
      e.preventDefault();
      setTab(target);
      setJump((j) => ({ id, n: (j?.n ?? 0) + 1 }));
    };
    window.addEventListener(revealEvidence, reveal);
    return () => window.removeEventListener(revealEvidence, reveal);
  }, []);
  // After the panel is shown: tab bar into view, focus on the cited card.
  useEffect(() => {
    if (!jump) return;
    section.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    const el = document.getElementById(jump.id);
    if (!el) return;
    if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
    el.focus({ preventScroll: true });
  }, [jump]);
  const reason =
    c.id === "coupon" ? (
      <>
        The code is missing from the coupon table, so <code>{c.method}</code>{" "}
        raises at line {c.line}.
      </>
    ) : c.id === "clock" ? (
      <>
        The input is past the largest valid Date, so <code>{c.method}</code>{" "}
        throws.
      </>
    ) : (
      <>
        Identical <code>period_start</code> and <code>period_end</code>: the
        period is shorter than one whole day.
      </>
    );
  const panel = cn(evidence.panel, "data-[state=inactive]:hidden");
  const trigger =
    "flex-1 px-1.5 max-[379px]:text-[13px] min-[480px]:flex-none min-[480px]:px-3";
  return (
    <section
      ref={section}
      aria-labelledby="evidence-title"
      className="scroll-mt-4 pb-2"
    >
      <h2 id="evidence-title" className="bb-h2 mt-2.5 text-xl">
        Evidence and verification
      </h2>
      <Tabs
        value={tab}
        onValueChange={(v) => setTab(v as EvidenceTab)}
        className="mt-2"
      >
        <TabsList aria-labelledby="evidence-title">
          <TabsTrigger value="error" className={trigger}>
            Error
          </TabsTrigger>
          <TabsTrigger value="changes" className={trigger}>
            Changes
          </TabsTrigger>
          <TabsTrigger value="inputs" className={trigger}>
            Inputs
          </TabsTrigger>
          <TabsTrigger value="verification" className={trigger}>
            Verification
          </TabsTrigger>
        </TabsList>
        <TabsContent value="error" forceMount className={panel}>
          <EvidenceCard
            id="ev-sentry"
            source="Original error event"
            title={c.error}
          >
            <div className={cn("mt-3", evidence.cols)}>
              <div className="bb-trace my-0">
                <div className="bb-trace-title">
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    <FileCode2 size={17} aria-hidden />
                    {c.frame}
                  </span>
                  {link ? (
                    <a
                      href={link + "#L" + c.line}
                      target="_blank"
                      rel="noreferrer"
                    >
                      L{c.line} <ArrowUpRight size={15} aria-hidden />
                    </a>
                  ) : (
                    <span>
                      {c.method} · L{c.line}
                    </span>
                  )}
                </div>
                {c.id === "coupon" && (
                  <pre>
                    <span>
                      <em>20</em>percent_off = _PERCENT_OFF.get(code)
                    </span>
                    <span>
                      <em>21</em>if percent_off is None:
                    </span>
                    <span>
                      <em>22</em>
                      {'    msg = f"unknown coupon code: {code!r}"'}
                    </span>
                    <span className="bb-raised">
                      <em>23</em>
                      {"    "}raise UnknownCouponError(msg)
                    </span>
                  </pre>
                )}
                <div className="bb-exception">
                  <CircleAlert size={18} aria-hidden />
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    {c.message}
                  </span>
                </div>
              </div>
              <dl className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-sm leading-normal">
                <dt className="font-semibold">Events</dt>
                <dd className="min-w-0">
                  {volumeBrief(volume)}
                  {stats.repeats ? " · " + stats.total + " in this issue" : ""}
                  <span className="mt-0.5 block text-[13px] text-foreground/75">
                    {volume && stats.repeats
                      ? "This trace is the original. Repeats arrived on " +
                        dayLabel(volume.date) +
                        ", all within " +
                        relative(stats.within).slice(1) +
                        " of the first; only that date and relative times are public. "
                      : ""}
                    Test events, not customer traffic.
                    {c.dateOnly
                      ? " Only the original event date is public."
                      : ""}
                  </span>
                </dd>
                <dt className="font-semibold">Why</dt>
                <dd className="min-w-0">{reason}</dd>
              </dl>
            </div>
          </EvidenceCard>
        </TabsContent>
        <TabsContent value="changes" forceMount className={panel}>
          <div className={cn(replay && evidence.cols)}>
            {c.source === "entire" ? (
              <EvidenceCard
                id="ev-entire"
                className={evidence.stack}
                source="Release change · agent checkpoint"
                title={"Checkpoint " + c.checkpoint}
                aside={
                  c.matched && (
                    <Badge variant="success">
                      <Check aria-hidden /> Commit matches release
                    </Badge>
                  )
                }
              >
                <div className={cn(!replay && evidence.cols)}>
                  <p className="min-w-0">
                    Commit{" "}
                    <a
                      href={repository + "/commit/" + c.commit}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <code>{c.commit?.slice(0, 12)}</code>
                    </a>{" "}
                    matches all 40 characters of the error event&apos;s release.
                    A match alone cannot prove the change caused the error.
                  </p>
                  <div className="min-w-0">
                    {link && (
                      <div className="bb-files">
                        <a
                          href={link + "#L" + c.line}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <FileCode2 size={15} aria-hidden />
                          <span>{path(c.frame)}</span>
                          <Badge variant="brand">Error site · L{c.line}</Badge>
                        </a>
                      </div>
                    )}
                    {others.length > 0 && (
                      <Collapsible className="mt-2">
                        <CollapsibleTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="group -ml-2 h-auto min-h-8 whitespace-normal text-left text-sm"
                          >
                            <ChevronRight
                              aria-hidden
                              data-icon="inline-start"
                              className="transition-transform group-data-[state=open]:rotate-90"
                            />
                            {others.length} other changed{" "}
                            {others.length === 1 ? "file" : "files"} in this
                            checkpoint
                          </Button>
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                          <div className="bb-files mt-1">
                            {others.map((f) => (
                              <a
                                key={f}
                                href={sourceUrl(c, f)}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <FileCode2 size={15} aria-hidden />
                                <span>{f}</span>
                              </a>
                            ))}
                          </div>
                        </CollapsibleContent>
                      </Collapsible>
                    )}
                  </div>
                </div>
              </EvidenceCard>
            ) : (
              <EvidenceCard
                id="ev-entire"
                className={evidence.stack}
                source="Source · no agent checkpoint"
                title="Reviewed Git extract"
              >
                <div className={evidence.cols}>
                  <p className="min-w-0">
                    Two reviewed lines of Blackbox&apos;s clock display. The
                    server checks them by hash and sends them only to the model
                    that proposes the candidate and to the isolated sandbox;
                    they are not published or exported. No agent checkpoint
                    exists, so no agent change is attributed.
                  </p>
                  <div className="bb-files min-w-0">
                    <div>
                      <FileCode2 size={15} aria-hidden />
                      <span>{c.frame} L204–205</span>
                      <Badge variant="brand">Error site · L{c.line}</Badge>
                    </div>
                  </div>
                </div>
              </EvidenceCard>
            )}
            {replay && <DecisionReplay neutral />}
          </div>
        </TabsContent>
        <TabsContent value="inputs" forceMount className={panel}>
          <InputsCard
            id="ev-inputs"
            source={
              c.id === "coupon"
                ? "Recorded inputs · $12.00 order"
                : c.id === "clock"
                  ? "Known inputs"
                  : "Incident input"
            }
            title={
              c.id === "coupon"
                ? "Coupon comparison"
                : c.id === "clock"
                  ? "Timestamps"
                  : "Billing period"
            }
            rows={inputs.map((row) => ({
              key: row.label,
              incident: row.incident,
              outcome: row.outcome,
              label:
                c.id === "coupon" ? (
                  <code>{row.label}</code>
                ) : (
                  Object.entries(row.args).map(([k, v]) => (
                    <div
                      key={k}
                      className="text-[13px] [overflow-wrap:anywhere]"
                    >
                      <code>{k}</code> {JSON.stringify(v)}
                    </div>
                  ))
                ),
            }))}
            note={
              c.id === "coupon"
                ? "Only the invalid code raised the original error event. The other two are local comparison runs at the same revision."
                : c.id === "clock"
                  ? "The first input is past the largest valid Date. The candidate must render — for it and leave both controls unchanged."
                  : "Identical start and end dates. Negative amounts would represent credits. No real payment took place."
            }
          />
        </TabsContent>
        <TabsContent value="verification" forceMount className={panel}>
          <VerificationCard
            run={sandbox.run}
            pending={sandbox.pending}
            failure={sandbox.failure}
            engine={ts ? "Node.js + Next.js route" : "Python"}
            target={{
              repo: ts ? "Blackbox" : demoRepo,
              frame: c.frame,
              line: c.line,
              href: link && link + "#L" + c.line,
            }}
            method={
              ts ? (
                <>
                  A model proposes a display guard for <code>clock</code> from
                  the known inputs. The sandbox runs the original and candidate
                  in Node.js with source maps, then through a Next.js route
                  handler. Nothing is deployed.
                </>
              ) : (
                <>
                  A model reads the error frame and checkpoint{" "}
                  <code>{c.checkpoint}</code>, then proposes inputs and a
                  validation rule for <code>{c.method}</code>. The sandbox runs
                  the original and candidate in offline Python. Nothing is
                  deployed.
                </>
              )
            }
            note="Run again reuses a result less than 10 minutes old."
            context={
              c.id === "period"
                ? {
                    incident: (
                      <>
                        <code>period_start</code> = <code>period_end</code>
                      </>
                    ),
                    controls: (
                      <>
                        Values in cents, returned by <code>{c.method}</code>.
                      </>
                    ),
                  }
                : c.id === "clock"
                  ? {
                      incident: (
                        <>
                          Out-of-range timestamp{" "}
                          <code>
                            {String(Object.values(inputs[0].args)[0])}
                          </code>
                        </>
                      ),
                      dash: "A literal em dash, the text the candidate displays. Not missing data.",
                    }
                  : undefined
            }
          />
        </TabsContent>
      </Tabs>
    </section>
  );
}
