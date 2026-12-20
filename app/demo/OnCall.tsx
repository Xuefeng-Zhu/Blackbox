"use client";
import { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  Mic,
  Phone,
  PhoneOff,
  Square,
  Volume2,
  X,
} from "lucide-react";
import { ConvexError } from "convex/values";
import { event, checkpoint } from "@/lib/publicRun";
import { capture, type Capture } from "./capture";
import styles from "./oncall.module.css";
import type { useDemoChat } from "./Luna";

type Chat = ReturnType<typeof useDemoChat>;
const briefing =
  "Sentry caught one unknown coupon error in the billing test. The release matches an Entire checkpoint with " +
  checkpoint.files.length +
  " changed files. What would you like to investigate?";
type Phase =
  | "ringing"
  | "idle"
  | "starting"
  | "recording"
  | "sample"
  | "working"
  | "review"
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
  const speech = useRef<SpeechSynthesisUtterance | null>(null);
  function quiet() {
    if (speech.current) {
      speech.current = null;
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  }
  function speak(text: string) {
    quiet();
    if (!window.speechSynthesis) {
      setSilent(true);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(
      text
        .replace(/\[(Sentry|AssemblyAI|Entire|Inputs)\]|[`*]/g, "")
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
  function start(sample: boolean) {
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
          setPhase("review");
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
  async function send() {
    quiet();
    setPhase("thinking");
    const reply = await chat.ask(transcript);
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
          <p>Incoming browser demo · {event.issue}</p>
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
                    ? "GPT-6 Luna · Live answer"
                    : "Incident briefing · " + event.issue}
                </b>
                {answer && (
                  <p>
                    <strong>{latest?.question}</strong>
                  </p>
                )}
                <p>{(answer || briefing).replace(/[`*]/g, "")}</p>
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
                  Record up to 20 seconds. When you stop or time runs out,
                  AssemblyAI transcribes the clip. Review the text before
                  sending it to GPT-6 Luna.
                </p>
                <div className={styles.row}>
                  <button className={styles.main} onClick={() => start(false)}>
                    <Mic size={18} />
                    {answer ? "Ask a follow-up" : "Start recording"}
                  </button>
                  <button onClick={() => start(true)}>
                    <AudioLines size={18} />
                    Transcribe sample
                  </button>
                </div>
                <small>
                  The sample uses the original 2.47 s clip. No microphone
                  needed.
                </small>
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
            {phase === "sample" && <p>Reading the original sample…</p>}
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
                  {transcript.length}/500 · OpenAI receives this question and
                  the previous one.
                </small>
                <div className={styles.row}>
                  <button
                    className={styles.main}
                    onClick={send}
                    disabled={!transcript.trim() || transcript.length > 500}
                  >
                    Ask Luna
                  </button>
                  <button onClick={cancelCapture}>Try again</button>
                </div>
                {chat.failure && <p role="alert">{chat.failure}</p>}
              </>
            )}
            {phase === "thinking" && (
              <p>GPT-6 Luna is checking the evidence…</p>
            )}
            {error && <p role="alert">{error}</p>}
          </div>
          <small>
            Public test data only. Omit private details.{" "}
            {call ? "Your browser reads answers aloud." : ""}
          </small>
        </>
      )}
    </dialog>
  );
}
