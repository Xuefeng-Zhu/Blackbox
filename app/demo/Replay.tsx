"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  Check,
  ChevronRight,
  CircleAlert,
  Download,
  FileCode2,
  FlaskConical,
  GitCommitHorizontal,
  MessagesSquare,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";
import { matches } from "@/lib/incident";
import {
  event,
  checkpoint,
  sourceLink,
  repository,
  voice,
  findings,
  controls,
  model,
  publicReport,
} from "@/lib/publicRun";
import { Luna, EvidenceText, useDemoChat } from "./Luna";
import { Daytona, useDaytona } from "./Daytona";
import DecisionReplay from "./DecisionReplay";
import waveform from "./waveform.json";

const steps = [
  { name: "Inspect error", source: "Sentry", icon: CircleAlert },
  { name: "AI decisions", source: "Entire", icon: GitCommitHorizontal },
  { name: "Ask by voice", source: "AssemblyAI", icon: AudioLines },
  { name: "Review findings", source: "GPT-6 Luna", icon: MessagesSquare },
  { name: "Compare inputs", source: "Daytona", icon: FlaskConical },
];
const sha = checkpoint.commit;
const matched = matches(event.release, sha);

function Player({ reveal }: { reveal: () => void }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [fraction, setFraction] = useState(0);
  const [failed, setFailed] = useState(false);
  return (
    <>
      <div className="sound">
        <audio
          src="/demo/question.wav"
          preload="metadata"
          ref={audio}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onTimeUpdate={(e) =>
            setFraction(
              e.currentTarget.currentTime / e.currentTarget.duration || 0,
            )
          }
          onEnded={reveal}
        />
        <button
          aria-label={playing ? "Pause question" : "Play question"}
          onClick={() => {
            const el = audio.current!;
            if (playing) el.pause();
            else void el.play().catch(() => setFailed(true));
          }}
        >
          {playing ? <Pause /> : <Play fill="currentColor" />}
        </button>
        <div aria-hidden="true" className="wave">
          {waveform.map((height, i) => (
            <i
              key={i}
              style={{
                height: height + "%",
                background:
                  i / waveform.length < fraction ? "#ff823d" : "#cacace",
              }}
            />
          ))}
        </div>
        <time>2.47 s</time>
      </div>
      {failed && (
        <p role="status">Audio unavailable. Read the transcript below.</p>
      )}
    </>
  );
}

export default function Replay() {
  const [askedVoice, setAskedVoice] = useState(false);
  const [step, setStep] = useState(0);
  const sandbox = useDaytona(step === steps.length - 1);
  const chat = useDemoChat(sandbox.replay);
  const [visited, setVisited] = useState<number[]>([0]);
  const [transcript, setTranscript] = useState(false);
  const [answered, setAnswered] = useState(false);
  const [lang, setLang] = useState<keyof typeof findings>("en");
  const [test, setTest] = useState(0);
  const [downloaded, setDownloaded] = useState(false);
  const [run, setRun] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const conversation = useRef<HTMLDivElement>(null);
  function revealVoice(answer: boolean) {
    if (answer) setAnswered(true);
    else setTranscript(true);
    requestAnimationFrame(() => {
      conversation.current?.scrollIntoView({ block: "nearest" });
    });
  }
  const selected = controls[test];
  const go = (n: number) => {
    chat.setExpanded(false);
    setVisited((v) => (v.includes(n) ? v : [...v, n]));
    setStep(n);
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    });
  };
  function reset() {
    chat.clear();
    setAskedVoice(false);
    setVisited([0]);
    setTranscript(false);
    setAnswered(false);
    setLang("en");
    setTest(0);
    setDownloaded(false);
    setRun((n) => n + 1);
    go(0);
  }
  function download() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([publicReport(lang), sandbox.report], {
        type: "text/markdown;charset=utf-8",
      }),
    );
    link.download = event.issue + "-investigation.md";
    link.click();
    setDownloaded(true);
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  const last = step === steps.length - 1;
  const next =
    step === 2 && !answered && !askedVoice
      ? transcript
        ? "Ask GPT-6 Luna"
        : "Show transcript"
      : steps[step + 1]?.name;
  return (
    <div className="replay">
      <header>
        <nav>
          <Link href="/" prefetch={false} className="brand">
            <span aria-hidden /> BLACKBOX
          </Link>
          <span className="demo-tag">Public demo</span>
          <Link className="work-link" prefetch={false} href="/">
            Workspace <ArrowUpRight size={16} />
          </Link>
        </nav>
      </header>
      <main>
        <div className="case-id">
          <span /> {event.issue} <b>/</b> DEC 19, 2026
        </div>
        <div className="case-title">
          <h1>Why did the coupon fail?</h1>
          <button className="btn restart" aria-label="Restart" onClick={reset}>
            <RotateCcw />
            Restart
          </button>
        </div>
        <p className="intro">
          Explore this incident or{" "}
          <Link href="/demo/period" style={{ textDecoration: "underline" }}>
            test a subscription billing error in Daytona
          </Link>
          .
        </p>
        <Luna chat={chat} go={go} />
        <div className="desk">
          <aside aria-label="Investigation steps">
            <div className="rail-title">
              Investigation{" "}
              <span>
                {step + 1} / {steps.length}
              </span>
            </div>
            <div className="rail">
              {steps.map(({ name, source, icon: Icon }, i) => (
                <button
                  key={name}
                  onClick={() => go(i)}
                  aria-label={name}
                  aria-current={step === i ? "step" : undefined}
                >
                  <span className="rail-icon">
                    {visited.includes(i) && step !== i ? <Check /> : <Icon />}
                  </span>
                  <span>
                    <b>{name}</b>
                    <small>{source}</small>
                  </span>
                  {step === i && <ChevronRight size={16} />}
                </button>
              ))}
            </div>
            <p className="rail-note">
              Recorded in a WorkOS test organization on Convex Cloud. Only the
              selected test evidence is shared here.
            </p>
          </aside>
          <section className="case-panel" key={run}>
            <div className="step-body">
              <div className="stage-label">
                0{step + 1} &nbsp;/&nbsp; {steps[step].source}
              </div>
              <h2 ref={heading} tabIndex={-1}>
                {
                  [
                    event.error,
                    "AI Decision Replay",
                    "Listen to the original question",
                    "What does the evidence prove?",
                    "Can checkout reject invalid input?",
                  ][step]
                }
              </h2>
              {step === 0 && (
                <>
                  <p>
                    A controlled checkout sent an unrecognized coupon to Orbit
                    Billing. Sentry captured one exception.
                  </p>
                  <div className="trace">
                    <div className="trace-title">
                      <span>
                        <FileCode2 size={17} />
                        {event.frame}
                      </span>
                      <a
                        href={sourceLink(event.frame) + "#L23"}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Source <ArrowUpRight size={15} />
                      </a>
                    </div>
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
                    <div className="exception">
                      <CircleAlert size={18} />
                      unknown coupon code: &apos;{event.coupon}&apos;
                    </div>
                  </div>
                  <dl className="facts">
                    <div>
                      <dt>Event time</dt>
                      <dd>{event.time.slice(11, 19)} UTC</dd>
                    </div>
                    <div>
                      <dt>Environment</dt>
                      <dd>{event.environment}</dd>
                    </div>
                    <div>
                      <dt>Release</dt>
                      <dd title={event.release}>
                        orbit-billing@{sha.slice(0, 8)}
                      </dd>
                    </div>
                  </dl>
                  <button className="back" onClick={() => go(4)}>
                    Test a checkout fix in Daytona <ArrowRight size={15} />
                  </button>
                </>
              )}
              {step === 1 && (
                <>
                  <p>
                    Follow four recorded actions from a public Entire session to
                    see why the tests passed even though the coupon raised an
                    error.
                  </p>
                  <DecisionReplay />
                  <b>Does the release match this checkpoint?</b>
                  <div className="hashes">
                    <div>
                      Sentry release
                      <code>
                        <span>{event.release.split("@")[0]}@</span>
                        <span>{event.release.split("@")[1]}</span>
                      </code>
                    </div>
                    <div>
                      Entire commit<code>{sha}</code>
                    </div>
                    <b>
                      {matched ? (
                        <>
                          <Check size={16} /> All 40 characters match
                        </>
                      ) : (
                        "No matching commit"
                      )}
                    </b>
                  </div>
                  <div className="file-head">
                    <b>
                      {checkpoint.files.length} files · {checkpoint.agent}
                    </b>
                    <a
                      href={repository + "/commit/" + sha}
                      target="_blank"
                      rel="noreferrer"
                    >
                      View commit <ArrowUpRight size={14} />
                    </a>
                  </div>
                  <p className="small">
                    Checkpoint {checkpoint.id} · Aug 18, 2026
                  </p>
                  <div className="paths">
                    {checkpoint.files.map((f) => (
                      <a
                        key={f}
                        href={sourceLink(f)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <FileCode2 size={15} />
                        {f}
                        {f === event.frame && <b>Error site</b>}
                      </a>
                    ))}
                  </div>
                </>
              )}
              {step === 2 && (
                <>
                  <p>
                    Play the synthesized clip used in the cloud test, or skip
                    straight to the recorded transcript.
                  </p>
                  <Player reveal={() => revealVoice(false)} />
                  <div
                    ref={conversation}
                    style={{ scrollMarginBottom: 96 }}
                    aria-live="polite"
                  >
                    {transcript && (
                      <div className="bubble">
                        <small>AssemblyAI · Transcript</small>
                        <strong>{voice.transcript}</strong>
                        <div className="voice-options">
                          {!answered && (
                            <button onClick={() => revealVoice(true)}>
                              Show recorded answer
                            </button>
                          )}
                          {(answered || askedVoice) && (
                            <button
                              disabled={!!chat.pending}
                              onClick={() => void chat.ask(voice.transcript)}
                            >
                              Ask Luna live
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                    {answered && (
                      <div className="bubble answer">
                        <small>OpenAI · {model} · Recorded answer</small>
                        <EvidenceText text={voice.answer} go={go} />
                      </div>
                    )}
                  </div>
                </>
              )}
              {step === 3 && (
                <>
                  <div className="langs">
                    {(["en", "zh"] as const).map((l) => (
                      <button
                        key={l}
                        aria-pressed={lang === l}
                        onClick={() => {
                          setLang(l);
                          setDownloaded(false);
                        }}
                      >
                        {l === "en" ? "English" : "中文"}
                      </button>
                    ))}
                  </div>
                  <div lang={lang} className="reading">
                    <strong>{findings[lang].question}</strong>
                    <div className="bubble answer">
                      <small>OpenAI · {model} · Recorded follow-up</small>
                      <EvidenceText text={findings[lang].answer} go={go} />
                    </div>
                  </div>
                  <p className="small">
                    Select a citation to inspect the source. The recorded
                    follow-up used the error title and checkpoint metadata. The
                    source excerpt was added for this replay.
                  </p>
                </>
              )}
              {last && (
                <>
                  <Daytona {...sandbox} />
                  <p>
                    Switch the input to compare recorded results from the same
                    revision of <code>{event.method}</code> on a $12.00 order.
                  </p>
                  <div className="coupons">
                    {controls.map(({ code }, i) => (
                      <button
                        key={code}
                        aria-pressed={test === i}
                        onClick={() => setTest(i)}
                      >
                        {code}
                      </button>
                    ))}
                  </div>
                  <div className="outcome" aria-live="polite">
                    <small>
                      {selected.cents === null
                        ? "Original test · Sentry event"
                        : "Comparison run · Local Python"}
                    </small>
                    <strong>
                      {selected.cents === null
                        ? event.error
                        : "$" + (selected.cents / 100).toFixed(2)}
                    </strong>
                    <span>
                      {selected.cents === null
                        ? "The code was missing from the coupon table."
                        : "The coupon was recognized and applied."}
                    </span>
                  </div>

                  {downloaded && (
                    <p role="status" className="small">
                      Report prepared. It includes the evidence, recorded
                      answers and all three inputs.
                    </p>
                  )}
                </>
              )}
            </div>
            <footer>
              {step > 0 ? (
                <button className="back" onClick={() => go(step - 1)}>
                  <ArrowLeft size={16} />
                  Back
                </button>
              ) : (
                <span className="small">Step 1 of 5</span>
              )}
              <button
                className="btn primary"
                disabled={
                  (last && sandbox.pending) ||
                  (!!chat.pending &&
                    step === 2 &&
                    transcript &&
                    !answered &&
                    !askedVoice)
                }
                onClick={() => {
                  if (last) download();
                  else if (step === 2 && !transcript) revealVoice(false);
                  else if (step === 2 && !answered && !askedVoice)
                    void chat.ask(voice.transcript).then((ok) => {
                      if (ok) setAskedVoice(true);
                    });
                  else go(step + 1);
                }}
              >
                {last ? (
                  <>
                    <Download />
                    Export report
                  </>
                ) : (
                  <>
                    {next}
                    <ArrowRight />
                  </>
                )}
              </button>
            </footer>
          </section>
        </div>
      </main>
    </div>
  );
}
