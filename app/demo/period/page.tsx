"use client";
import Link from "next/link";
import { ArrowLeft, Download } from "lucide-react";
import { useDaytona, Daytona } from "../Daytona";
import { useDemoChat, Luna } from "../Luna";
import { examples } from "@/lib/replayTarget";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
      <header className="replay-header">
        <nav aria-label="Demo" className="replay-bar">
          <Link href="/" className="replay-brand">
            <span aria-hidden /> BLACKBOX
          </Link>
          <span className="demo-tag">Public demo</span>
          <Button asChild variant="ghost" size="sm" className="work-link">
            <Link href="/demo">
              <ArrowLeft data-icon="inline-start" aria-hidden />
              Coupon incident
            </Link>
          </Button>
        </nav>
      </header>
      <main className="replay-main">
        <title>Blackbox · Subscription proration</title>
        <div className="case-id">
          <span />
          {e.issue} <b>/</b> DEC 20, 2026
        </div>
        <div className="case-title">
          <h1>Why did proration fail?</h1>
          <Button
            variant="outline"
            onClick={download}
            disabled={!sandbox.run || sandbox.pending}
          >
            <Download data-icon="inline-start" aria-hidden />
            Export
          </Button>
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
          <aside aria-label="Evidence">
            <div className="rail-title">Sentry</div>
            <p className="rail-fact">
              {e.error} · {e.environment}
            </p>
            <p className="rail-note">
              {e.time.slice(11, 19)} UTC
              <br />
              {e.frame} · L{e.line}
            </p>
            <div className="rail-title">Entire checkpoint</div>
            <p className="rail-fact">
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
          <Card
            role="region"
            aria-label="Daytona verification"
            className="case-panel"
          >
            <div className="step-body">
              <div className="stage-label">Sentry exception · Line 33</div>
              <h2 className="step-title">ValueError</h2>
              <p className="rail-fact">
                period_end must be at least one whole day after period_start
              </p>
              <Daytona {...sandbox} />
              <p className="small">
                The original function uses whole days and integer cents.
                Negative amounts represent credits. No real payment took place.
              </p>
            </div>
          </Card>
        </div>
      </main>
    </div>
  );
}
