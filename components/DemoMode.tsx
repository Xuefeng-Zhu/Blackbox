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
import { EvidenceText, useDemoChat, type ChatScope } from "@/app/demo/Luna";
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
import { Timeline } from "./Panels";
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
  useDemoRoom,
} from "./DemoTriage";
import { Card, SandboxCard, goToEvidence, utcDate } from "./CaseKit";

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
      <div className="crumb">
        <button onClick={openCases}>Incidents</button>
        <span>/</span>
        {c.issue}
      </div>
      <div className="headline">
        <div className="name">
          <h1>{c.title}</h1>
          {/* Triage status is a team decision; Fix verified is a real receipt. */}
          <span className="badge" title="Demo triage status">
            {statusLabel[triage.status]} · {personaName(triage.owner)}
          </span>
          {receipt && (
            <span className="badge green" title="Real Daytona receipt">
              Fix verified · Daytona
            </span>
          )}
        </div>
        <div className="actions">
          <button
            className="btn primary"
            onClick={() => setStep(step === null ? 0 : null)}
          >
            {step === null ? (
              <Play fill="currentColor" />
            ) : (
              <Square fill="currentColor" />
            )}
            {step === null ? "Replay incident" : "Stop replay"}
          </button>
          <button
            className="btn"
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
            <Upload />
            Export
          </button>
        </div>
      </div>
      <div className="meta">
        <span>
          <Box />
          {c.service}
        </span>
        <span>
          <Server />
          {c.environment}
        </span>
        <span>
          <Calendar />
          {utcDate(c.time)}
          {c.dateOnly ? "" : " " + c.time.slice(11, 16) + " UTC"}
        </span>
      </div>
      {toolbar}
      <div className="grid">
        <div className="left">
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
    <section className="chart">
      <div className="row">
        <h2>Error volume</h2>
        <span>
          Total <b>{shown ? 1 : 0}</b> event
        </span>
      </div>
      <div className="plot">
        <div className="units">Events</div>
        {[0, 1].map((n) => (
          <div key={n} className="tick" style={{ bottom: n * 100 + "%" }}>
            <span>{n}</span>
          </div>
        ))}
        <div
          className="ws-event"
          style={{ left: at + "%" }}
          onMouseEnter={() => setHover(true)}
          onMouseLeave={() => setHover(false)}
          role="img"
          aria-label={"1 event · " + when}
        >
          <i style={{ height: shown ? "100%" : 0 }} />
        </div>
        {c.dateOnly ? (
          <span className="xlabel" style={{ left: "50%" }}>
            {utcDate(c.time)}
          </span>
        ) : (
          ["00:00", "06:00", "12:00", "18:00", "24:00"].map((label, i) => (
            <span key={label} className="xlabel" style={{ left: i * 25 + "%" }}>
              {label}
            </span>
          ))
        )}
        {hover && shown && (
          <div
            className="tooltip"
            style={{ left: Math.min(86, Math.max(14, at)) + "%" }}
          >
            {when} · 1 event
          </div>
        )}
        <div className="axis">
          {c.dateOnly ? "Date (UTC)" : "Time (UTC) · " + utcDate(c.time)}
        </div>
      </div>
    </section>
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
    <section className="investigate">
      <h2>
        <AudioLines size={28} color="#ff630e" />
        Investigation
      </h2>
      <p>{c.finding}</p>
      <h3>Evidence</h3>
      <ol>
        {c.evidence.map((text) => (
          <li key={text}>
            <div>
              <EvidenceText text={text} go={goToEvidence} />
            </div>
          </li>
        ))}
      </ol>
      {receipt?.detail && (
        <>
          <h3>
            Relevant change <code>{receipt.detail.frame}</code>
          </h3>
          {/* Generated candidate only. The original source is never shown. */}
          <div className="diff" aria-label="Candidate change">
            <div>{receipt.detail.frame} · generated caller-side validation</div>
            <div>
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
      <div className="verify">
        <button
          className="btn primary ws-generate"
          disabled={sandbox.pending}
          onClick={() => void sandbox.replay()}
        >
          <FlaskConical />
          {sandbox.pending ? "Verifying…" : "Generate and test"}
        </button>
        <span>
          GPT-6 Luna + Daytona ·{" "}
          {c.language === "TypeScript"
            ? "Node.js and Next.js"
            : "Python sandbox"}
        </span>
      </div>
      <div role="status">
        {sandbox.pending && (
          <p className="ws-note">
            Generating a test and running three inputs in Daytona…
          </p>
        )}
        {sandbox.failure && <p className="ws-alert">{sandbox.failure}</p>}
        {receipt && kind && !sandbox.pending && (
          <div className="results">
            <b>
              <Check size={15} /> {kind.summary}
            </b>
            <p>
              {resultSummary(rows, !!sandbox.run?.cached)}{" "}
              {/* A button, not a hash link: the hash selects the case. */}
              <button
                type="button"
                className="ws-link"
                onClick={() => goToEvidence(4)}
              >
                Full receipt
              </button>
            </p>
          </div>
        )}
      </div>
      <div className="questions" id="luna-qa">
        {last || chat.pending || chat.failure ? (
          <div className="response" role="status" aria-live="polite">
            <div className="row">
              <strong dir="auto">{chat.pending || last?.question}</strong>
              <button
                disabled={!!chat.pending}
                onClick={chat.clear}
                aria-label="Show suggested questions"
              >
                ×
              </button>
            </div>
            {chat.pending ? (
              "Checking the evidence…"
            ) : chat.failure ? (
              <span role="alert">{chat.failure}</span>
            ) : last ? (
              <>
                <div dir="auto" style={{ whiteSpace: "pre-wrap" }}>
                  <EvidenceText text={last.text} go={goToEvidence} />
                </div>
                <small>
                  {last.model === "Daytona"
                    ? "Daytona · Voice command"
                    : "GPT-6 Luna · OpenAI · " + last.model}
                </small>
              </>
            ) : null}
            {chat.turns.length > 1 && !chat.pending && (
              <details className="ws-earlier">
                <summary>Earlier questions ({chat.turns.length - 1})</summary>
                {chat.turns.slice(0, -1).map((t, i) => (
                  <p key={i}>
                    <strong dir="auto">{t.question}</strong>
                    <br />
                    <EvidenceText text={t.text} go={goToEvidence} />
                  </p>
                ))}
              </details>
            )}
          </div>
        ) : (
          <>
            <h3>Suggested follow-up questions</h3>
            <div className="chips">
              {c.prompts.map((q) => (
                <button key={q} onClick={() => void chat.ask(q)}>
                  {q}
                  <ChevronRight size={14} />
                </button>
              ))}
            </div>
          </>
        )}
        <VoiceHints
          issue={c.issue}
          roster={personas.map((p) => ({ id: p.id, name: p.name }))}
        />
        <div className="mode ws-mode-row">
          <span>
            {chat.scope?.idle ??
              "GPT-6 Luna · Sends your question and the public test evidence"}
          </span>
          <button
            type="button"
            className="ws-oncall"
            disabled={!!chat.pending}
            onClick={() => setVoice("call")}
          >
            <PhoneIncoming size={14} />
            Try on-call
          </button>
        </div>
        <form
          className="ask"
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
          <input
            placeholder="Ask about this incident…"
            aria-label="Ask about this incident"
            value={chat.draft}
            maxLength={500}
            readOnly={!!chat.pending}
            onChange={(e) => chat.setDraft(e.target.value)}
          />
          <button
            type="button"
            className="icon"
            aria-label="Ask by microphone with AssemblyAI"
            title="Ask by microphone with AssemblyAI"
            disabled={!!chat.pending}
            onClick={() => setVoice("mic")}
          >
            <Mic size={19} />
          </button>
          <button
            className="submit"
            disabled={!!chat.pending || !chat.draft.trim()}
            aria-label="Send question"
          >
            <ArrowRight size={20} />
          </button>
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
    </section>
  );
}

// Below the fold: full evidence and the complete receipt.
function Details({ c, sandbox }: { c: DemoCase; sandbox: Sandbox }) {
  const inputs = recordedInputs(c.id);
  const link = sourceUrl(c);
  const ts = c.language === "TypeScript";
  return (
    <div className="ws-details">
      <h2>Evidence and verification</h2>
      <div className="ws-grid">
        <div className="ws-col">
          <Card
            id="ev-sentry"
            source="Sentry · latest event"
            title={c.error}
            aside={<span className="ws-count">1 event</span>}
          >
            <div className="trace">
              <div className="trace-title">
                <span>
                  <FileCode2 size={17} />
                  {c.frame}
                </span>
                {link ? (
                  <a
                    href={link + "#L" + c.line}
                    target="_blank"
                    rel="noreferrer"
                  >
                    L{c.line} <ArrowUpRight size={15} />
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
                  <span className="raised">
                    <em>23</em>
                    {"    "}raise UnknownCouponError(msg)
                  </span>
                </pre>
              )}
              <div className="exception">
                <CircleAlert size={18} />
                {c.message}
              </div>
            </div>
            <p className="ws-note">
              Sentry recorded exactly one controlled event for this issue. No
              customer traffic.
              {c.dateOnly ? " Only the event date is public." : ""}
            </p>
          </Card>
          {c.source === "entire" ? (
            <Card
              id="ev-entire"
              source="Entire · checkpoint"
              title={"Checkpoint " + c.checkpoint}
              aside={
                c.matched && (
                  <span className="ws-match">
                    <Check size={15} /> Release matches
                  </span>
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
                <div className="ws-files">
                  {c.files.map((f) => (
                    <a
                      key={f}
                      href={sourceUrl(c, f)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <FileCode2 size={15} />
                      <span>{f}</span>
                      {f === c.frame && <b>Error site</b>}
                    </a>
                  ))}
                </div>
              )}
            </Card>
          ) : (
            <Card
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
              <p className="ws-note">
                No Entire checkpoint exists for this case, so no agent change is
                attributed.
              </p>
            </Card>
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
          <Card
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
            <table className="ws-inputs">
              <tbody>
                {inputs.map((row) => (
                  <tr
                    key={row.label}
                    className={row.incident ? "incident" : ""}
                  >
                    <th scope="row">
                      {c.id === "coupon" ? (
                        <code>{row.label}</code>
                      ) : (
                        Object.entries(row.args).map(([k, v]) => (
                          <div key={k}>
                            <code>{k}</code> {JSON.stringify(v)}
                          </div>
                        ))
                      )}
                    </th>
                    <td>{row.outcome}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="ws-note">
              {c.id === "coupon"
                ? "Only the invalid code reached Sentry. The other two are local comparison runs at the same revision."
                : c.id === "clock"
                  ? "The first input is past the largest valid Date. The candidate must render — for it and leave both controls unchanged."
                  : "Identical start and end dates. Negative amounts would represent credits. No real payment took place."}
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
