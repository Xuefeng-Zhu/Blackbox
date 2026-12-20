"use client";
import { useEffect, useRef, useState } from "react";
import { useAction } from "convex/react";
import { ConvexError } from "convex/values";
import { Mic, MicOff, PhoneOff, Radio, Square, Volume2 } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { replayCommand, replayPhrase } from "@/lib/voiceReplay";
import {
  confirmLike,
  freeze,
  parseConfirm,
  parseTriage,
  planChange,
  rejectionText,
  type Frozen,
  type Plan,
  type VoiceTriage,
} from "@/lib/voiceTriage";
import {
  TurnTracker,
  Utterances,
  Voice,
  answersPreview,
  changeSpeech,
  confirmSample,
  isEcho,
  liveSamples,
  noopSpeech,
  rejectionSpeech,
  sampleReady,
  spokenReply,
  streamUrl,
  workletSource,
  type SampleState,
} from "@/lib/liveAgent";
import VoiceHints, { sampleButton } from "@/components/VoiceHints";
import type { useDemoChat } from "./Luna";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import styles from "./oncall.module.css";

type Chat = ReturnType<typeof useDemoChat>;
type Phase =
  | "offer"
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking"
  | "applying"
  | "ended";
type Line = { id: string; who: "you" | "agent"; text: string; final: boolean };
// One object per proposed change; its identity never changes until it is
// saved, cancelled or replaced, so button clicks always match it.
type Preview = Plan & {
  key: string;
  lang: string;
  heard: string;
  frozen: Frozen;
};
type Utterance = { at: number; value: Frozen | null };
const errorText = (e: unknown, fallback: string) =>
  e instanceof ConvexError && typeof e.data === "string" ? e.data : fallback;
// AssemblyAI sends Begin right after the socket opens.
const beginTimeoutMs = 10_000;
// After a demo clip ends, how long to wait for its final transcript.
const hearingMs = 6_000;

// Live on-call agent. Streams 16 kHz PCM to AssemblyAI, answers each final
// turn with Luna or Blackbox tools, speaks via AssemblyAI TTS and keeps
// listening. Triage writes need a visible preview and a fresh, separate
// confirmation turn (or the button). Nothing here is persisted.
export function LiveAgent({
  chat,
  triage,
  mode,
  samples,
  stopOther,
  onActive,
}: {
  chat: Chat;
  triage: VoiceTriage | null;
  mode: "team" | "demo";
  samples: boolean;
  stopOther: () => void;
  onActive: (active: boolean) => void;
}) {
  const mint = useAction(api.liveVoice.session);
  const tts = useAction(api.liveVoice.speak);
  const [phase, setPhase] = useState<Phase>("offer");
  const [lines, setLines] = useState<Line[]>([]);
  const [note, setNote] = useState("");
  const [muted, setMuted] = useState(false);
  const [left, setLeft] = useState(0);
  const [source, setSource] = useState<"mic" | "sample">("mic");
  const [preview, setPreviewState] = useState<Preview | null>(null);
  // The preview's spoken question has finished (or was stopped).
  const [askDone, setAskDone] = useState(false);
  const [sampleState, setSampleState] = useState<SampleState>("idle");
  // Latest props for async callbacks.
  const live = useRef({ chat, triage });
  useEffect(() => {
    live.current = { chat, triage };
  });
  const session = useRef(0);
  const io = useRef<{
    ctx?: AudioContext;
    ws?: WebSocket;
    stream?: MediaStream;
    node?: AudioWorkletNode;
    url?: string;
    timers: number[];
  }>({ timers: [] });
  const begun = useRef(false);
  const tracker = useRef(new TurnTracker());
  const utter = useRef(new Utterances<Frozen | null>());
  const previewRef = useRef<Preview | null>(null);
  // When the current preview's question ended; Infinity until then.
  const askEnd = useRef(Infinity);
  // Current Luna or save job (0: none). Only its owner releases it.
  const busy = useRef(0);
  const busyKind = useRef<"thinking" | "applying">("thinking");
  const jobs = useRef(0);
  const mutedRef = useRef(false);
  const voice = useRef(new Voice());
  const sample = useRef<AudioBufferSourceNode | null>(null);
  const sampleRef = useRef<SampleState>("idle");
  const sampleHeard = useRef(false);
  const lineSeq = useRef(0);
  const captions = useRef<HTMLOListElement>(null);
  function setPreview(p: Preview | null) {
    previewRef.current = p;
    askEnd.current = Infinity;
    setAskDone(false);
    setPreviewState(p);
  }
  function setSample(s: SampleState) {
    sampleRef.current = s;
    setSampleState(s);
  }
  const say = (id: string, who: Line["who"], text: string, final = true) =>
    setLines((prev) => {
      const next = prev.filter((l) => l.id !== id);
      return [...next, { id, who, text, final }].slice(-6);
    });
  // Keep the latest caption in view.
  useEffect(() => {
    const el = captions.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines]);

  function cleanup(message?: string) {
    session.current++;
    const r = io.current;
    io.current = { timers: [] };
    begun.current = false;
    r.timers.forEach((t) => clearTimeout(t));
    if (r.ws) {
      r.ws.onmessage = r.ws.onerror = r.ws.onclose = null;
      try {
        if (r.ws.readyState === WebSocket.OPEN)
          r.ws.send(JSON.stringify({ type: "Terminate" }));
        r.ws.close();
      } catch {}
    }
    if (r.node) r.node.port.onmessage = null;
    r.node?.disconnect();
    r.stream?.getTracks().forEach((t) => t.stop());
    voice.current.reset();
    try {
      sample.current?.stop();
    } catch {}
    sample.current = null;
    setSample("idle");
    void r.ctx?.close().catch(() => {});
    if (r.url) URL.revokeObjectURL(r.url);
    busy.current = 0;
    utter.current.clear();
    setPreview(null);
    if (message !== undefined) {
      setPhase("ended");
      setNote(message);
      onActive(false);
    }
  }
  useEffect(() => {
    const leave = () => cleanup();
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      cleanup();
    };
    // Cleanup only on unmount; cleanup reads refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Phase from the refs: speech, then the current job, else listening.
  function settle(id: number) {
    if (session.current !== id || !begun.current) return;
    setPhase(
      voice.current.speaking
        ? "speaking"
        : busy.current
          ? busyKind.current
          : "listening",
    );
  }
  function claim(kind: "thinking" | "applying") {
    busy.current = ++jobs.current;
    busyKind.current = kind;
    return busy.current;
  }
  function release(job: number) {
    if (busy.current === job) busy.current = 0;
  }
  const snapshot = () => {
    const t = live.current.triage;
    return t ? freeze(t) : null;
  };

  async function start(kind: "mic" | "sample") {
    stopOther();
    cleanup();
    const id = session.current;
    const alive = () => session.current === id;
    setSource(kind);
    setLines([]);
    setNote("");
    setMuted(false);
    mutedRef.current = false;
    tracker.current = new TurnTracker();
    sampleHeard.current = false;
    setPhase("connecting");
    onActive(true);
    try {
      const ctx = new AudioContext();
      io.current.ctx = ctx;
      await ctx.resume();
      if (!alive()) return;
      if (kind === "mic") {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        if (!alive()) return stream.getTracks().forEach((t) => t.stop());
        io.current.stream = stream;
        // Unplugged or revoked microphone: end the session, release all.
        for (const t of stream.getTracks())
          t.addEventListener("ended", () => {
            if (alive())
              cleanup("Microphone disconnected. Call ended. Nothing changed.");
          });
      }
      // Paid session starts only after the click and mic permission.
      const { token, seconds } = await mint({
        mode,
        visitor: mode === "demo" ? live.current.chat.visitorId() : undefined,
      });
      if (!alive()) return;
      const url = URL.createObjectURL(
        new Blob([workletSource], { type: "application/javascript" }),
      );
      io.current.url = url;
      await ctx.audioWorklet.addModule(url);
      if (!alive()) return;
      const node = new AudioWorkletNode(ctx, "blackbox-pcm16");
      io.current.node = node;
      const sink = ctx.createGain();
      sink.gain.value = 0;
      node.connect(sink).connect(ctx.destination);
      if (io.current.stream)
        ctx.createMediaStreamSource(io.current.stream).connect(node);
      // The token can open sessions only during its 8 s lifetime.
      const ws = new WebSocket(streamUrl(token));
      io.current.ws = ws;
      ws.binaryType = "arraybuffer";
      io.current.timers.push(
        window.setTimeout(() => {
          if (alive() && !begun.current)
            cleanup("Could not connect to the live agent. Nothing changed.");
        }, beginTimeoutMs),
      );
      node.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
        if (!alive() || !begun.current || ws.readyState !== WebSocket.OPEN)
          return;
        ws.send(mutedRef.current ? new ArrayBuffer(e.data.byteLength) : e.data);
      };
      ws.onmessage = (e) => {
        if (!alive() || typeof e.data !== "string") return;
        const ev = tracker.current.handle(e.data);
        if (!ev) return;
        if (ev.kind === "begin") {
          if (begun.current) return;
          begun.current = true;
          setPhase("listening");
          const until = Date.now() + seconds * 1000;
          setLeft(seconds);
          const tick = () => {
            if (!alive()) return;
            const s = Math.max(0, Math.round((until - Date.now()) / 1000));
            setLeft(s);
            if (s <= 0)
              return cleanup("Time limit reached. Start again when ready.");
            io.current.timers.push(window.setTimeout(tick, 1000));
          };
          io.current.timers.push(window.setTimeout(tick, 1000));
        } else if (ev.kind === "speech") {
          // The utterance starts now: freeze the snapshot, and barge-in
          // stops the agent's playback.
          utter.current.speech(Date.now(), snapshot);
          if (voice.current.speaking) stopSpeaking();
        } else if (ev.kind === "end") {
          cleanup("The live session ended.");
        } else {
          const u = utter.current.bind(ev.order, Date.now(), snapshot);
          if (ev.kind === "start") return;
          say("t" + ev.order, "you", ev.text, ev.kind === "final");
          if (ev.kind !== "final") return;
          utter.current.take(ev.order);
          if (sampleRef.current === "hearing") setSample("idle");
          else if (sampleRef.current === "playing") sampleHeard.current = true;
          void turn(id, u, ev.text);
        }
      };
      ws.onerror = () =>
        alive() && cleanup("Connection lost. Nothing changed.");
      ws.onclose = () =>
        alive() &&
        cleanup(
          begun.current
            ? "The live session ended."
            : "Could not connect to the live agent. Nothing changed.",
        );
    } catch (e) {
      if (!alive()) return;
      cleanup(
        e instanceof DOMException && e.name === "NotAllowedError"
          ? "Microphone access was denied. Try the recorded flow or the live sample."
          : errorText(e, "Could not start the live agent. Nothing changed."),
      );
    }
  }

  function stopSpeaking() {
    voice.current.stop();
    settle(session.current);
  }
  // Speaks through AssemblyAI TTS. Resolves when the speech ends, fails, is
  // stopped or is superseded. Failures keep the text visible.
  function speak(id: number, text: string, lang: string) {
    const body = spokenReply(text).slice(0, 600);
    const ctx = io.current.ctx;
    if (!body || session.current !== id) return Promise.resolve();
    say("a" + ++lineSeq.current, "agent", body);
    if (!ctx) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const v = voice.current.start(body, resolve);
      setPhase("speaking");
      void (async () => {
        try {
          const audio = await tts({
            mode,
            visitor:
              mode === "demo" ? live.current.chat.visitorId() : undefined,
            text: body,
            lang: lang === "zh" ? "zh" : "en",
          });
          if (!voice.current.live(v)) return;
          const buffer = await ctx.decodeAudioData(audio.slice(0));
          if (!voice.current.live(v)) return;
          const src = ctx.createBufferSource();
          src.buffer = buffer;
          src.connect(ctx.destination);
          await new Promise<void>((ended) => {
            src.onended = () => ended();
            voice.current.onStop(v, () => {
              src.onended = null;
              try {
                src.stop();
              } catch {}
              src.disconnect();
              ended();
            });
            if (voice.current.live(v)) src.start();
          });
        } catch (e) {
          if (voice.current.live(v))
            setNote(errorText(e, "Speech unavailable. Read the reply above."));
        } finally {
          voice.current.finish(v);
          resolve();
          settle(id);
        }
      })();
    });
  }

  async function turn(id: number, u: Utterance, text: string) {
    const { at, value: frozen } = u;
    const team = mode === "team";
    // The agent's own voice: began while it spoke and repeats its words.
    if (at <= voice.current.until + 300 && isEcho(text, voice.current.text))
      return setNote("Ignored the agent's own voice.");
    const p = previewRef.current;
    if (p) {
      const answer = parseConfirm(text);
      const after = answersPreview(at, askEnd.current);
      // Only a new, separate turn after the question can confirm.
      if (answer && after)
        return answer === "confirm" ? void apply(id, p) : cancel(id, p);
      if (answer)
        return setNote(
          "Say Confirm or Cancel again after the question finishes.",
        );
      if (confirmLike(text))
        return setNote("Say just “Confirm” or “Cancel”, or use the buttons.");
      return setNote(
        "A change is waiting. Say Confirm or Cancel, or use the buttons.",
      );
    }
    if (busy.current) return setNote("Still working on your last request.");
    if (confirmLike(text))
      return void speak(id, "Nothing to confirm yet.", "en");
    const t = live.current.triage;
    if (!t || !frozen) {
      if (parseTriage(text, []))
        return void speak(
          id,
          "Voice triage is still loading. Nothing changed.",
          "en",
        );
    } else {
      const parsed = parseTriage(text, frozen.roster);
      if (parsed) {
        if (!parsed.ok) {
          const r = rejectionText(parsed);
          setNote(r.text);
          return void speak(
            id,
            rejectionSpeech(parsed.reason, r.speech, team, parsed.lang),
            parsed.lang,
          );
        }
        if (frozen.key !== t.key)
          return void speak(
            id,
            parsed.lang === "zh"
              ? "你说话时事件已更新，未做更改。"
              : "The incident changed while you spoke. Nothing changed.",
            parsed.lang,
          );
        const planned = planChange(parsed.command, frozen, parsed.lang);
        if (!planned.ok) {
          setNote(planned.message);
          return void speak(
            id,
            noopSpeech(planned.message, team, parsed.lang),
            team ? parsed.lang : "en",
          );
        }
        const next: Preview = {
          ...planned.plan,
          key: frozen.key,
          lang: parsed.lang,
          heard: text,
          frozen,
        };
        setPreview(next);
        setNote("");
        await speak(
          id,
          changeSpeech(planned.plan, team, parsed.lang, "ask"),
          parsed.lang,
        );
        // Confirmation must start after the question finished.
        if (session.current === id && previewRef.current === next) {
          askEnd.current = Date.now();
          setAskDone(true);
        }
        return;
      }
    }
    // Questions and Daytona replay commands keep their existing paths.
    const job = claim("thinking");
    settle(id);
    try {
      const command = replayCommand(text);
      const reply = await live.current.chat.ask(text, command ?? undefined);
      if (session.current !== id) return;
      if (!reply) return setNote("No answer this time. Try again in a moment.");
      const lang =
        command ?? (/[\u3400-\u9fff]/.test(reply.text) ? "zh" : "en");
      release(job);
      await speak(id, reply.text.replace(/\s*\[Daytona\]$/, ""), lang);
    } finally {
      release(job);
      settle(id);
    }
  }
  function cancel(id: number, p: Preview) {
    if (session.current !== id || previewRef.current !== p || busy.current)
      return;
    voice.current.stop();
    setPreview(null);
    setNote("Cancelled. Nothing changed.");
    void speak(
      id,
      p.lang === "zh" ? "已取消，未做更改。" : "Cancelled. Nothing changed.",
      p.lang,
    );
    settle(id);
  }
  // Writes with the snapshot frozen at the utterance start, only if still current.
  async function apply(id: number, p: Preview) {
    if (session.current !== id || previewRef.current !== p || busy.current)
      return;
    if (live.current.triage?.key !== p.key) {
      setNote(
        "The incident changed. Nothing changed. Cancel and say the change again.",
      );
      return;
    }
    voice.current.stop();
    const job = claim("applying");
    settle(id);
    try {
      await p.frozen.apply(p.change);
      if (session.current !== id || previewRef.current !== p) return;
      setPreview(null);
      setNote("");
      release(job);
      await speak(id, changeSpeech(p, mode === "team", p.lang, "done"), p.lang);
    } catch (e) {
      if (session.current === id)
        setNote(errorText(e, "The change was not saved. Nothing changed."));
    } finally {
      release(job);
      settle(id);
    }
  }
  // Demo: play a fixed clip into the same live session (no microphone).
  async function playSample(url: string, confirm: boolean) {
    const ctx = io.current.ctx;
    const node = io.current.node;
    const id = session.current;
    const ready = sampleReady(
      {
        listening: begun.current && !voice.current.speaking && !busy.current,
        sample: sampleRef.current,
        preview: !!previewRef.current,
        asked: askEnd.current !== Infinity,
      },
      confirm,
    );
    if (!ctx || !node || !ready) return;
    setSample("loading");
    sampleHeard.current = false;
    try {
      const res = await fetch(url);
      if (!res.ok) throw Error();
      const data = await res.arrayBuffer();
      if (session.current !== id) return;
      const buffer = await ctx.decodeAudioData(data);
      if (session.current !== id) return;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(node);
      src.connect(ctx.destination);
      sample.current = src;
      src.onended = () => {
        if (session.current !== id || sample.current !== src) return;
        sample.current = null;
        if (sampleHeard.current) return setSample("idle");
        setSample("hearing");
        io.current.timers.push(
          window.setTimeout(() => {
            if (session.current === id && sampleRef.current === "hearing")
              setSample("idle");
          }, hearingMs),
        );
      };
      setSample("playing");
      src.start();
    } catch {
      if (session.current === id) {
        setSample("idle");
        setNote("Could not play the sample.");
      }
    }
  }

  const active = phase !== "offer" && phase !== "ended";
  const stale = !!preview && triage?.key !== preview.key;
  const canSample = (confirm: boolean) =>
    sampleReady(
      {
        listening: phase === "listening",
        sample: sampleState,
        preview: !!preview,
        asked: askDone,
      },
      confirm,
    );
  const label = {
    offer: "Ready",
    connecting: "Connecting…",
    listening: muted ? "Muted" : "Listening",
    thinking: "Thinking",
    speaking: "Speaking",
    applying: "Saving…",
    ended: "Ended",
  }[phase];
  const latest = lines.at(-1);
  return (
    <section className={styles.live} aria-label="Live agent">
      <div className={styles.liveHead}>
        <b>
          <Radio size={16} aria-hidden /> Live agent · AssemblyAI
        </b>
        <Badge
          variant="muted"
          className={cn("rounded-full font-mono", styles[phase])}
          role="status"
        >
          {label}
          {active && left > 0 ? " · " + left + " s" : ""}
        </Badge>
      </div>
      {!active && (
        <>
          <p className={styles.consent}>
            Talk naturally. Audio streams to AssemblyAI, each finished question
            goes to GPT-6 Luna automatically, and replies are spoken by
            AssemblyAI. Up to 2 minutes. Changes always need your confirmation.
            Don&apos;t say secrets.
          </p>
          <div className={styles.row}>
            <Button onClick={() => void start("mic")}>
              <Mic size={18} />{" "}
              {phase === "ended" ? "Start again" : "Start live agent"}
            </Button>
            {samples && (
              <Button variant="secondary" onClick={() => void start("sample")}>
                <Volume2 size={16} /> Try live sample
              </Button>
            )}
          </div>
          {samples && (
            <small>
              Live sample streams fixed synthetic clips. No microphone needed.
            </small>
          )}
        </>
      )}
      {(active || lines.length > 0) && (
        <ol
          ref={captions}
          className={styles.captions}
          aria-live="polite"
          aria-label="Live captions"
        >
          {lines.map((l) => (
            <li
              key={l.id}
              className={
                (l.who === "agent" ? styles.agentLine : "") +
                (l === latest ? " " + styles.latest : "")
              }
            >
              <b>{l.who === "agent" ? "Blackbox" : "You"}</b>{" "}
              <span dir="auto" className={l.final ? "" : styles.partial}>
                {l.text}
              </span>
            </li>
          ))}
          {active && !lines.length && (
            <li className={styles.partial}>
              {phase === "connecting" ? "Connecting…" : "Listening…"}
            </li>
          )}
        </ol>
      )}
      {preview && active && (
        <div
          className={styles.preview}
          role="group"
          aria-label="Proposed change"
        >
          <b>Proposed change · not saved yet</b>
          <p className={styles.change}>
            {preview.frozen.issue}: {preview.from} →{" "}
            <strong>{preview.to}</strong>
          </p>
          <p className={styles.heard}>
            <span>
              {source === "sample"
                ? "Heard · synthetic demo sample"
                : "Heard · AssemblyAI"}
            </span>{" "}
            “{preview.heard}” · Acting as{" "}
            {preview.frozen.actor?.name ?? "Unregistered"}
          </p>
          {stale && (
            <p role="alert">
              The incident changed. This preview can no longer be saved.
            </p>
          )}
          <div className={styles.row}>
            <Button
              disabled={stale || phase === "applying"}
              onClick={() => void apply(session.current, preview)}
            >
              {phase === "applying" ? "Saving…" : "Confirm change"}
            </Button>
            <Button
              variant="secondary"
              disabled={phase === "applying"}
              onClick={() => cancel(session.current, preview)}
            >
              Cancel
            </Button>
          </div>
          <small>
            {askDone
              ? "Listening for “Confirm” or “Cancel” (确认 / 取消)."
              : "Say “Confirm” or “Cancel” (确认 / 取消) after the question finishes."}
          </small>
        </div>
      )}
      {active && (
        <>
          {source === "sample" && phase !== "connecting" && (
            <div className={styles.samples}>
              {!preview &&
                liveSamples.map((s) => (
                  <Button
                    variant="outline"
                    size="sm"
                    className={sampleButton}
                    key={s.id}
                    disabled={!canSample(false)}
                    onClick={() => void playSample(s.url, false)}
                  >
                    Sample: {s.label}
                  </Button>
                ))}
              {preview && (
                <Button
                  variant="outline"
                  size="sm"
                  className={sampleButton}
                  disabled={!canSample(true) || stale}
                  onClick={() => void playSample(confirmSample, true)}
                >
                  Sample: “Confirm.”
                </Button>
              )}
            </div>
          )}
          {source === "sample" && sampleState !== "idle" && (
            <small>
              {sampleState === "hearing"
                ? "Waiting for the transcript…"
                : "Playing the sample…"}
            </small>
          )}
          <div className={styles.row}>
            {source === "mic" && (
              <Button
                variant="secondary"
                aria-pressed={muted}
                onClick={() => {
                  mutedRef.current = !muted;
                  setMuted(!muted);
                }}
              >
                {muted ? <MicOff size={16} /> : <Mic size={16} />}{" "}
                {muted ? "Unmute" : "Mute"}
              </Button>
            )}
            {phase === "speaking" && (
              <Button variant="secondary" onClick={stopSpeaking}>
                <Square size={14} fill="currentColor" /> Stop speaking
              </Button>
            )}
            <Button
              variant="soft"
              onClick={() => cleanup("Live agent ended. Nothing changed.")}
            >
              <PhoneOff size={16} /> End live agent
            </Button>
          </div>
          {!preview && (
            <div className={styles.tryList}>
              <b>Try saying</b>
              <ul>
                <li>“Assign this incident to me”</li>
                <li>“Mark this incident as resolved”</li>
                <li>“What changed in this release?”</li>
                <li>“{replayPhrase}”</li>
              </ul>
              <small>
                Speak, then pause. Talking over Blackbox stops its reply.
              </small>
            </div>
          )}
        </>
      )}
      {triage && <VoiceHints roster={triage.roster} issue={triage.issue} />}
      {note && (
        <p className={styles.liveNote} role="status">
          {note}
        </p>
      )}
    </section>
  );
}
