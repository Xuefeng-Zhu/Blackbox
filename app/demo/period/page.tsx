"use client";
import Link from "next/link";
import { ArrowLeft, Download } from "lucide-react";
import { useDaytona, Daytona } from "../Daytona";
import { useDemoChat, Luna } from "../Luna";
import { examples } from "@/lib/replayTarget";
import "../demo.css";

const e = examples.period;
export default function Period() {
  const sandbox = useDaytona(true, true);
  const chat = useDemoChat(sandbox.replay, true);
  function download() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(
        ["# Subscription billing\n", e.time, " · ", e.release, sandbox.report],
        { type: "text/markdown" },
      ),
    );
    a.download = e.issue + "-verification.md";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <div className="replay">
      <header>
        <nav>
          <Link href="/" className="brand">
            <span aria-hidden /> BLACKBOX
          </Link>
          <span className="demo-tag">Public demo</span>
          <Link href="/demo" className="work-link">
            <ArrowLeft size={16} />
            Coupon incident
          </Link>
        </nav>
      </header>
      <main>
        <title>Blackbox · Subscription proration</title>
        <div className="case-id">
          <span />
          {e.issue} <b>/</b> DEC 20, 2026
        </div>
        <div className="case-title">
          <h1>Why did proration fail?</h1>
          <button
            className="btn"
            onClick={download}
            disabled={!sandbox.run || sandbox.pending}
          >
            <Download size={16} />
            Export
          </button>
        </div>
        <p className="intro">
          A controlled subscription change used identical start and end dates.
          Can we reject it before calculating a charge?
        </p>
        <Luna
          chat={chat}
          go={() =>
            document
              .getElementById("period-proof")
              ?.scrollIntoView({ behavior: "smooth" })
          }
        />
        <div className="desk" id="period-proof">
          <aside>
            <div className="rail-title">Sentry</div>
            <p>
              {e.error} · {e.environment}
            </p>
            <p className="rail-note">
              {e.time.slice(11, 19)} UTC
              <br />
              {e.frame} · L{e.line}
            </p>
            <div className="rail-title">Entire checkpoint</div>
            <p>
              <code>{e.checkpoint}</code> · Claude Code
            </p>
            <p className="rail-note">
              The release matches commit{" "}
              <a
                href={
                  "https://github.com/ffelten/orbit-billing/commit/" + e.commit
                }
              >
                {e.commit.slice(0, 8)}
              </a>
              . A match alone cannot prove a regression.
            </p>
          </aside>
          <section className="case-panel">
            <div className="step-body">
              <div className="stage-label">Sentry exception · Line 33</div>
              <h2>ValueError</h2>
              <p>
                period_end must be at least one whole day after period_start
              </p>
              <Daytona {...sandbox} />
              <p className="small">
                The original function uses whole days and integer cents.
                Negative amounts represent credits. No real payment took place.
              </p>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
