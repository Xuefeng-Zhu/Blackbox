import type { FunctionReturnType } from "convex/server";
import { Verification } from "./Verification";
import styles from "@/app/demo/daytona.module.css";
import { replayCommand, voiceReplay } from "@/lib/voiceReplay";
import { useEffect, useRef, useState } from "react";
import { ConvexError } from "convex/values";
import { useAction } from "convex/react";
import { api } from "@/convex/_generated/api";
import {
  AudioLines,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  GitBranch,
  Mic,
  Paperclip,
  Rocket,
  Server,
  Square,
  FlaskConical,
  RotateCcw,
} from "lucide-react";
import {
  after,
  answer,
  before,
  clock,
  demo,
  deployed,
  patch,
  total,
  type Incident,
  type reproduce,
  type timeline,
} from "@/lib/incident";

export function Chart({
  data: d,
  step,
}: {
  data: Incident;
  step: number | null;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const sample = d === demo;
  const counts = d.counts;
  const max = Math.max(4, Math.ceil(Math.max(...counts) / 4 / 5) * 20);
  const showDeploy = sample && (step === null || step >= 2);
  const stop =
    step === null
      ? counts.length
      : sample && step < 3
        ? before.length
        : counts.length;
  const current = counts.slice(0, stop);
  return (
    <section className="chart">
      <div className="row">
        <h2>Error volume</h2>
        <span>
          Total <b>{total(current)}</b> events
        </span>
      </div>
      {counts.length ? (
        <div className="plot">
          <div className="units">Events</div>
          {[0, 1, 2, 3, 4].map((n) => (
            <div key={n} className="tick" style={{ bottom: n * 25 + "%" }}>
              <span>{(max * n) / 4}</span>
            </div>
          ))}
          <div className="bars" onMouseLeave={() => setHover(null)}>
            {counts.map((value, i) => (
              <div className="bar" key={i} onMouseEnter={() => setHover(i)}>
                <i
                  style={{
                    height: i < stop ? (value / max) * 100 + "%" : 0,
                    opacity: i >= stop || value === 0 ? 0 : 1,
                  }}
                />
                {i % Math.ceil(counts.length / 10) === 0 && (
                  <span className="xlabel">
                    {clock(d.times[i]).slice(0, 5)}
                  </span>
                )}
              </div>
            ))}
          </div>
          {showDeploy && (
            <div className="deploy">
              <span>Deploy</span>
            </div>
          )}
          {hover !== null && hover < stop && (
            <div
              className="tooltip"
              style={{
                left:
                  Math.min(86, Math.max(14, (hover / counts.length) * 100)) +
                  "%",
              }}
            >
              {clock(d.times[hover])} · {counts[hover]} events
            </div>
          )}
          <div className="axis">Time (UTC)</div>
        </div>
      ) : (
        <p>No hourly counts returned for this issue.</p>
      )}
    </section>
  );
}
const icons = {
  agent: Server,
  commit: GitBranch,
  deploy: Rocket,
  error: () => (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m3 16-2 4h5a5 5 0 0 0-2-4l2-3.5a9 9 0 0 1 4 7.5h4a13 13 0 0 0-6-11l3-5a1 1 0 0 1 2 0l9 16h-4A17 17 0 0 0 9 6.5" />
    </svg>
  ),
};
export function Timeline({
  events,
  step,
}: {
  events: ReturnType<typeof timeline>;
  step: number | null;
}) {
  const [expanded, expand] = useState<number | null>(null);
  return (
    <section className="timeline">
      <div className="row">
        <h2>Incident timeline</h2>
        {step !== null && (
          <span aria-live="polite">
            Replay · {step + 1} / {events.length}
          </span>
        )}
      </div>
      {events.map((e, i) => {
        const Icon = icons[e.kind],
          open = (step ?? expanded) === i;
        return (
          <div
            className={
              "entry " +
              (i === (step ?? expanded ?? 0) ? "active " : "") +
              (step !== null && step < i ? "future" : "")
            }
            key={e.kind}
          >
            <button
              aria-expanded={open}
              disabled={step !== null}
              onClick={() => expand(open ? null : i)}
            >
              <span className={"tile " + e.kind}>
                <Icon size={21} />
              </span>
              <time>{e.time} UTC</time>
              <span className="description">
                <b>{e.title}</b>
                <span>{e.summary}</span>
              </span>
              <ChevronDown size={17} className={open ? "flip" : ""} />
            </button>
            {open && <div className="context">{e.detail}</div>}
          </div>
        );
      })}
    </section>
  );
}
function Microphone({
  enabled,
  setup,
  done,
}: {
  enabled: boolean;
  setup: () => void;
  done: (s: string) => void;
}) {
  const recorder = useRef<MediaRecorder | null>(null);
  const transcribe = useAction(api.voice.transcribe);
  const [mode, setMode] = useState("idle");
  useEffect(
    () => () => {
      const r = recorder.current;
      if (r) {
        r.onstop = null;
        r.stream.getTracks().forEach((t) => t.stop());
      }
    },
    [],
  );
  const upload = useRef<HTMLInputElement>(null);
  async function sendClip(clip: Blob) {
    setMode("transcribing");
    try {
      if (clip.size > 1500000 || !clip.size) {
        alert("Choose a nonempty audio clip under 1.5 MB.");
        return;
      }
      done(await transcribe({ audio: await clip.arrayBuffer() }));
    } catch {
      alert(
        "Could not transcribe this clip. Check AssemblyAI settings or type a question.",
      );
    } finally {
      setMode("idle");
    }
  }
  async function record() {
    if (!enabled) {
      setup();
      return;
    }
    if (recorder.current?.state === "recording") {
      recorder.current.stop();
      return;
    }
    setMode("connecting");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = (recorder.current = new MediaRecorder(stream));
      const chunks: Blob[] = [];
      r.ondataavailable = (ev) => chunks.push(ev.data);
      r.onstop = async () => {
        clearTimeout(timer);
        r.stream.getTracks().forEach((t) => t.stop());
        await sendClip(new Blob(chunks));
      };
      r.start();
      setMode("recording");
      const timer = setTimeout(() => {
        if (r.state === "recording") r.stop();
      }, 20000);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      setMode("idle");
      alert("Microphone unavailable. Check browser permissions.");
    }
  }
  const label = !enabled
    ? "Set up AssemblyAI voice input"
    : mode === "recording"
      ? "Stop and transcribe"
      : mode === "idle"
        ? "Record with AssemblyAI (20 seconds)"
        : "Transcribing";
  return (
    <>
      {enabled && (
        <>
          <input
            type="file"
            ref={upload}
            hidden
            accept="audio/*"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (
                file &&
                confirm("Send this audio clip to AssemblyAI for transcription?")
              )
                void sendClip(file);
            }}
          />
          <button
            type="button"
            className="icon"
            aria-label="Transcribe an audio file with AssemblyAI"
            title="Transcribe an audio file with AssemblyAI"
            disabled={mode !== "idle"}
            onClick={() => upload.current?.click()}
          >
            <Paperclip size={16} />
          </button>
        </>
      )}
      <button
        type="button"
        className={"icon " + mode}
        disabled={mode === "transcribing" || mode === "connecting"}
        onClick={record}
        aria-label={label}
        title={label}
      >
        {mode === "recording" ? (
          <Square size={16} fill="currentColor" />
        ) : mode === "idle" ? (
          <Mic size={19} />
        ) : (
          "…"
        )}
      </button>
    </>
  );
}
type Props = {
  team: FunctionReturnType<typeof api.incidents.team>;
  room: string;
  useModel: boolean;
  data: Incident;
  trial: ReturnType<typeof reproduce> | null;
  voice: boolean;
  setup: () => void;
  pending: boolean;
  verify: () => void;
};
export function Investigation({
  team,
  data: d,
  room,
  useModel,
  trial,
  voice,
  setup,
  pending,
  verify,
}: Props) {
  const sample = d === demo;
  const [query, setQuery] = useState("");
  const [asked, setAsked] = useState("");
  const [reply, setReply] = useState<{ model: string; text: string } | null>(
    null,
  );
  const [thinking, setThinking] = useState(false);
  const [problem, setProblem] = useState("");
  const investigate = useAction(api.investigate.ask);
  const runReplay = useAction(api.daytona.replay);
  const [running, setRunning] = useState(false);
  const [failed, setFailed] = useState("");
  const [lastRun, setLastRun] = useState<number>();
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  async function generate(voiceText?: string) {
    if (!team?.admin || !team.target || !d.evidence || running) return;
    setFailed("");
    setRunning(true);
    const source = {
      issue: d.id,
      time: d.time,
      checkpoint: d.evidence.checkpoint,
    };
    const language = voiceText ? replayCommand(voiceText) : null;
    const execute = async () => {
      try {
        const response = await runReplay({ team: source });
        setLastRun(response.cached ? undefined : response.result.finishedAt);
        return response;
      } catch (error) {
        setFailed(
          error instanceof ConvexError
            ? String(error.data)
            : "Could not complete verification.",
        );
      }
    };
    try {
      if (!language) await execute();
      else {
        const spoken = await voiceReplay(language, execute);
        if (!active.current) return;
        setAsked(voiceText!);
        setProblem("");
        setReply({ model: "Daytona", text: spoken.text });
        if (window.speechSynthesis) {
          const speech = new SpeechSynthesisUtterance(spoken.text);
          speech.lang = language === "zh" ? "zh-CN" : "en-US";
          window.speechSynthesis.speak(speech);
        }
      }
    } finally {
      setRunning(false);
    }
  }
  async function ask(question: string) {
    if (thinking) return;
    setAsked(question);
    setProblem("");
    setReply(null);
    if (!useModel || !question) return;
    setThinking(true);
    try {
      const source = sample
        ? { room }
        : {
            issue: d.id,
            eventUtc: d.time,
            checkpoint: d.evidence?.checkpoint ?? "",
          };
      setReply(await investigate({ question, source }));
    } catch (error) {
      setProblem(
        error instanceof ConvexError
          ? String(error.data)
          : "Could not reach the model. Try again.",
      );
    } finally {
      setThinking(false);
    }
  }
  const e = d.evidence;
  const prompts = sample
    ? ["Why did checkout fail?", "How many errors?", "What changed?"]
    : ["What changed?", "How many errors?", "When was the event?"];
  return (
    <section className="investigate">
      <h2>
        <AudioLines size={28} color="#ff630e" />
        Investigation
      </h2>
      <p>
        {sample
          ? "Checkout errors spiked after the 14:32 UTC deploy. A shorter timeout and disabled retries may explain why slow payments started failing."
          : e
            ? "The Sentry release matches an Entire checkpoint. Review the changed files before attributing the error to the agent."
            : "This Sentry event has no linked agent change. Import Entire session metadata with a matching commit to compare evidence."}
      </p>
      <h3>Evidence</h3>
      <ol>
        {sample ? (
          <>
            <li>
              <div>
                Release <code>{d.release}</code> went live 11 seconds before the
                first post-deploy timeout.
              </div>
            </li>
            <li>
              <div>
                The payment client timeout dropped from <code>1,000 ms</code> to{" "}
                <code>300 ms</code> and retries were disabled.
              </div>
            </li>
            <li>
              <div>
                Sentry recorded {total(after)} timeouts in the next 18 minutes,
                up from {total(before)} in the previous 12.
              </div>
            </li>
          </>
        ) : (
          <>
            <li>
              <div>
                Release <code>{d.release}</code> · {d.environment}
              </div>
            </li>
            <li>
              <div>{d.error}</div>
            </li>
            {e && (
              <li>
                <div>
                  {e.agent} · {e.intent || "Intent unavailable"}
                </div>
              </li>
            )}
          </>
        )}
      </ol>
      {sample ? (
        <>
          <h3>
            Relevant change <code>{d.release}</code>
          </h3>
          <div className="diff">
            <div>src/payments/client.ts</div>
            <div>@@ -18,2 +18,2 @@</div>
            <div>− timeoutMs: {patch.timeoutMs},</div>
            <div>− maxRetries: {patch.maxRetries},</div>
            <div>+ timeoutMs: {deployed.timeoutMs},</div>
            <div>+ maxRetries: {deployed.maxRetries},</div>
          </div>
          <div className="verify">
            <button disabled={pending} onClick={verify} className="btn">
              {trial ? <RotateCcw /> : <FlaskConical />}
              {trial ? "Reset test" : "Verify fix"}
            </button>
            <span>Simulated checkout replay</span>
          </div>
          {trial && (
            <div className="results" role="status">
              <b>
                {trial.requests.toLocaleString("en-US")} requests ·{" "}
                {trial.broken} → {trial.fixed} failures
              </b>
              <p>
                Restoring the timeout alone left {trial.timeoutOnly} failures.
                With one retry, {trial.fixed} still timed out. No production
                changes.
              </p>
            </div>
          )}
        </>
      ) : (
        e && (
          <>
            <h3>
              Files in checkpoint <code>{e.checkpoint}</code>
            </h3>
            <p>{e.files.join(", ") || "No files recorded"}</p>
          </>
        )
      )}
      {team && (
        <section className={styles.card} aria-label="Team verification">
          <div className={styles.header}>
            <h3>Daytona verification</h3>
            {team.admin && team.target && (
              <button
                onClick={() => void generate()}
                disabled={running || thinking}
              >
                <FlaskConical size={16} />
                {running ? "Verifying…" : "Generate and test"}
              </button>
            )}
          </div>
          {team.problem && <p>{team.problem}</p>}
          {team.target && (
            <>
              <p>
                <code>{team.target.repo}</code> · {team.target.path} L
                {team.target.line}
              </p>
              <small>
                GPT-6 Luna uses the public source, checkpoint file list and
                exception location to propose test inputs and a validation rule.
                Daytona runs both versions offline. No deployment.
              </small>
              {team.admin ? (
                <small>
                  Or say “Reproduce the incident and verify the fix” with the
                  microphone below.
                </small>
              ) : (
                <small>An administrator can start verification.</small>
              )}
            </>
          )}
          {failed && <p role="alert">{failed}</p>}
          {team.verification && !running && (
            <Verification
              result={team.verification}
              status={
                lastRun === team.verification.finishedAt
                  ? "New run"
                  : "Previous run"
              }
            />
          )}
        </section>
      )}
      <div className="questions">
        {asked ? (
          <div className="response" role="status">
            <div className="row">
              <strong>{asked}</strong>
              <button
                disabled={thinking}
                onClick={() => void ask("")}
                aria-label="Show suggested questions"
              >
                ×
              </button>
            </div>
            {thinking ? (
              "Checking evidence…"
            ) : problem ? (
              <span role="alert">{problem}</span>
            ) : reply ? (
              <>
                <div style={{ whiteSpace: "pre-wrap" }}>{reply.text}</div>
                <small>
                  {reply.model === "Daytona"
                    ? "Daytona · Voice command"
                    : "OpenAI · " + reply.model}
                </small>
              </>
            ) : (
              answer(asked, d, !!trial)
            )}
          </div>
        ) : (
          <>
            <h3>Suggested follow-up questions</h3>
            <div className="chips">
              {prompts.map((q) => (
                <button key={q} onClick={() => void ask(q)}>
                  {q}
                  <ChevronRight size={14} />
                </button>
              ))}
            </div>
          </>
        )}
        <small className="mode">
          {useModel
            ? "OpenAI · Sends your question and selected evidence"
            : "Local lookup · Rule-based answers"}
        </small>
        <form
          className="ask"
          onSubmit={(e) => {
            e.preventDefault();
            if (query.trim()) {
              void ask(query.trim());
              setQuery("");
            }
          }}
        >
          <input
            placeholder="Ask about this incident…"
            aria-label="Ask about this incident"
            value={query}
            maxLength={500}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Microphone
            enabled={voice && !running}
            setup={setup}
            done={(text) => {
              if (team?.admin && team.target && replayCommand(text))
                void generate(text);
              else setQuery(text);
            }}
          />
          <button
            className="submit"
            disabled={thinking || !query.trim()}
            aria-label="Send question"
          >
            <ArrowRight size={20} />
          </button>
        </form>
      </div>
    </section>
  );
}
