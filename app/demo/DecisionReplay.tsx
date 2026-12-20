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
// Functional wording for vendor-neutral surfaces (Demo evidence tabs). The
// recorded actions, files, times and outcomes stay as they are.
export const neutralText = (s: string) =>
  s
    .replace(/\bClaude Code\b/g, "The agent")
    .replace(
      /\bline Sentry later captured\b/g,
      "line the error event later hit",
    )
    .replace(/\bThe later Sentry test\b/g, "The later controlled error event")
    .replace(/\ba Sentry error\b/g, "a captured error")
    .replace(/\bSentry\b/g, "error tracking");
export default function DecisionReplay({
  neutral = false,
}: {
  neutral?: boolean;
}) {
  const [index, select] = useState(0);
  const frame = frames[index];
  const say = neutral ? neutralText : (s: string) => s;
  const last = index === frames.length - 1;
  return (
    <section
      className={neutral ? styles.player + " " + styles.flush : styles.player}
      aria-label="AI Decision Replay"
    >
      <ToggleGroup
        type="single"
        className={styles.track}
        aria-label="Entire session actions"
        {...(neutral ? { "aria-label": "Agent session actions" } : {})}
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
        <h3>{say(frame.title)}</h3>
        <p>{say(frame.detail)}</p>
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
        {neutral ? (
          <>ffelten/orbit-billing · Aug 18, 2026 · Checkpoint {checkpoint.id}</>
        ) : (
          <>
            ffelten/orbit-billing · {checkpoint.agent} · Aug 18, 2026 · Entire{" "}
            {checkpoint.id}
          </>
        )}
      </div>
    </section>
  );
}
