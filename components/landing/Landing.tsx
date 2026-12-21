"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Pause, Play, RotateCcw } from "lucide-react";
import spoken from "@/app/demo/spoken.json";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { demoCases, recordedInputs } from "@/lib/demoCases";
import { personas } from "@/lib/demoTriage";
import { checkpoint, decisionReplay, event } from "@/lib/publicRun";
import { demoEntry, landingCases } from "@/lib/route";
import { statusLabel } from "@/lib/triage";
import Recorder from "./Recorder";
import styles from "./landing.module.css";

const transcript =
  Object.entries(spoken).find(([, file]) => file === "briefing.mp3")?.[0] ?? "";
const cases = landingCases();
// The worked example: public, reviewed coupon data only.
const coupon = demoCases.coupon;
const inputs = recordedInputs("coupon");
const expects = decisionReplay.frames.find((f) => f.label === "Test");
const onCall = personas[0];
const sourceLabel = {
  entire: "Entire checkpoint",
  extract: "Reviewed Git extract",
} as const;
const trail = [
  {
    label: "Take ownership",
    tech: "Sentry",
    text:
      "Sentry captures one " +
      event.error +
      " in " +
      event.environment +
      ". The on-call SRE claims it and starts investigating.",
    evidence: [
      event.error + " · " + event.method,
      event.frame + ":" + event.line,
    ],
    status: onCall.name + " · " + statusLabel.investigating,
  },
  {
    label: "Trace the release",
    tech: "Entire",
    text: "The full release SHA matches the AI coding session that wrote the coupon rule. Its new test required the exception, so the suite passed even though the controlled checkout raised an error.",
    evidence: [
      "orbit-billing@" +
        checkpoint.commit.slice(0, 8) +
        " = checkpoint " +
        checkpoint.id,
      (expects?.file ?? "tests") +
        " " +
        (expects?.lines ?? "") +
        " · expects " +
        event.error,
    ],
    caveat:
      "A commit match shows where to look. It does not prove the change caused the error.",
  },
  {
    label: "Reproduce and verify",
    tech: "Daytona · GPT-6 Luna",
    text: "Luna drafts a guard for checkout. Daytona runs the original and the candidate in an offline sandbox with the incident input and two controls.",
    inputs: true,
    caveat:
      "A passing candidate handles the invalid code and keeps both totals. Nothing is deployed.",
  },
  {
    label: "Hand off",
    tech: "Convex",
    text: "Owner, status and history update live for everyone on the incident. The next engineer gets one Markdown report with the Sentry event, release evidence, triage history and sandbox result.",
    evidence: [coupon.issue + "-investigation.md"],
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

// Optional spoken summary of the worked example. Never autoplays.
function Briefing() {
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
    <aside className={styles.briefing} aria-labelledby="briefing-title">
      <div className={styles.briefingHead}>
        <p className={styles.eyebrow}>Optional · Incident briefing</p>
        <h3 id="briefing-title">Listen to the incident briefing</h3>
        <p>
          A short spoken summary of {coupon.issue}. In the demo you can also ask
          questions by voice. Typing works everywhere.
        </p>
      </div>
      <div className={styles.player}>
        <audio ref={audio} src="/demo/briefing.mp3" preload="metadata" />
        <Button
          type="button"
          variant="outline"
          size="icon"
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
        </Button>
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
      {failed && (
        <p className={styles.note} role="status">
          Audio unavailable. The transcript is below.
        </p>
      )}
      <Separator className={styles.rule} />
      <details className={styles.transcript}>
        <summary>Briefing transcript</summary>
        <p>{transcript}</p>
      </details>
    </aside>
  );
}

// Header "Sign in". Only rendered when WorkOS is configured, so unconfigured
// installs never show a button that cannot work. Nothing runs until click.
function SignIn({ start }: { start: () => unknown }) {
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  function click() {
    // One redirect at a time: a second login would replace the first's state.
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    void Promise.resolve()
      .then(start)
      .catch(() => {})
      .finally(() => {
        busy.current = false;
        setPending(false);
      });
  }
  return (
    <Button
      type="button"
      variant="ghost"
      size="inline"
      className={styles.signIn}
      onClick={click}
      aria-busy={pending || undefined}
    >
      Sign in
    </Button>
  );
}
export default function Landing({ signIn }: { signIn?: () => unknown }) {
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
              Workflow
            </a>
            <a href="#cases" className={styles.quiet}>
              Cases
            </a>
            {signIn && <SignIn start={signIn} />}
            <a href={demoEntry} className={styles.open}>
              Open demo <ArrowUpRight size={15} aria-hidden />
            </a>
          </nav>
        </div>
      </header>
      <main>
        <section className={styles.hero} aria-labelledby="hero-title">
          <div className={styles.copy}>
            <p className={styles.eyebrow + " " + styles.kicker}>
              Incident response for SRE teams
            </p>
            <h1 id="hero-title" className={styles.title}>
              From alert <span>to handoff.</span>
            </h1>
            <p className={styles.lede}>
              Trace a Sentry issue to the release, reproduce the failure and
              test a fix in a sandbox. Hand the next engineer the evidence in
              one report.
            </p>
            <div className={styles.actions}>
              <Button asChild size="lg" className={styles.primary}>
                <a href={demoEntry}>
                  Open demo <ArrowRight size={18} aria-hidden />
                </a>
              </Button>
              <Button
                asChild
                variant="ghost"
                size="lg"
                className={styles.secondary}
              >
                <a
                  href="https://youtu.be/tygcOcfcDoo"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Play size={16} aria-hidden />
                  Watch video (90s)
                  <span className="sr-only">
                    {" "}
                    on YouTube (opens in a new tab)
                  </span>
                </a>
              </Button>
            </div>
            <p className={styles.note}>
              No sign-in required. The demo uses three controlled test
              incidents, no customer traffic.
            </p>
          </div>
          <div className={styles.art}>
            <Recorder />
          </div>
        </section>

        <section
          id="how"
          className={styles.section}
          aria-labelledby="how-title"
        >
          <div className={styles.sectionHead + " " + styles.pinned}>
            <p className={styles.eyebrow}>The workflow</p>
            <h2 id="how-title">The tests passed. Why did checkout fail?</h2>
            <p>
              An unknown coupon triggered the exception the test expected.
              Follow the Sentry event to the test, compare the original and
              proposed behavior, then hand off the findings.
            </p>
            <a href={coupon.share} className={styles.example}>
              <span className={styles.caseId}>Example · {coupon.issue}</span>
              <span className={styles.exampleTitle}>{coupon.title}</span>
              <span className={styles.caseMeta}>
                Controlled test event · {coupon.language}
              </span>
              <ArrowRight size={18} className={styles.arrow} aria-hidden />
            </a>
          </div>
          <div className={styles.trailCol}>
            <ol className={styles.steps}>
              {trail.map((s, i) => (
                <li key={s.label}>
                  <span className={styles.stepNo}>0{i + 1}</span>
                  <div className={styles.stepBody}>
                    <div className={styles.stepHead}>
                      <h3>{s.label}</h3>
                      <Badge variant="outline" className={styles.tech}>
                        {s.tech}
                      </Badge>
                    </div>
                    <p>{s.text}</p>
                    {s.evidence && (
                      <ul className={styles.evidence}>
                        {s.evidence.map((e) => (
                          <li key={e}>
                            <code>{e}</code>
                          </li>
                        ))}
                      </ul>
                    )}
                    {s.status && (
                      <Badge variant="investigating" className={styles.status}>
                        {s.status}
                      </Badge>
                    )}
                    {s.inputs && (
                      <table className={styles.inputs}>
                        <caption>
                          {event.method}(1,200 cents) at this revision
                        </caption>
                        <tbody>
                          {inputs.map((r) => (
                            <tr
                              key={r.label}
                              className={r.incident ? styles.hit : undefined}
                            >
                              <th scope="row">
                                <code>{r.label}</code>
                                <small>
                                  {r.incident ? "Incident" : "Control"}
                                </small>
                              </th>
                              <td>{r.outcome}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                    {s.caveat && <p className={styles.caveat}>{s.caveat}</p>}
                  </div>
                </li>
              ))}
            </ol>
            <Briefing />
          </div>
        </section>

        <section
          id="cases"
          className={styles.section}
          aria-labelledby="cases-title"
        >
          <div className={styles.sectionHead}>
            <p className={styles.eyebrow}>Public cases</p>
            <h2 id="cases-title">Choose an incident to investigate.</h2>
            <p>
              Each starts from a controlled Sentry test event. Two link to
              public Entire checkpoints. The clock case uses a reviewed Git
              extract.
            </p>
          </div>
          <ul className={styles.cases}>
            {cases.map((c) => (
              <li key={c.id}>
                <a href={c.href}>
                  <span className={styles.caseId}>{c.issue}</span>
                  <span className={styles.caseTitle}>{c.title}</span>
                  <span className={styles.caseMeta}>
                    {c.error} · {c.language} ·{" "}
                    {sourceLabel[demoCases[c.id].source]}
                  </span>
                  <ArrowRight size={18} className={styles.arrow} aria-hidden />
                </a>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <footer className={styles.footer}>
        <Separator className={styles.rule} />
        <div className={styles.footerBar}>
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
            <a href="#how">Workflow</a>
            <a href="#cases">Cases</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
