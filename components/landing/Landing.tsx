"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Pause, Play, RotateCcw } from "lucide-react";
import spoken from "@/app/demo/spoken.json";
import { demoEntry, landingCases } from "@/lib/route";
import Recorder from "./Recorder";
import styles from "./landing.module.css";

const transcript =
  Object.entries(spoken).find(([, file]) => file === "briefing.mp3")?.[0] ?? "";
const cases = landingCases();
const steps = [
  {
    label: "Capture",
    tech: "Sentry",
    text: "Inspect the exception, source location and release without request data or stack locals.",
  },
  {
    label: "Trace",
    tech: "Entire",
    text: "A full 40-character release SHA links the event to the AI coding session and the files it changed. Compare the changed files to the failing line before drawing conclusions.",
  },
  {
    label: "Ask",
    tech: "AssemblyAI · OpenAI",
    text: "Ask by voice or text in the browser, or answer an on-call briefing out loud. GPT-6 Luna answers from the selected evidence and cites its sources.",
  },
  {
    label: "Verify",
    tech: "Daytona",
    text: "Luna proposes test inputs and a guard. Daytona runs the original and the candidate in an offline sandbox and reports every check. Nothing is deployed.",
  },
  {
    label: "Hand off",
    tech: "WorkOS · Convex",
    text: "Owners, status and history update live. Teams sign in to triage their own Sentry incidents, isolated per organization.",
  },
];
const time = (s: number) =>
  Number.isFinite(s)
    ? Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0")
    : "0:00";

function Logo() {
  return (
    <svg viewBox="0 0 36 38" width="28" height="30" aria-hidden>
      <path
        fill="#111113"
        d="M18 0 35 9 18 18 1 9ZM1 10l16.5 9v19L1 29Zm34 0-16.5 9v19L35 29Z"
      />
      <path d="m7 26 11-6 17-9v5l-17 9-11 6z" fill="#ff600d" />
    </svg>
  );
}

export default function Landing() {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState(false);
  // The element can load metadata before hydration, so read its state
  // directly and listen to every event that changes it.
  useEffect(() => {
    const el = audio.current;
    if (!el) return;
    const sync = () => {
      setDuration(Number.isFinite(el.duration) ? el.duration : 0);
      setCurrent(el.currentTime);
      setPlaying(!el.paused && !el.ended);
      setEnded(el.ended);
    };
    const fail = () => setFailed(true);
    const events = [
      "loadedmetadata",
      "durationchange",
      "timeupdate",
      "play",
      "pause",
      "ended",
      "seeked",
    ];
    events.forEach((e) => el.addEventListener(e, sync));
    el.addEventListener("error", fail);
    const frame = requestAnimationFrame(sync);
    return () => {
      cancelAnimationFrame(frame);
      events.forEach((e) => el.removeEventListener(e, sync));
      el.removeEventListener("error", fail);
      el.pause();
    };
  }, []);
  function toggle() {
    const el = audio.current;
    if (!el) return;
    if (playing) return el.pause();
    if (el.ended || (el.duration && el.currentTime >= el.duration))
      el.currentTime = 0;
    setFailed(false);
    void el.play().catch(() => setFailed(true));
  }
  const progress = duration ? current / duration : 0;
  return (
    <div className={styles.root} id="top" data-landing>
      <header className={styles.header}>
        <div className={styles.bar}>
          <a
            href="#top"
            className={styles.brand}
            aria-label="Blackbox, back to top"
          >
            <Logo />
            BLACKBOX
          </a>
          <nav className={styles.links} aria-label="Primary">
            <a href="#how" className={styles.quiet}>
              How it works
            </a>
            <a href="#cases" className={styles.quiet}>
              Cases
            </a>
            <a href={demoEntry} className={styles.open}>
              Open demo <ArrowUpRight size={15} aria-hidden />
            </a>
          </nav>
        </div>
      </header>
      <main>
        <section className={styles.hero} aria-labelledby="hero-title">
          <div className={styles.copy}>
            <p className={styles.eyebrow}>
              Incident investigation · Voice first
            </p>
            <h1 id="hero-title" className={styles.title}>
              Investigate incidents <span>by voice.</span>
            </h1>
            <p className={styles.lede}>
              Trace a Sentry error to the code change. Ask questions out loud,
              hand off the incident and verify a fix in a sandbox.
            </p>
            <div className={styles.actions}>
              <a href={demoEntry} className={styles.primary}>
                Open demo <ArrowRight size={18} aria-hidden />
              </a>
              <div className={styles.player}>
                <audio
                  ref={audio}
                  src="/demo/briefing.mp3"
                  preload="metadata"
                />
                <button
                  type="button"
                  className={styles.play}
                  onClick={toggle}
                  aria-label={
                    playing
                      ? "Pause briefing"
                      : ended
                        ? "Replay briefing"
                        : "Play briefing"
                  }
                >
                  {playing ? (
                    <Pause size={16} fill="currentColor" aria-hidden />
                  ) : ended ? (
                    <RotateCcw size={16} aria-hidden />
                  ) : (
                    <Play size={16} fill="currentColor" aria-hidden />
                  )}
                </button>
                <div className={styles.track}>
                  <span className={styles.trackLabel}>
                    {playing
                      ? "Playing briefing"
                      : ended
                        ? "Replay briefing"
                        : "Play briefing"}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={duration || 0}
                    disabled={!duration}
                    step={0.1}
                    value={current}
                    aria-label="Briefing position"
                    aria-valuetext={time(current) + " of " + time(duration)}
                    style={{ ["--p" as string]: progress * 100 + "%" }}
                    onChange={(e) => {
                      const el = audio.current;
                      if (!el) return;
                      el.currentTime = Number(e.target.value);
                      setCurrent(el.currentTime);
                    }}
                  />
                </div>
                <time className={styles.clock}>
                  {time(current)} / {time(duration)}
                </time>
              </div>
            </div>
            {failed && (
              <p className={styles.note} role="status">
                Audio unavailable. The transcript is below.
              </p>
            )}
            <details className={styles.transcript}>
              <summary>Briefing transcript</summary>
              <p>{transcript}</p>
            </details>
            <p className={styles.note}>
              No sign-in required. The demo uses three controlled test
              incidents.
            </p>
          </div>
          <div className={styles.art}>
            <Recorder playing={playing} progress={progress} />
          </div>
        </section>

        <section
          id="cases"
          className={styles.section}
          aria-labelledby="cases-title"
        >
          <div className={styles.sectionHead}>
            <p className={styles.eyebrow}>Public cases</p>
            <h2 id="cases-title">Three real incidents, open to explore.</h2>
            <p>
              Each is a controlled Sentry event. Two link to public Entire
              checkpoints. The clock case uses a reviewed Git extract.
            </p>
          </div>
          <ul className={styles.cases}>
            {cases.map((c) => (
              <li key={c.id}>
                <a href={c.href}>
                  <span className={styles.caseId}>{c.issue}</span>
                  <span className={styles.caseTitle}>{c.title}</span>
                  <span className={styles.caseMeta}>
                    {c.error} · {c.language}
                  </span>
                  <ArrowRight size={18} className={styles.arrow} aria-hidden />
                </a>
              </li>
            ))}
          </ul>
        </section>

        <section
          id="how"
          className={styles.section}
          aria-labelledby="how-title"
        >
          <div className={styles.sectionHead}>
            <p className={styles.eyebrow}>How it works</p>
            <h2 id="how-title">From one error to a checked fix.</h2>
          </div>
          <ol className={styles.steps}>
            {steps.map((s, i) => (
              <li key={s.label}>
                <span className={styles.stepNo}>0{i + 1}</span>
                <div>
                  <h3>
                    {s.label} <small>{s.tech}</small>
                  </h3>
                  <p>{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </main>
      <footer className={styles.footer}>
        <a
          href="#top"
          className={styles.brand}
          aria-label="Blackbox, back to top"
        >
          <Logo />
          BLACKBOX
        </a>
        <nav aria-label="Footer">
          <a href={demoEntry}>Open demo</a>
          <Link href="/demo" prefetch={false}>
            Guided walkthrough
          </Link>
          <a href="#how">How it works</a>
        </nav>
      </footer>
    </div>
  );
}
