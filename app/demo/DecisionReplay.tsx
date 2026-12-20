import { useState } from "react";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
} from "lucide-react";
import { checkpoint, decisionReplay, sourceLink } from "@/lib/publicRun";
import styles from "./decision.module.css";

const { frames } = decisionReplay;

export default function DecisionReplay() {
  const [index, select] = useState(0);
  const frame = frames[index];
  const last = index === frames.length - 1;
  return (
    <section className={styles.player} aria-label="AI Decision Replay">
      <div
        className={styles.track}
        role="group"
        aria-label="Entire session actions"
      >
        {frames.map((item, i) => (
          <button
            key={item.record}
            aria-pressed={index === i}
            onClick={() => select(i)}
          >
            <span>0{i + 1}</span> {item.label}
          </button>
        ))}
      </div>
      <div aria-live="polite" aria-atomic="true" className={styles.frame}>
        <div className={styles.meta}>
          <time dateTime={frame.at}>{frame.at.slice(11, 19)} UTC</time>
          <span>
            #{frame.record} · {frame.tool}
          </span>
        </div>
        <h3>{frame.title}</h3>
        <p>{frame.detail}</p>
      </div>
      <div className={styles.controls}>
        {frame.file ? (
          <a
            href={sourceLink(frame.file) + "#" + frame.lines}
            target="_blank"
            rel="noreferrer"
          >
            {frame.file.split("/").pop()} · {frame.lines}
            <ArrowUpRight size={14} />
          </a>
        ) : (
          <span>pytest · 100%</span>
        )}
        <button
          disabled={!index}
          aria-label="Previous action"
          onClick={() => select(index - 1)}
        >
          <ChevronLeft size={18} />
        </button>
        <button onClick={() => select(last ? 0 : index + 1)}>
          {last ? (
            <>
              Replay <RotateCcw size={15} />
            </>
          ) : (
            <>
              Next action <ChevronRight size={16} />
            </>
          )}
        </button>
      </div>
      <div className={styles.credit}>
        ffelten/orbit-billing · {checkpoint.agent} · Aug 18, 2026 · Entire{" "}
        {checkpoint.id}
      </div>
    </section>
  );
}
