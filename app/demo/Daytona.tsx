"use client";

import { useEffect, useState } from "react";
import { ConvexHttpClient } from "convex/browser";
import { ConvexError } from "convex/values";
import type { FunctionReturnType } from "convex/server";
import { Play } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Verification, verificationReport } from "@/components/Verification";
import { examples, demoRepo } from "@/lib/replayTarget";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cardProse } from "@/components/CaseKit";

const url = process.env.NEXT_PUBLIC_CONVEX_URL;
type Result = FunctionReturnType<typeof api.daytona.replay>;

// period "clock" selects the pinned BB-CLOCK case by a fixed flag only.
export function useDaytona(active: boolean, period: boolean | "clock" = false) {
  const args = period === "clock" ? { clock: true } : { period };
  const [run, setRun] = useState<Result>();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");
  useEffect(() => {
    if (!active || !url || pending || run) return;
    let current = true;
    new ConvexHttpClient(url, { logger: false })
      .query(api.replays.latest, args)
      .then((result) => {
        if (current && result) setRun({ result, cached: true });
      })
      .catch(() => {}); // The recorded comparison also works offline.
    return () => {
      current = false;
    };
    // args is derived from period.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, pending, run, period]);

  async function replay() {
    if (pending) return;
    setPending(true);
    setFailure("");
    try {
      if (!url) throw Error();
      const response = await new ConvexHttpClient(url, {
        logger: false,
      }).action(api.daytona.replay, args);
      setRun(response);
      return response;
    } catch (e) {
      setFailure(
        e instanceof ConvexError && typeof e.data === "string"
          ? e.data
          : "Sandbox unavailable. Try again later.",
      );
    } finally {
      setPending(false);
    }
  }

  const result = run?.result;
  const report = result ? "\n\n" + verificationReport(result) : "";
  return { run, pending, failure, replay, report, period };
}

export function Daytona({
  run,
  pending,
  failure,
  replay,
  period,
}: ReturnType<typeof useDaytona>) {
  const e = period ? examples.period : examples.coupon;
  return (
    <Card
      role="region"
      aria-label="Daytona sandbox"
      className="my-5 p-[clamp(14px,2vw,20px)] [overflow-wrap:anywhere]"
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-bold tracking-[-0.035em]">
          Generate a regression test
        </h3>
        <Button disabled={pending} onClick={replay}>
          <Play
            size={14}
            fill="currentColor"
            data-icon="inline-start"
            aria-hidden
            className="text-[#ff8b4b]"
          />
          {pending ? "Verifying…" : "Run in Daytona"}
        </Button>
      </div>
      <div className={cardProse}>
        <p>
          GPT-6 Luna uses the Sentry frame and Entire checkpoint{" "}
          <code>{e.checkpoint}</code> to generate inputs and a candidate
          validation rule. Daytona compares both versions of{" "}
          <a
            href={`https://github.com/${demoRepo}/blob/${e.commit}/${e.frame}#L${e.line}`}
            target="_blank"
            rel="noreferrer"
          >
            {e.method}
          </a>{" "}
          in isolation. Nothing is deployed.
        </p>
        <div role="status">
          {pending && (
            <p>
              Checking the source, generating a test and running three inputs…
            </p>
          )}
          {failure && <p className="text-destructive">{failure}</p>}
          {run && !pending && (
            <Verification
              result={run.result}
              status={
                failure
                  ? "Previous run"
                  : run.cached
                    ? "Shared result"
                    : "New run"
              }
            />
          )}
        </div>
        <small className="bb-note mt-2.5 block">
          Results are shared for 10 minutes per incident. Only public test
          evidence is used.
        </small>
      </div>
    </Card>
  );
}
