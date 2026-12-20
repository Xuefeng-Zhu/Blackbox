"use client";
import { useEffect, useState, type ReactNode } from "react";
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
import { clock } from "@/lib/incident";
import { replayPhrase } from "@/lib/voiceReplay";
import { resultSummary, verificationKind } from "@/lib/verification";
import { demoRepo } from "@/lib/replayTarget";
import { repository } from "@/lib/publicRun";
import { PanelCard, Timeline } from "./Panels";
import QueueLayout from "./QueueLayout";
import VoiceHints from "./VoiceHints";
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
} from "./DemoTriage";
import {
  EvidenceCard,
  MetaRow,
  SandboxCard,
  goToEvidence,
  utcDate,
} from "./CaseKit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
} from "@/components/ui/table";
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
export default function DemoMode({ openCases }: { openCases: () => void }) {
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
        openCases={openCases}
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
  openCases,
  triage,
  toolbar,
  voice,
}: {
  c: DemoCase;
  sandbox: Sandbox;
  chat: Chat;
  openCases: () => void;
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
          time: clock(receipt.finishedAt),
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
  return (
    <>
      <nav aria-label="Breadcrumb" className="bb-crumb">
        <Button
          variant="link"
          size="inline"
          className="font-normal text-foreground/75"
          onClick={openCases}
        >
          Incidents
        </Button>
        <span aria-hidden>/</span>
        {c.issue}
      </nav>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-[1_1_340px] flex-wrap items-center gap-x-4 gap-y-2 max-[1100px]:gap-2">
          <h1 className="bb-title">{c.title}</h1>
          {/* Triage status is a team decision; Fix verified is a real receipt. */}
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
              title="Real Daytona receipt"
            >
              Fix verified · Daytona
            </Badge>
          )}
        </div>
        <div className="flex gap-3 max-[650px]:w-full max-[650px]:[&>*]:flex-1 max-[650px]:[&>*]:px-2.5">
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
        </div>
      </div>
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
// One real event. No synthetic buckets: a single marker at its UTC time, or
// centered on the date when only the date is public.
function EventChart({ c, shown }: { c: DemoCase; shown: boolean }) {
  const [hover, setHover] = useState(false);
  const d = new Date(c.time);
  const at = c.dateOnly
    ? 50
    : ((d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds()) /
        86400) *
      100;
  const when = c.dateOnly ? utcDate(c.time) : c.time.slice(11, 19) + " UTC";
  return (
    <PanelCard
      title="Error volume"
      label="Error volume"
      className="bb-chart"
      aside={
        <>
          Total <b>{shown ? 1 : 0}</b> event
        </>
      }
    >
      <div className="bb-plot">
        <div className="bb-units">Events</div>
        {[0, 1].map((n) => (
          <div key={n} className="bb-tick" style={{ bottom: n * 100 + "%" }}>
            <span>{n}</span>
          </div>
        ))}
        <div
          className="bb-event"
          style={{ left: at + "%" }}
          onMouseEnter={() => setHover(true)}
          onMouseLeave={() => setHover(false)}
          role="img"
          aria-label={"1 event · " + when}
        >
          <i style={{ height: shown ? "100%" : 0 }} />
        </div>
        {c.dateOnly ? (
          <span className="bb-xlabel" style={{ left: "50%" }}>
            {utcDate(c.time)}
          </span>
        ) : (
          ["00:00", "06:00", "12:00", "18:00", "24:00"].map((label, i) => (
            <span
              key={label}
              className="bb-xlabel"
              style={{ left: i * 25 + "%" }}
            >
              {label}
            </span>
          ))
        )}
        {hover && shown && (
          <div
            className="bb-tooltip"
            style={{ left: Math.min(86, Math.max(14, at)) + "%" }}
          >
            {when} · 1 event
          </div>
        )}
        <div className="bb-axis">
          {c.dateOnly ? "Date (UTC)" : "Time (UTC) · " + utcDate(c.time)}
        </div>
      </div>
    </PanelCard>
  );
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
      <h2 id="investigation-title" className="bb-h2">
        <AudioLines size={28} color="#ff630e" aria-hidden />
        Investigation
      </h2>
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
      {receipt?.detail && (
        <>
          <h3 className="bb-h3">
            Relevant change{" "}
            <code className="ml-1 text-[13px]">{receipt.detail.frame}</code>
          </h3>
          {/* Generated candidate only. The original source is never shown. */}
          <div className="bb-diff" aria-label="Candidate change">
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
        </>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-[11px] text-xs text-muted-foreground">
        <Button
          className="px-[18px]"
          disabled={sandbox.pending}
          onClick={() => void sandbox.replay()}
        >
          <FlaskConical
            data-icon="inline-start"
            aria-hidden
            className="text-[#ff8b4b]"
          />
          {sandbox.pending ? "Verifying…" : "Generate and test"}
        </Button>
        <span>
          GPT-6 Luna + Daytona ·{" "}
          {c.language === "TypeScript"
            ? "Node.js and Next.js"
            : "Python sandbox"}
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
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 text-xs text-muted-foreground">
          <span>
            {chat.scope?.idle ??
              "GPT-6 Luna · Sends your question and the public test evidence"}
          </span>
          <Button
            type="button"
            variant="link"
            size="inline"
            className="text-[13px] text-success"
            disabled={!!chat.pending}
            onClick={() => setVoice("call")}
          >
            <PhoneIncoming size={14} aria-hidden />
            Try on-call
          </Button>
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
// Below the fold: full evidence and the complete receipt.
function Details({ c, sandbox }: { c: DemoCase; sandbox: Sandbox }) {
  const inputs = recordedInputs(c.id);
  const link = sourceUrl(c);
  const ts = c.language === "TypeScript";
  return (
    <div className="pb-2">
      <h2 className="bb-h2 mt-2.5 text-xl">Evidence and verification</h2>
      <div className="ws-grid mt-3">
        <div className="ws-col">
          <EvidenceCard
            id="ev-sentry"
            source="Sentry · latest event"
            title={c.error}
            aside={<Badge variant="muted">1 event</Badge>}
          >
            <div className="bb-trace mt-3.5">
              <div className="bb-trace-title">
                <span>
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
                {c.message}
              </div>
            </div>
            <p className="bb-note">
              Sentry recorded exactly one controlled event for this issue. No
              customer traffic.
              {c.dateOnly ? " Only the event date is public." : ""}
            </p>
          </EvidenceCard>
          {c.source === "entire" ? (
            <EvidenceCard
              id="ev-entire"
              source="Entire · checkpoint"
              title={"Checkpoint " + c.checkpoint}
              aside={
                c.matched && (
                  <Badge variant="success">
                    <Check aria-hidden /> Release matches
                  </Badge>
                )
              }
            >
              <p>
                {c.agent ? c.agent + " · " : ""}Commit{" "}
                <a
                  href={repository + "/commit/" + c.commit}
                  target="_blank"
                  rel="noreferrer"
                >
                  <code>{c.commit?.slice(0, 12)}</code>
                </a>{" "}
                matches all 40 characters of the Sentry release. A match alone
                cannot prove the change caused the error.
              </p>
              {c.files && (
                <div className="bb-files">
                  {c.files.map((f) => (
                    <a
                      key={f}
                      href={sourceUrl(c, f)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <FileCode2 size={15} aria-hidden />
                      <span>{f}</span>
                      {f === c.frame && (
                        <Badge variant="brand">Error site</Badge>
                      )}
                    </a>
                  ))}
                </div>
              )}
            </EvidenceCard>
          ) : (
            <EvidenceCard
              id="ev-entire"
              source="Source · no Entire checkpoint"
              title="Reviewed Git extract"
            >
              <p>
                Two reviewed lines of Blackbox&apos;s clock display, shown here
                as <code>display.ts</code> L204–205. The server checks the
                extract by hash and sends it only to GPT-6 Luna and the Daytona
                sandbox. It is not published or exported.
              </p>
              <p className="bb-note">
                No Entire checkpoint exists for this case, so no agent change is
                attributed.
              </p>
            </EvidenceCard>
          )}
          {c.id === "coupon" && <DecisionReplay />}
        </div>
        <div className="ws-col">
          <SandboxCard
            run={sandbox.run}
            pending={sandbox.pending}
            failure={sandbox.failure}
            shared
            target={{
              repo: ts ? "Blackbox" : demoRepo,
              frame: c.frame,
              line: c.line,
              href: link && link + "#L" + c.line,
            }}
            intro={
              ts ? (
                <>
                  GPT-6 Luna proposes a display guard for <code>clock</code>{" "}
                  from the known inputs. Daytona runs the original and candidate
                  in Node.js with source maps, then through a Next.js route
                  handler, where the incident turns from HTTP 500 into 200.
                  Nothing is deployed.
                </>
              ) : (
                <>
                  GPT-6 Luna reads the Sentry frame and Entire checkpoint{" "}
                  <code>{c.checkpoint}</code>, then proposes inputs and a
                  validation rule for <code>{c.method}</code>. Daytona runs the
                  original and candidate in an offline Python sandbox. Nothing
                  is deployed.
                </>
              )
            }
            note="Results are shared for 10 minutes per incident. Only public test evidence is shown."
          />
          <EvidenceCard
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
          >
            <Table className="mt-3 border-t text-sm">
              <TableBody>
                {inputs.map((row) => (
                  <TableRow key={row.label}>
                    <TableHead
                      scope="row"
                      className="h-auto py-2.5 pl-0 align-top text-sm font-medium text-foreground [overflow-wrap:anywhere]"
                    >
                      {c.id === "coupon" ? (
                        <code>{row.label}</code>
                      ) : (
                        Object.entries(row.args).map(([k, v]) => (
                          <div key={k} className="text-[12.5px]">
                            <code>{k}</code> {JSON.stringify(v)}
                          </div>
                        ))
                      )}
                    </TableHead>
                    <TableCell
                      className={cn(
                        "whitespace-nowrap py-2.5 pr-0 text-right align-top font-mono text-[13px] font-semibold max-[650px]:whitespace-normal",
                        row.incident && "text-status-open",
                      )}
                    >
                      {row.outcome}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <p className="bb-note">
              {c.id === "coupon"
                ? "Only the invalid code reached Sentry. The other two are local comparison runs at the same revision."
                : c.id === "clock"
                  ? "The first input is past the largest valid Date. The candidate must render — for it and leave both controls unchanged."
                  : "Identical start and end dates. Negative amounts would represent credits. No real payment took place."}
            </p>
          </EvidenceCard>
        </div>
      </div>
    </div>
  );
}
