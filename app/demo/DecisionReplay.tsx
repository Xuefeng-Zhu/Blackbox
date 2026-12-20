"use client";
import { useState } from "react";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
} from "lucide-react";
import { checkpoint, decisionReplay, sourceLink } from "@/lib/publicRun";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import styles from "./decision.module.css";
const { frames } = decisionReplay;
export default function DecisionReplay() {
  const [index, select] = useState(0);
  const frame = frames[index];
  const last = index === frames.length - 1;
  return (
    <section className={styles.player} aria-label="AI Decision Replay">
      <ToggleGroup
        type="single"
        className={styles.track}
        aria-label="Entire session actions"
        value={String(index)}
        onValueChange={(v) => {
          if (v) select(Number(v));
        }}
      >
        {frames.map((item, i) => (
          <ToggleGroupItem
            key={item.record}
            value={String(i)}
            className={styles.action}
          >
            <span>0{i + 1}</span> {item.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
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
            <ArrowUpRight size={14} aria-hidden />
          </a>
        ) : (
          <span>pytest · 100%</span>
        )}
        <Button
          variant="ghost"
          size="icon"
          className={styles.control}
          disabled={!index}
          aria-label="Previous action"
          onClick={() => select(index - 1)}
        >
          <ChevronLeft className="size-[18px]" aria-hidden />
        </Button>
        <Button
          variant="ghost"
          className={styles.control}
          onClick={() => select(last ? 0 : index + 1)}
        >
          {last ? (
            <>
              Replay <RotateCcw data-icon="inline-end" aria-hidden />
            </>
          ) : (
            <>
              Next action <ChevronRight data-icon="inline-end" aria-hidden />
            </>
          )}
        </Button>
      </div>
      <div className={styles.credit}>
        ffelten/orbit-billing · {checkpoint.agent} · Aug 18, 2026 · Entire{" "}
        {checkpoint.id}
      </div>
    </section>
  );
}
