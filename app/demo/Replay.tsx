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
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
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
        <Button
          variant="brand"
          size="icon"
          className="size-12 shrink-0 rounded-full text-[#171719] hover:bg-[#ffa87c] max-[650px]:size-10"
          aria-label={playing ? "Pause question" : "Play question"}
          onClick={() => {
            const el = audio.current!;
            if (playing) el.pause();
            else void el.play().catch(() => setFailed(true));
          }}
        >
          {playing ? (
            <Pause className="size-5" aria-hidden />
          ) : (
            <Play className="size-5" fill="currentColor" aria-hidden />
          )}
        </Button>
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
        <time className="font-mono text-[13px] max-[650px]:text-[11px]">
          2.47 s
        </time>
      </div>
      {failed && (
        <p role="status" className="small">
          Audio unavailable. Read the transcript below.
        </p>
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
      <header className="replay-header">
        <nav aria-label="Demo" className="replay-bar">
          <Link href="/" prefetch={false} className="replay-brand">
            <span aria-hidden /> BLACKBOX
          </Link>
          <span className="demo-tag">Public demo</span>
          <Button asChild variant="ghost" size="sm" className="work-link">
            <Link prefetch={false} href="/">
              Workspace <ArrowUpRight data-icon="inline-end" aria-hidden />
            </Link>
          </Button>
        </nav>
      </header>
      <main className="replay-main">
        <div className="case-id">
          <span /> {event.issue} <b>/</b> DEC 19, 2026
        </div>
        <div className="case-title">
          <h1>Why did the coupon fail?</h1>
          <Button
            variant="outline"
            className="restart"
            aria-label="Restart"
            onClick={reset}
          >
            <RotateCcw data-icon="inline-start" aria-hidden />
            <span className="restart-label">Restart</span>
          </Button>
        </div>
        <p className="intro">
          Explore this incident or{" "}
          <Link href="/demo/period" className="underline underline-offset-2">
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
                <Button
                  key={name}
                  variant="ghost"
                  className="rail-step"
                  onClick={() => go(i)}
                  aria-label={name}
                  aria-current={step === i ? "step" : undefined}
                >
                  <span className="rail-icon">
                    {visited.includes(i) && step !== i ? (
                      <Check aria-hidden />
                    ) : (
                      <Icon aria-hidden />
                    )}
                  </span>
                  <span className="min-w-0">
                    <b>{name}</b>
                    <small>{source}</small>
                  </span>
                  {step === i && (
                    <ChevronRight
                      size={16}
                      aria-hidden
                      className="rail-chevron"
                    />
                  )}
                </Button>
              ))}
            </div>
            <p className="rail-note">
              Recorded in a WorkOS test organization on Convex Cloud. Only the
              selected test evidence is shared here.
            </p>
          </aside>
          <Card
            role="region"
            aria-label="Investigation step"
            className="case-panel"
            key={run}
          >
            <div className="step-body">
              <div className="stage-label">
                0{step + 1} &nbsp;/&nbsp; {steps[step].source}
              </div>
              <h2 ref={heading} tabIndex={-1} className="step-title">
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
                  <div className="bb-trace">
                    <div className="bb-trace-title">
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
                      <span className="bb-raised">
                        <em>23</em>
                        {"    "}raise UnknownCouponError(msg)
                      </span>
                    </pre>
                    <div className="bb-exception">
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
                  <Button
                    variant="ghost"
                    className="back"
                    onClick={() => go(4)}
                  >
                    Test a checkout fix in Daytona{" "}
                    <ArrowRight data-icon="inline-end" aria-hidden />
                  </Button>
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
                            <Button
                              variant="link"
                              size="inline"
                              onClick={() => revealVoice(true)}
                            >
                              Show recorded answer
                            </Button>
                          )}
                          {(answered || askedVoice) && (
                            <Button
                              variant="link"
                              size="inline"
                              disabled={!!chat.pending}
                              onClick={() => void chat.ask(voice.transcript)}
                            >
                              Ask Luna live
                            </Button>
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
                  <ToggleGroup
                    type="single"
                    variant="outline"
                    size="sm"
                    aria-label="Answer language"
                    className="choices"
                    value={lang}
                    onValueChange={(l) => {
                      if (l !== "en" && l !== "zh") return;
                      setLang(l);
                      setDownloaded(false);
                    }}
                  >
                    {(["en", "zh"] as const).map((l) => (
                      <ToggleGroupItem key={l} value={l} lang={l}>
                        {l === "en" ? "English" : "中文"}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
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
                  <ToggleGroup
                    type="single"
                    variant="outline"
                    size="sm"
                    aria-label="Coupon input"
                    className="choices"
                    value={String(test)}
                    onValueChange={(v) => {
                      if (v) setTest(Number(v));
                    }}
                  >
                    {controls.map(({ code }, i) => (
                      <ToggleGroupItem
                        key={code}
                        value={String(i)}
                        className="font-mono font-normal"
                      >
                        {code}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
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
                <Button
                  variant="ghost"
                  className="back"
                  onClick={() => go(step - 1)}
                >
                  <ArrowLeft data-icon="inline-start" aria-hidden />
                  Back
                </Button>
              ) : (
                <span className="small">Step 1 of 5</span>
              )}
              <Button
                className="next"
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
                    <Download data-icon="inline-start" aria-hidden />
                    Export report
                  </>
                ) : (
                  <>
                    {next}
                    <ArrowRight data-icon="inline-end" aria-hidden />
                  </>
                )}
              </Button>
            </footer>
          </Card>
        </div>
      </main>
    </div>
  );
}
