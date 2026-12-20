"use client";
import { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  FlaskConical,
  Mic,
  Phone,
  PhoneOff,
  Square,
  Volume2,
  X,
} from "lucide-react";
import { ConvexError } from "convex/values";
import { replayCommand, replayPhrase } from "@/lib/voiceReplay";
import { examples } from "@/lib/replayTarget";
import { event, checkpoint } from "@/lib/publicRun";
import { capture, type Capture, type Sample } from "./capture";
import styles from "./oncall.module.css";
import spoken from "./spoken.json";
import type { useDemoChat } from "./Luna";
import {
  freeze,
  parseConfirm,
  parseTriage,
  planChange,
  rejectionText,
  confirmLike,
  type Frozen,
  type Plan,
  type VoiceTriage,
} from "@/lib/voiceTriage";
import VoiceHints from "@/components/VoiceHints";
import { LiveAgent } from "./LiveAgent";

type Chat = ReturnType<typeof useDemoChat>;
type Source = "mic" | "sample" | "typed";
type Preview = Plan & {
  lang: string;
  key: string;
  issue: string;
  actor: string;
  heard: string;
  source: Source;
};
const couponBriefing =
  "Sentry caught one unknown coupon error in the billing test. The release matches an Entire checkpoint with " +
  checkpoint.files.length +
  " changed files. To test the checkout handler in Daytona, say, " +
  replayPhrase +
  ". Or ask a question.";
type Phase =
  | "ringing"
  | "idle"
  | "starting"
  | "recording"
  | "sample"
  | "working"
  | "review"
  | "verifying"
  | "thinking"
  | "answered"
  | "preview"
  | "applying"
  | "applied";

export function OnCall({
  chat,
  call,
  close,
  triage,
  command,
}: {
  chat: Chat;
  call: boolean;
  close: () => void;
  // A typed triage command from the chat box, previewed here instead of
  // being sent to Luna.
  command?: string;
  // Voice triage for the selected incident (Team or Demo). null while it
  // loads (triage-like text is held back); absent on the legacy pages.
  triage?: VoiceTriage | null;
}) {
  const scope = chat.scope;
  const issue =
    scope?.issue ?? (chat.period ? examples.period.issue : event.issue);
  const samples = scope ? scope.samples : true;
  const briefing = scope
    ? scope.briefing
    : chat.period
      ? "Sentry caught an invalid subscription period on line 33. To test a validation rule in Daytona, say, " +
        replayPhrase +
        "."
      : couponBriefing;
  const modal = useRef<HTMLDialogElement>(null);
  const session = useRef<Capture | null>(null);
  const [phase, setPhase] = useState<Phase>(call ? "ringing" : "idle");
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const [silent, setSilent] = useState(false);
  const latest = chat.turns.at(-1);
  const ringing = phase === "ringing";
  const answer = phase === "answered" ? latest?.text : undefined;
  const player = useRef<HTMLAudioElement | null>(null);
  const speech = useRef<SpeechSynthesisUtterance | null>(null);
  // Triage state. The snapshot is frozen when recording (or typing) starts;
  // any later change to incident, room, actor or version invalidates it.
  const live = useRef(triage);
  const handsFreeRef = useRef(false);
  const frozen = useRef<Frozen | null>(null);
  // Where the current text came from, for labels and the preview.
  const source = useRef<Source>("mic");
  const [sourceLabel, setSourceLabel] = useState<Source>("mic");
  const [preview, setPreviewState] = useState<Preview | null>(null);
  const previewRef = useRef<Preview | null>(null);
  // Bumped whenever a preview ends, is replaced or a capture starts, so a
  // pending hands-free capture can tell it is no longer wanted.
  const auto = useRef(0);
  function setPreview(p: Preview | null) {
    previewRef.current = p;
    auto.current++;
    setPreviewState(p);
  }
  const [note, setNote] = useState("");
  const [applyError, setApplyError] = useState("");
  const [result, setResult] = useState("");
  const [handsFree, setHandsFree] = useState(false);
  // Workspace calls lead with the live agent; the recorded flow stays as a
  // secondary option. Legacy guided pages (no triage prop) are unchanged.
  const liveFirst = call && triage !== undefined;
  const [recorded, setRecorded] = useState(false);
  const [liveActive, setLiveActive] = useState(false);
  useEffect(() => {
    live.current = triage;
    handsFreeRef.current = handsFree;
  });
  useEffect(
    () => () => {
      // Hang up or unmount: never start a late capture or write.
      auto.current++;
      previewRef.current = null;
    },
    [],
  );
  const isStale = (p: Preview) => live.current?.key !== p.key;
  function quiet() {
    player.current?.pause();
    player.current = null;
    if (speech.current) {
      speech.current = null;
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  }
  function speak(text: string, done?: () => void) {
    quiet();
    const narration = text.replace(/\s*\[Daytona\]$/, "").trim();
    // Match every word and amount. A changed result always gets synthesized
    // from its own text, never a recording of an earlier successful check.
    if (Object.hasOwn(spoken, narration)) {
      const audio = new Audio(
        "/demo/" + spoken[narration as keyof typeof spoken],
      );
      player.current = audio;
      setSilent(false);
      setSpeaking(true);
      audio.onended = () => {
        if (player.current !== audio) return;
        quiet();
        done?.();
      };
      const fallback = () => {
        if (player.current !== audio) return;
        player.current = null;
        synthesize(text, done);
      };
      audio.onerror = fallback;
      void audio.play().catch(fallback);
      return;
    }
    synthesize(text, done);
  }
  function synthesize(text: string, done?: () => void) {
    if (!window.speechSynthesis) {
      setSpeaking(false);
      setSilent(true);
      done?.();
      return;
    }
    const utterance = new SpeechSynthesisUtterance(
      text
        .replace(/\[(Sentry|AssemblyAI|Entire|Inputs|Daytona)\]|[`*]/g, "")
        .replace(/\b[0-9a-f]{40}\b/gi, (sha) => sha.slice(0, 7)),
    );
    utterance.lang = /[\u3400-\u9fff]/.test(text) ? "zh-CN" : "en-US";
    speech.current = utterance;
    setSpeaking(true);
    setSilent(false);
    utterance.onend = () => {
      if (speech.current !== utterance) return;
      quiet();
      done?.();
    };
    utterance.onerror = () => {
      if (speech.current === utterance) {
        quiet();
        setSilent(true);
      }
    };
    window.speechSynthesis.speak(utterance);
  }
  useEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    const leave = () => {
      session.current?.cancel();
      session.current = null;
      player.current?.pause();
      player.current = null;
      if (speech.current) {
        speech.current = null;
        window.speechSynthesis.cancel();
      }
    };
    window.addEventListener("pagehide", leave);
    return () => {
      leave();
      window.removeEventListener("pagehide", leave);
      dialog.close();
    };
  }, []);
  useEffect(() => {
    if (phase !== "recording") return;
    const timer = window.setInterval(
      () => setSeconds((s) => Math.min(20, s + 1)),
      1000,
    );
    return () => clearInterval(timer);
  }, [phase]);
  function cancelCapture() {
    session.current?.cancel();
    session.current = null;
    setPhase(previewRef.current ? "preview" : "idle");
  }
  function start(sample: Sample, purpose: "command" | "confirm" = "command") {
    quiet();
    auto.current++;
    // A confirmation capture answers exactly this preview, nothing later.
    const target = purpose === "confirm" ? previewRef.current : null;
    if (purpose === "confirm" && (!target || isStale(target))) return;
    if (purpose === "command") {
      setPreview(null);
      setNote("");
      setApplyError("");
      source.current = sample ? "sample" : "mic";
      setSourceLabel(source.current);
      frozen.current = live.current ? freeze(live.current) : null;
    }
    document.querySelectorAll("audio").forEach((a) => a.pause());
    setSeconds(0);
    setError("");
    setPhase("starting");
    const current = capture(sample, {
      started: () => setPhase(sample ? "sample" : "recording"),
      failed: (message) => {
        setError(message);
        setPhase(purpose === "confirm" ? "preview" : "idle");
      },
      transcribe: async (pcm) => {
        setPhase("working");
        try {
          const text = await chat.transcribe(pcm);
          if (session.current !== current) return;
          if (purpose === "confirm") return answerPreview(text, target!);
          setTranscript(text);
          if (checkTriage(text)) return;
          if (call && replayCommand(text)) {
            await send(text);
          } else {
            setPhase("review");
          }
        } catch (e) {
          if (session.current !== current) return;
          setError(
            e instanceof ConvexError && typeof e.data === "string"
              ? e.data
              : "Transcription unavailable. Please try again or type a question.",
          );
          setPhase(purpose === "confirm" ? "preview" : "idle");
        }
      },
    });
    session.current = current;
  }
  // Recognized triage commands, confirm-only phrases and malformed triage
  // attempts never reach Luna or Daytona. Returns true when handled here.
  function checkTriage(text: string) {
    const t = live.current;
    if (t === undefined) return false;
    if (confirmLike(text)) {
      setNote("Nothing to confirm yet. Say a change first. Nothing changed.");
      setPhase("review");
      return true;
    }
    if (!t) {
      if (!parseTriage(text, [])) return false;
      setNote(
        "Voice triage is unavailable until this incident finishes loading. Nothing changed.",
      );
      setPhase("review");
      return true;
    }
    const f = (frozen.current ??= freeze(t));
    const parsed = parseTriage(text, f.roster);
    if (!parsed) return false;
    const reject = (message: string, spokenText = message) => {
      setPreview(null);
      setNote(message);
      setPhase("review");
      speak(spokenText);
      return true;
    };
    if (!parsed.ok) {
      const r = rejectionText(parsed);
      return reject(r.text, r.speech);
    }
    if (f.key !== t.key)
      return reject(
        "The incident changed after you started. Nothing changed. Record again.",
      );
    const planned = planChange(parsed.command, f, parsed.lang);
    if (!planned.ok) return reject(planned.message);
    setNote("");
    setApplyError("");
    const p: Preview = {
      ...planned.plan,
      lang: parsed.lang,
      key: f.key,
      issue: f.issue,
      actor: f.actor?.name ?? "Unregistered",
      heard: text,
      source: source.current,
    };
    setPreview(p);
    setPhase("preview");
    const token = auto.current;
    speak(p.ask, () => {
      if (handsFreeRef.current) void listenForAnswer(token, p);
    });
    return true;
  }
  // Hands-free confirmation: only after opt-in, with permission already
  // granted, and only while this exact preview is still open and current.
  async function listenForAnswer(token: number, p: Preview) {
    const wanted = () =>
      auto.current === token &&
      previewRef.current === p &&
      !!modal.current?.open &&
      !isStale(p);
    if (!wanted()) return;
    const state = await navigator.permissions
      ?.query({ name: "microphone" as PermissionName })
      .catch(() => null);
    if (!wanted()) return;
    if (state?.state === "granted") start(false, "confirm");
    else
      setNote(
        "Allow the microphone once with Record confirmation to answer hands-free.",
      );
  }
  function answerPreview(text: string, p: Preview) {
    if (previewRef.current !== p) return;
    setPhase("preview");
    const answer = parseConfirm(text);
    if (answer === "confirm") return void confirmChange(p);
    if (answer === "cancel") return cancelPreview(p);
    setNote(
      "Heard “" +
        text.slice(0, 80) +
        "”. Nothing changed. Say Confirm or Cancel, or use the buttons.",
    );
  }
  function cancelPreview(p = previewRef.current) {
    session.current?.cancel();
    session.current = null;
    frozen.current = null;
    setPreview(null);
    setApplyError("");
    setNote("Cancelled. Nothing changed.");
    setPhase("idle");
    speak(
      p?.lang === "zh" ? "已取消，未做更改。" : "Cancelled. Nothing changed.",
    );
  }
  function editTranscript() {
    const p = previewRef.current;
    session.current?.cancel();
    session.current = null;
    // Keeps the frozen snapshot: an edit cannot target a newer version.
    setTranscript(p?.heard ?? transcript);
    setPreview(null);
    setNote("");
    setPhase("review");
  }
  function restart() {
    session.current?.cancel();
    session.current = null;
    frozen.current = null;
    setPreview(null);
    setNote("");
    setApplyError("");
    setTranscript("");
    setPhase("idle");
  }
  // Writes with the frozen identity and version only, then speaks the
  // result after the server accepted it.
  async function confirmChange(p = previewRef.current) {
    const f = frozen.current;
    if (!f || !p || previewRef.current !== p) return;
    if (isStale(p) || f.key !== p.key) {
      setNote("The incident changed. Nothing changed. Start over.");
      return;
    }
    quiet();
    auto.current++;
    setApplyError("");
    setPhase("applying");
    try {
      await f.apply(p.change);
      if (!modal.current?.open || previewRef.current !== p) return;
      frozen.current = null;
      setPreview(null);
      setResult(p.done);
      setPhase("applied");
      speak(p.done);
    } catch (e) {
      if (!modal.current?.open || previewRef.current !== p) return;
      setApplyError(
        e instanceof ConvexError && typeof e.data === "string"
          ? e.data
          : "The change was not saved. Try again.",
      );
      setPhase("preview");
    }
  }
  useEffect(() => {
    if (!command || live.current === undefined) return;
    const frame = requestAnimationFrame(() => {
      source.current = "typed";
      setSourceLabel("typed");
      frozen.current = live.current ? freeze(live.current) : null;
      setTranscript(command);
      if (!checkTriage(command)) setPhase("review");
    });
    return () => cancelAnimationFrame(frame);
    // Runs once for the command the dialog was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function typeCommand() {
    quiet();
    auto.current++;
    source.current = "typed";
    setSourceLabel("typed");
    frozen.current = live.current ? freeze(live.current) : null;
    setPreview(null);
    setNote("");
    setTranscript("");
    setPhase("review");
  }
  async function send(text: string) {
    quiet();
    if (checkTriage(text)) return;
    const command = call ? replayCommand(text) : null;
    setPhase(command ? "verifying" : "thinking");
    const reply = await chat.ask(text, command ?? undefined);
    if (!modal.current?.open) return;
    if (!reply) {
      setPhase("review");
      return;
    }
    if (!call) {
      close();
      return;
    }
    setPhase("answered");
    speak(reply.text);
  }
  const ready = phase === "idle" || phase === "answered" || phase === "applied";
  // Before the live agent starts (or the user switches back to it): no
  // recorded capture, hands-free listen or other audio keeps running.
  function stopRecorded() {
    quiet();
    auto.current++;
    session.current?.cancel();
    session.current = null;
    document.querySelectorAll("audio").forEach((a) => a.pause());
  }
  const stale = !!preview && triage?.key !== preview.key;
  return (
    <dialog
      className={styles.panel}
      aria-labelledby="call-title"
      ref={modal}
      onCancel={close}
    >
      <header>
        <b>
          <AudioLines size={18} />
          {call ? "BLACKBOX · BROWSER CALL" : "ASSEMBLYAI · VOICE"}
        </b>
        <button
          aria-label={call ? "End call and close" : "Close voice input"}
          title={call ? "End call and close" : "Close voice input"}
          onClick={close}
        >
          {call ? <PhoneOff size={19} /> : <X size={19} />}
        </button>
      </header>
      {ringing ? (
        <div className={styles.incoming}>
          <div className={styles.pulse}>
            <Phone size={30} />
          </div>
          <h2 id="call-title">Blackbox on-call</h2>
          <p>
            Incoming browser {scope ? "call" : "demo"} · {issue}
          </p>
          <p>
            Answer to hear the incident briefing. Your microphone stays off
            until you start recording.
          </p>
          <div className={styles.row}>
            <button onClick={close}>
              <PhoneOff />
              Decline
            </button>
            <button
              className={styles.pickup}
              onClick={() => {
                setPhase("idle");
                speak(briefing);
              }}
            >
              <Phone />
              Answer
            </button>
          </div>
        </div>
      ) : (
        <>
          <h2 id="call-title">
            {call ? "On-call investigation" : "Ask by voice"}
          </h2>
          <div className={styles.body} aria-live="polite">
            {liveFirst && !recorded && (
              <>
                {triage ? (
                  <LiveAgent
                    chat={chat}
                    triage={triage}
                    mode={triage.mode}
                    samples={triage.samples}
                    stopOther={stopRecorded}
                    onActive={setLiveActive}
                  />
                ) : (
                  <p>The live agent starts once this incident has loaded.</p>
                )}
                {!liveActive && (
                  <button
                    className={styles.link}
                    onClick={() => setRecorded(true)}
                  >
                    Prefer recording one question at a time?
                  </button>
                )}
              </>
            )}
            {liveFirst && recorded && ready && !preview && (
              <button
                className={styles.link}
                onClick={() => {
                  stopRecorded();
                  setRecorded(false);
                }}
              >
                Back to the live agent
              </button>
            )}
            {(!liveFirst || recorded) && call && ready && (
              <div className={styles.brief}>
                <b>
                  {answer
                    ? latest?.model === "Daytona"
                      ? "Daytona · Voice command"
                      : "GPT-6 Luna · Live answer"
                    : "Incident briefing · " + issue}
                </b>
                {answer && (
                  <p>
                    <strong>{latest?.question}</strong>
                  </p>
                )}
                <p>
                  {(answer || briefing)
                    .replace(/\s*\[Daytona\]$/, "")
                    .replace(/[`*]/g, "")}
                </p>
                <button
                  onClick={() =>
                    speaking ? quiet() : speak(answer || briefing)
                  }
                >
                  <Volume2 size={16} />
                  {speaking ? "Stop playback" : "Read aloud"}
                </button>
                {silent && (
                  <small>
                    Audio playback unavailable. Read the text above.
                  </small>
                )}
              </div>
            )}
            {(!liveFirst || recorded) && phase === "applied" && (
              <div className={styles.brief} role="status">
                <b>Triage · Saved</b>
                <p>{result}</p>
              </div>
            )}
            {(!liveFirst || recorded) && ready && (
              <>
                <p>
                  AssemblyAI transcribes up to 20 seconds.{" "}
                  {call
                    ? "Replay commands run automatically. Review other questions before asking Luna."
                    : "Review your question before sending it to GPT-6 Luna."}
                </p>
                <div className={styles.row}>
                  <button className={styles.main} onClick={() => start(false)}>
                    <Mic size={18} />
                    {answer ? "Ask a follow-up" : "Start recording"}
                  </button>
                  {samples && !chat.period && (
                    <button onClick={() => start(true)}>
                      <AudioLines size={18} />
                      Transcribe sample
                    </button>
                  )}
                  {triage !== undefined && (
                    <button onClick={typeCommand}>Type a command</button>
                  )}
                </div>
                {triage && (
                  <div className={styles.command}>
                    <VoiceHints roster={triage.roster} issue={triage.issue} />
                    {triage.samples && (
                      <div className={styles.samples}>
                        <button onClick={() => start("claim")}>
                          Sample: “Assign this incident to me.”
                        </button>
                        <button onClick={() => start("handoff")}>
                          Sample: “Assign this incident to Casey.”
                        </button>
                        <button onClick={() => start("resolve")}>
                          Sample: “Mark this incident as resolved.”
                        </button>
                      </div>
                    )}
                    <label className={styles.optIn}>
                      <input
                        type="checkbox"
                        checked={handsFree}
                        onChange={(e) => setHandsFree(e.target.checked)}
                      />
                      Listen for “Confirm” after the preview (only if the
                      microphone is already allowed)
                    </label>
                    <small>
                      {triage.samples
                        ? "Synthetic demo audio · Acting as " +
                          (triage.actor?.name ?? "Unassigned") +
                          "."
                        : "Acting as " + (triage.actor?.name ?? "you") + "."}
                    </small>
                  </div>
                )}
                {call && !samples ? (
                  <div className={styles.command}>
                    <strong>“{replayPhrase}.”</strong>
                    <small>
                      Say this to run the Daytona check for {issue}.
                    </small>
                  </div>
                ) : call ? (
                  <div className={styles.command}>
                    <strong>“{replayPhrase}.”</strong>
                    <div className={styles.samples}>
                      <button onClick={() => start("daytona")}>
                        <FlaskConical size={16} /> Try Daytona voice sample
                      </button>
                      <button lang="zh" onClick={() => start("daytona-zh")}>
                        中文示例
                      </button>
                    </div>
                    <small>
                      Synthetic audio · No mic needed. Results are shared for 10
                      minutes.
                    </small>
                  </div>
                ) : (
                  samples &&
                  !chat.period && (
                    <small>
                      The sample uses the original 2.47 s clip. No microphone
                      needed.
                    </small>
                  )
                )}
              </>
            )}
            {phase === "starting" && <p>Preparing audio…</p>}
            {phase === "recording" && (
              <>
                <p className={styles.rec}>● Recording · {seconds} / 20 s</p>
                <button
                  className={styles.main}
                  onClick={() => {
                    session.current?.stop();
                    setPhase("working");
                  }}
                >
                  <Square size={15} fill="currentColor" />
                  Stop &amp; transcribe
                </button>
              </>
            )}
            {phase === "sample" && <p>Reading the audio sample…</p>}
            {["starting", "sample", "recording"].includes(phase) && (
              <button onClick={cancelCapture}>Cancel</button>
            )}
            {phase === "working" && <p>Transcribing with AssemblyAI…</p>}
            {phase === "review" && (
              <>
                <b>
                  {sourceLabel === "typed"
                    ? "Typed command or question"
                    : sourceLabel === "sample"
                      ? "AssemblyAI · Synthetic demo sample transcript"
                      : "AssemblyAI · Review transcript"}
                </b>
                <textarea
                  aria-label={
                    sourceLabel === "typed"
                      ? "Type a command or question"
                      : "Review transcript"
                  }
                  dir="auto"
                  rows={3}
                  value={transcript}
                  onChange={(e) => setTranscript(e.target.value)}
                />
                <small>
                  {transcript.length}/500 ·{" "}
                  {triage !== undefined &&
                  (confirmLike(transcript) ||
                    parseTriage(transcript, triage?.roster ?? []))
                    ? "Triage command · You confirm before anything changes."
                    : call && replayCommand(transcript)
                      ? "Only the current incident will be tested."
                      : "OpenAI receives this question and the previous one."}
                </small>
                {note && <p role="status">{note}</p>}
                <div className={styles.row}>
                  <button
                    className={styles.main}
                    onClick={() => send(transcript)}
                    disabled={!transcript.trim() || transcript.length > 500}
                  >
                    {triage !== undefined &&
                    (confirmLike(transcript) ||
                      parseTriage(transcript, triage?.roster ?? []))
                      ? "Preview change"
                      : call && replayCommand(transcript)
                        ? "Run in Daytona"
                        : "Ask Luna"}
                  </button>
                  <button onClick={cancelCapture}>Try again</button>
                </div>
                {chat.failure && <p role="alert">{chat.failure}</p>}
              </>
            )}
            {(phase === "preview" || phase === "applying") && preview && (
              <div
                className={styles.preview}
                role="group"
                aria-label="Proposed change"
              >
                <b>Proposed change · not saved yet</b>
                <p className={styles.change}>
                  {preview.issue}: {preview.from} →{" "}
                  <strong>{preview.to}</strong>
                </p>
                <p className={styles.heard}>
                  <span>
                    {preview.source === "typed"
                      ? "Typed"
                      : preview.source === "sample"
                        ? "Heard · synthetic demo sample"
                        : "Heard · AssemblyAI"}
                  </span>{" "}
                  “{preview.heard}”{" "}
                  <button
                    className={styles.link}
                    disabled={phase === "applying"}
                    onClick={editTranscript}
                  >
                    Edit transcript
                  </button>
                </p>
                <dl>
                  <dt>Incident</dt>
                  <dd>{preview.issue}</dd>
                  <dt>Acting as</dt>
                  <dd>{preview.actor}</dd>
                  <dt>{preview.kind === "owner" ? "Owner" : "Status"}</dt>
                  <dd>
                    {preview.from} → <strong>{preview.to}</strong>
                  </dd>
                </dl>
                {stale && (
                  <p role="alert">
                    The incident changed, so this preview can no longer be
                    saved. Nothing changed.{" "}
                    <button className={styles.link} onClick={restart}>
                      Start over
                    </button>
                  </p>
                )}
                {applyError && <p role="alert">{applyError}</p>}
                {note && <p role="status">{note}</p>}
                <div className={styles.row}>
                  <button
                    className={styles.main}
                    disabled={phase === "applying" || stale}
                    onClick={() => void confirmChange()}
                  >
                    {phase === "applying"
                      ? "Saving…"
                      : applyError
                        ? "Retry change"
                        : "Confirm change"}
                  </button>
                  <button
                    disabled={phase === "applying"}
                    onClick={() => cancelPreview()}
                  >
                    Cancel
                  </button>
                </div>
                <div className={styles.row}>
                  <button
                    disabled={phase === "applying" || stale}
                    onClick={() => start(false, "confirm")}
                  >
                    <Mic size={16} /> Record confirmation
                  </button>
                  {triage?.samples && (
                    <button
                      disabled={phase === "applying" || stale}
                      onClick={() => start("confirm", "confirm")}
                    >
                      Try voice confirmation sample (“Confirm.”)
                    </button>
                  )}
                </div>
              </div>
            )}
            {phase === "verifying" && (
              <div className={styles.brief}>
                <b>Daytona · Verifying incident</b>
                <p dir="auto">{transcript}</p>
                <small>
                  Comparing original and proposed behavior on three inputs. No
                  patch will be deployed.
                </small>
              </div>
            )}
            {phase === "thinking" && (
              <p>GPT-6 Luna is checking the evidence…</p>
            )}
            {error && <p role="alert">{error}</p>}
          </div>
          <small>
            {scope?.footer ?? "Public test data only. Omit private details."}{" "}
            {call ? "Your browser reads answers aloud." : ""}
          </small>
        </>
      )}
    </dialog>
  );
}
