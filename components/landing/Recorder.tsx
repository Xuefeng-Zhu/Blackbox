import styles from "./landing.module.css";

// Original isometric flight-recorder illustration, drawn as an incident
// trace: one orange path runs along the seam through four checkpoints.
// Fixed 560×480 viewBox so every label stays inside the drawing at any width.
const slope = 75 / 130;
const seamY = (x: number) =>
  x <= 280 ? 230 + (x - 150) * slope : 305 - (x - 280) * slope;
const grid = Array.from({ length: 15 }, (_, i) => -140 + i * 60);
const start = 40;
const end = 512;
// The trace follows the seam line, extended past both cube edges.
const trace = [start, 150, 280, 410, end]
  .map((x, i) => (i ? "L" : "M") + x + " " + seamY(x).toFixed(1))
  .join(" ");
// Each checkpoint sits on the trace; its leader runs to a corner label.
const checkpoints = [
  { x: 72, to: "V126" },
  { x: 214, to: "L132 420h-14" },
  { x: 346, to: "L444 404h40" },
  { x: 480, to: "V104" },
].map(({ x, to }) => {
  const y = seamY(x);
  return { x, y, leader: "M" + x + " " + y.toFixed(1) + to };
});

export default function Recorder() {
  return (
    <svg
      className={styles.recorder}
      viewBox="0 0 560 480"
      role="img"
      aria-label="Illustration: a black flight-recorder cube with an orange incident trace along its seam. Four checkpoints are labeled Sentry issue, release evidence, sandbox checks and handoff report."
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
        <marker
          id="bbArrow"
          viewBox="0 0 10 10"
          refX="6"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          markerUnits="userSpaceOnUse"
          orient="auto"
        >
          <path d="M0 0 10 5 0 10Z" fill="#ff600d" />
        </marker>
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

      {/* Incident trace along the seam */}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path
          d={trace}
          stroke="#ff600d"
          strokeWidth="2.2"
          markerEnd="url(#bbArrow)"
        />
        <path d="M150 230 280 305 410 230" stroke="#ffd9c2" strokeWidth="1.1" />
        <path
          className={styles.flow}
          d={trace}
          stroke="#fff4ec"
          strokeWidth="1.1"
          strokeDasharray="10 40"
        />
      </g>
      <g stroke="#111113" strokeWidth="1.6">
        <path d={"M" + (start - 4) + " " + (seamY(start) - 7) + "l8 14"} />
      </g>

      {/* Leader lines, checkpoints and labels */}
      <g className={styles.leaders} fill="none" stroke="#8d8a84">
        {checkpoints.map((c) => (
          <path key={c.x} d={c.leader} />
        ))}
      </g>
      <g>
        {checkpoints.map((c) => (
          <g key={c.x}>
            <circle
              cx={c.x}
              cy={c.y}
              r="6"
              fill="#faf8f5"
              stroke="#ff600d"
              strokeWidth="2"
            />
            <circle cx={c.x} cy={c.y} r="2.2" fill="#111113" />
          </g>
        ))}
      </g>
      <g className={styles.labels}>
        <text x="24" y="104">
          <tspan className={styles.num}>01 </tspan>SENTRY ISSUE
        </text>
        <text x="24" y="118" className={styles.sub}>
          EXCEPTION · FRAME
        </text>
        <text x="24" y="434">
          <tspan className={styles.num}>02 </tspan>RELEASE EVIDENCE
        </text>
        <text x="24" y="448" className={styles.sub}>
          COMMIT · AI SESSION
        </text>
        <text x="540" y="434" textAnchor="end">
          <tspan className={styles.num}>03 </tspan>SANDBOX CHECKS
        </text>
        <text x="540" y="448" textAnchor="end" className={styles.sub}>
          INCIDENT + CONTROLS
        </text>
        <text x="540" y="82" textAnchor="end">
          <tspan className={styles.num}>04 </tspan>HANDOFF REPORT
        </text>
        <text x="540" y="96" textAnchor="end" className={styles.sub}>
          OWNER · STATUS · MARKDOWN
        </text>
      </g>
    </svg>
  );
}
