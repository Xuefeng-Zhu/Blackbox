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

type Chat = ReturnType<typeof useDemoChat>;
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
  | "answered";

export function OnCall({
  chat,
  call,
  close,
}: {
  chat: Chat;
  call: boolean;
  close: () => void;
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
  function quiet() {
    player.current?.pause();
    player.current = null;
    if (speech.current) {
      speech.current = null;
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  }
  function speak(text: string) {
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
        if (player.current === audio) quiet();
      };
      const fallback = () => {
        if (player.current !== audio) return;
        player.current = null;
        synthesize(text);
      };
      audio.onerror = fallback;
      void audio.play().catch(fallback);
      return;
    }
    synthesize(text);
  }
  function synthesize(text: string) {
    if (!window.speechSynthesis) {
      setSpeaking(false);
      setSilent(true);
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
      if (speech.current === utterance) quiet();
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
    setPhase("idle");
  }
  function start(sample: Sample) {
    quiet();
    document.querySelectorAll("audio").forEach((a) => a.pause());
    setSeconds(0);
    setError("");
    setPhase("starting");
    const current = capture(sample, {
      started: () => setPhase(sample ? "sample" : "recording"),
      failed: (message) => {
        setError(message);
        setPhase("idle");
      },
      transcribe: async (pcm) => {
        setPhase("working");
        try {
          const text = await chat.transcribe(pcm);
          if (session.current !== current) return;
          setTranscript(text);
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
          setPhase("idle");
        }
      },
    });
    session.current = current;
  }
  async function send(text: string) {
    quiet();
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
  const ready = phase === "idle" || phase === "answered";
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
          aria-label={call ? "End call" : "Close voice input"}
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
            {call && ready && (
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
            {ready && (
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
                </div>
                {call && !samples ? (
                  <div className={styles.command}>
                    <strong>“{replayPhrase}.”</strong>
                    <small>Say this to run the Daytona check for {issue}.</small>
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
                <b>AssemblyAI · Review transcript</b>
                <textarea
                  aria-label="Review transcript"
                  dir="auto"
                  rows={3}
                  value={transcript}
                  onChange={(e) => setTranscript(e.target.value)}
                />
                <small>
                  {transcript.length}/500 ·{" "}
                  {call && replayCommand(transcript)
                    ? "Only the current incident will be tested."
                    : "OpenAI receives this question and the previous one."}
                </small>
                <div className={styles.row}>
                  <button
                    className={styles.main}
                    onClick={() => send(transcript)}
                    disabled={!transcript.trim() || transcript.length > 500}
                  >
                    {call && replayCommand(transcript)
                      ? "Run in Daytona"
                      : "Ask Luna"}
                  </button>
                  <button onClick={cancelCapture}>Try again</button>
                </div>
                {chat.failure && <p role="alert">{chat.failure}</p>}
              </>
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
