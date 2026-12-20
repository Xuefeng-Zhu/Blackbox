import waveform from "@/app/demo/waveform.json";
import styles from "./landing.module.css";

// Original isometric flight-recorder illustration. Fixed 560×480 viewBox so
// every label stays inside the drawing at any width.
const slope = 75 / 130;
const seamY = (x: number) =>
  x <= 280 ? 230 + (x - 150) * slope : 305 - (x - 280) * slope;
const count = 56;
// Heights sampled from the recorded question clip's waveform.
const bars = Array.from({ length: count }, (_, i) => {
  const x = 44 + (i * (516 - 44)) / (count - 1);
  const v = waveform[Math.round((i / (count - 1)) * (waveform.length - 1))];
  const onCube = x > 152 && x < 408;
  const edge = Math.min(i, count - 1 - i) / 8;
  return {
    x,
    y: seamY(x),
    h: (onCube ? 10 : 6) + (v / 100) * (onCube ? 46 : 30),
    fade: onCube ? 1 : Math.min(1, 0.25 + edge * 0.6),
  };
});
const grid = Array.from({ length: 15 }, (_, i) => -140 + i * 60);

export default function Recorder({
  playing,
  progress,
}: {
  playing: boolean;
  progress: number;
}) {
  return (
    <svg
      className={styles.recorder + (playing ? " " + styles.playing : "")}
      viewBox="0 0 560 480"
      role="img"
      aria-label="Illustration: a black flight-recorder cube with an orange seam and a sound waveform running through it, labeled Sentry event, voice, code evidence and sandbox."
    >
      <defs>
        <linearGradient id="bbTop" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3b3b41" />
          <stop offset="1" stopColor="#1c1c20" />
        </linearGradient>
        <linearGradient id="bbLeft" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1d1d21" />
          <stop offset="1" stopColor="#0f0f11" />
        </linearGradient>
        <linearGradient id="bbRight" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0d0d0f" />
          <stop offset="1" stopColor="#050506" />
        </linearGradient>
        <radialGradient id="bbFade" cx="0.5" cy="0.5" r="0.55">
          <stop offset="0.35" stopColor="#fff" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <mask id="bbGridMask">
          <rect width="560" height="480" fill="url(#bbFade)" />
        </mask>
        <filter id="bbBlur" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="14" />
        </filter>
        <filter id="bbGlow" x="-20%" y="-200%" width="140%" height="500%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
      </defs>

      {/* Technical drawing grid and registration marks */}
      <g mask="url(#bbGridMask)" stroke="#e6dfd5" strokeWidth="0.8">
        {grid.map((o) => (
          <line key={"a" + o} x1={o} y1="0" x2={o + 480 / slope} y2="480" />
        ))}
        {grid.map((o) => (
          <line
            key={"b" + o}
            x1={o + 300}
            y1="0"
            x2={o + 300 - 480 / slope}
            y2="480"
          />
        ))}
      </g>
      <g stroke="#bfb7ab" strokeWidth="1" fill="none">
        <path d="M8 22V8h14M538 8h14v14M552 458v14h-14M22 472H8v-14" />
        <circle cx="500" cy="300" r="6" />
        <path d="M490 300h20M500 290v20" />
      </g>

      {/* Cast shadow */}
      <polygon
        points="190,266 320,341 450,341 320,416 190,341"
        fill="#2a1a0c"
        opacity="0.16"
        filter="url(#bbBlur)"
      />

      {/* Cube faces */}
      <polygon points="280,92 410,167 280,242 150,167" fill="url(#bbTop)" />
      <polygon points="150,167 280,242 280,392 150,317" fill="url(#bbLeft)" />
      <polygon points="280,242 410,167 410,317 280,392" fill="url(#bbRight)" />
      <polygon
        points="280,112 375,167 280,222 185,167"
        fill="none"
        stroke="#4c4c53"
        strokeWidth="0.8"
      />
      <g stroke="#5a5a61" strokeWidth="1" fill="none">
        <path d="M150 167 280 242 410 167" />
        <path d="M280 242v150" stroke="#2e2e33" />
      </g>
      <g fill="#2b2b30">
        <circle cx="166" cy="190" r="2.2" />
        <circle cx="264" cy="372" r="2.2" />
        <circle cx="296" cy="372" r="2.2" />
        <circle cx="394" cy="190" r="2.2" />
      </g>
      <text className={styles.plate} transform="matrix(1 -0.577 0 1 296 352)">
        BLACKBOX · REC-01
      </text>

      {/* Illuminated seam */}
      <g fill="#ff600d">
        <path
          d="M150 226 280 301 410 226v8L280 309 150 234Z"
          filter="url(#bbGlow)"
          opacity="0.75"
        />
        <path d="M150 227 280 302 410 227v6L280 308 150 233Z" />
      </g>

      {/* Sound waveform running through the seam */}
      <g className={styles.wave} stroke="#ff600d" strokeLinecap="round">
        {bars.map((b, i) => {
          const played = progress > 0 && i / (count - 1) <= progress;
          return (
            <line
              key={i}
              className={styles.pulse}
              style={{ animationDelay: (i % 9) * -0.13 + "s" }}
              x1={b.x}
              x2={b.x}
              y1={b.y - b.h / 2}
              y2={b.y + b.h / 2}
              strokeWidth={b.fade === 1 ? 2.6 : 2}
              opacity={b.fade * (progress > 0 && !played ? 0.4 : 0.95)}
            />
          );
        })}
      </g>

      {/* Leader lines and micro labels */}
      <g className={styles.leaders} fill="none">
        <path d="M306 140 404 82h48" stroke="#ff600d" />
        <path d="M64 172v-46" stroke="#8d8a84" />
        <path d="M206 350 132 420h-14" stroke="#8d8a84" />
        <path d="M366 330 444 404h40" stroke="#ff600d" />
      </g>
      <g fill="#ff600d">
        <circle cx="306" cy="140" r="3" />
        <circle cx="366" cy="330" r="3" />
      </g>
      <g fill="#111113">
        <circle cx="64" cy="172" r="3" />
        <circle cx="206" cy="350" r="3" />
      </g>
      <g className={styles.labels}>
        <text x="540" y="78" textAnchor="end">
          SENTRY EVENT
        </text>
        <text x="540" y="92" textAnchor="end" className={styles.sub}>
          FRAME · RELEASE
        </text>
        <text x="24" y="104">
          VOICE
        </text>
        <text x="24" y="118" className={styles.sub}>
          ASSEMBLYAI
        </text>
        <text x="24" y="434">
          CODE EVIDENCE
        </text>
        <text x="24" y="448" className={styles.sub}>
          ENTIRE CHECKPOINT
        </text>
        <text x="540" y="434" textAnchor="end">
          SANDBOX
        </text>
        <text x="540" y="448" textAnchor="end" className={styles.sub}>
          DAYTONA · OFFLINE
        </text>
      </g>
    </svg>
  );
}
