import { maxSeconds, pcm16, sampleRate } from "../../lib/voiceClip";

export type Sample =
  | boolean
  | "daytona"
  | "daytona-zh"
  | "claim"
  | "handoff"
  | "resolve"
  | "confirm";
// Fixed public sample clips. Triage samples are synthetic Demo Mode audio
// and run through the same capture → AssemblyAI → preview → confirm flow.
export const sampleUrl: Record<Exclude<Sample, boolean> | "question", string> =
  {
    question: "/demo/question.wav",
    daytona: "/demo/daytona.wav",
    "daytona-zh": "/demo/daytona-zh.wav",
    claim: "/demo/claim.mp3",
    handoff: "/demo/handoff.mp3",
    resolve: "/demo/resolve.mp3",
    confirm: "/demo/confirm.mp3",
  };
export type Capture = { stop: () => void; cancel: () => void };
// The sample uses a real browser audio track so it exercises the same recorder,
// decoder and provider as the microphone without requesting device access.
export function capture(
  sample: Sample,
  handlers: {
    started: () => void;
    transcribe: (pcm: ArrayBuffer) => void;
    failed: (message: string) => void;
  },
): Capture {
  let recorder: MediaRecorder | undefined;
  let stream: MediaStream | undefined;
  let context: AudioContext | undefined;
  let timer: number | undefined;
  let cancelled = false;
  function release() {
    window.clearTimeout(timer);
    stream?.getTracks().forEach((track) => track.stop());
    if (context && context.state !== "closed")
      void context.close().catch(() => {});
    context = undefined;
  }
  function stop() {
    if (recorder?.state === "recording") recorder.stop();
    release();
  }
  function cancel() {
    cancelled = true;
    stop();
  }
  function fail(message: string) {
    if (cancelled) return;
    cancel();
    handlers.failed(message);
  }
  async function start() {
    if (!window.MediaRecorder || !window.OfflineAudioContext)
      return fail(
        "Recording is unavailable here. Try a recent browser or type your question.",
      );
    let source: AudioBufferSourceNode | undefined;
    if (sample) {
      context = new AudioContext();
      await context.resume();
      if (cancelled) return;
      const res = await fetch(sampleUrl[sample === true ? "question" : sample]);
      if (!res.ok) throw Error();
      const bytes = await res.arrayBuffer();
      if (cancelled) return;
      const clip = await context.decodeAudioData(bytes);
      if (cancelled) return;
      source = context.createBufferSource();
      source.buffer = clip;
      const output = context.createMediaStreamDestination();
      source.connect(output);
      stream = output.stream;
      source.onended = () => {
        if (!cancelled) timerStopAfterTail();
      };
    } else {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      if (cancelled) {
        release();
        return;
      }
      stream.getAudioTracks()[0].onended = () =>
        fail("Microphone disconnected. Please try again.");
    }
    const chunks: Blob[] = [];
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (e) => {
      if (!cancelled && e.data.size) chunks.push(e.data);
    };
    recorder.onerror = () =>
      fail("Recording failed. Try again or type your question.");
    recorder.onstop = async () => {
      release();
      if (cancelled) return;
      try {
        const bytes = await new Blob(chunks).arrayBuffer();
        const decoded = await new OfflineAudioContext(
          1,
          1,
          sampleRate,
        ).decodeAudioData(bytes);
        if (!cancelled) handlers.transcribe(pcm16(decoded));
      } catch {
        fail(
          "Could not read the recording. Try a longer question or type it instead.",
        );
      }
    };
    recorder.start();
    handlers.started();
    timer = window.setTimeout(stop, maxSeconds * 1000);
    source?.start();
  }
  function timerStopAfterTail() {
    window.clearTimeout(timer);
    timer = window.setTimeout(stop, 180);
  }
  void start().catch(() =>
    fail(
      sample
        ? "Could not play the sample. Try the microphone or type instead."
        : "Microphone unavailable. Allow access in your browser, use the sample or type instead.",
    ),
  );
  return { stop, cancel };
}
