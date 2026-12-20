"use client";
import { useEffect, useState } from "react";
import { ArrowUpRight, Check, CircleAlert, FileCode2 } from "lucide-react";
import { useDaytona } from "@/app/demo/Daytona";
import { Luna, useDemoChat } from "@/app/demo/Luna";
import DecisionReplay from "@/app/demo/DecisionReplay";
import {
  caseIds,
  caseReport,
  demoCases,
  downloadMarkdown,
  recordedInputs,
  sourceUrl,
  type CaseId,
} from "@/lib/demoCases";
import { demoRepo } from "@/lib/replayTarget";
import { repository } from "@/lib/publicRun";
import {
  Card,
  CaseHeader,
  EvidenceTimeline,
  ExportButton,
  SandboxCard,
  ShareButton,
  goToEvidence,
} from "./CaseKit";

function readCase(): CaseId {
  const id = new URLSearchParams(location.hash.slice(1)).get("case");
  return id === "period" ? "period" : "coupon";
}
// Demo Mode. Each case owns its chat and Daytona state, so switching never
// mixes questions, receipts or exports between incidents.
export default function DemoMode({ notify }: { notify: (s: string) => void }) {
  const [active, setActive] = useState<CaseId>("coupon");
  useEffect(() => {
    const frame = requestAnimationFrame(() => setActive(readCase()));
    const sync = () => setActive(readCase());
    window.addEventListener("hashchange", sync);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", sync);
    };
  }, []);
  const coupon = useDaytona(active === "coupon");
  const period = useDaytona(active === "period", true);
  const chats = {
    coupon: useDemoChat(coupon.replay),
    period: useDemoChat(period.replay, true),
  };
  const sandboxes = { coupon, period };
  function select(id: CaseId) {
    history.replaceState(null, "", "#case=" + id);
    setActive(id);
  }
  const c = demoCases[active];
  const sandbox = sandboxes[active];
  const chat = chats[active];
  const inputs = recordedInputs(active);
  return (
    <>
      <div className="ws-cases" role="tablist" aria-label="Demo incidents">
        {caseIds.map((id) => {
          const item = demoCases[id];
          return (
            <button
              key={id}
              role="tab"
              aria-selected={id === active}
              onClick={() => select(id)}
            >
              <b>{item.label}</b>
              <small>
                {item.issue} · {item.error} · {item.language}
              </small>
            </button>
          );
        })}
      </div>
      <div role="tabpanel" aria-label={c.label} key={active}>
        <CaseHeader
          issue={c.issue}
          time={c.time}
          title={c.question}
          badges={[
            { label: "Real Sentry + Entire", tone: "green" },
            { label: "Controlled test · 1 event", tone: "gray" },
          ]}
          summary={c.summary}
          meta={{
            service: "orbit-billing",
            environment: c.environment,
            release: c.release,
          }}
          actions={
            <>
              <ShareButton path={c.share} notify={notify} />
              <ExportButton
                onClick={() =>
                  downloadMarkdown(
                    c.issue + "-investigation.md",
                    caseReport(c, sandbox.report, chat.turns),
                  )
                }
              />
            </>
          }
        />
        <Luna chat={chat} go={goToEvidence} />
        <div className="ws-grid">
          <div className="ws-col">
            <Card
              id="ev-sentry"
              source="Sentry · latest event"
              title={c.error}
              aside={<span className="ws-count">1 event</span>}
            >
              <div className="trace">
                <div className="trace-title">
                  <span>
                    <FileCode2 size={17} />
                    {c.frame}
                  </span>
                  <a
                    href={sourceUrl(c) + "#L" + c.line}
                    target="_blank"
                    rel="noreferrer"
                  >
                    L{c.line} <ArrowUpRight size={15} />
                  </a>
                </div>
                {active === "coupon" && (
                  <pre>
                    <span>
                      <em>20</em>percent_off = _PERCENT_OFF.get(code)
                    </span>
                    <span>
                      <em>21</em>if percent_off is None:
                    </span>
                    <span>
                      <em>22</em>
                      {'    msg = f"unknown coupon code: {code!r}"'}
                    </span>
                    <span className="raised">
                      <em>23</em>
                      {"    "}raise UnknownCouponError(msg)
                    </span>
                  </pre>
                )}
                <div className="exception">
                  <CircleAlert size={18} />
                  {c.message}
                </div>
              </div>
              <p className="ws-note">
                Sentry recorded exactly one controlled event for this issue. No
                customer traffic or charges. Volume charts are omitted because
                there is no traffic to plot.
              </p>
            </Card>
            <Card
              id="ev-entire"
              source="Entire · checkpoint"
              title={"Checkpoint " + c.checkpoint}
              aside={
                c.matched && (
                  <span className="ws-match">
                    <Check size={15} /> Release matches
                  </span>
                )
              }
            >
              <p>
                {c.agent ? c.agent + " · " : ""}Commit{" "}
                <a
                  href={repository + "/commit/" + c.commit}
                  target="_blank"
                  rel="noreferrer"
                >
                  <code>{c.commit.slice(0, 12)}</code>
                </a>{" "}
                matches all 40 characters of the Sentry release. A match alone
                cannot prove the change caused the error.
              </p>
              {c.files ? (
                <div className="ws-files">
                  {c.files.map((f) => (
                    <a
                      key={f}
                      href={sourceUrl(c, f)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <FileCode2 size={15} />
                      <span>{f}</span>
                      {f === c.frame && <b>Error site</b>}
                    </a>
                  ))}
                </div>
              ) : (
                <p className="ws-note">
                  Source file <code>{c.frame}</code> at the pinned commit.
                </p>
              )}
            </Card>
            {active === "coupon" && <DecisionReplay />}
            <Card source="Sentry + Entire" title="Evidence timeline">
              <EvidenceTimeline items={c.timeline} />
            </Card>
          </div>
          <div className="ws-col">
            <SandboxCard
              run={sandbox.run}
              pending={sandbox.pending}
              failure={sandbox.failure}
              replay={sandbox.replay}
              shared
              target={{
                repo: demoRepo,
                frame: c.frame,
                line: c.line,
                href: sourceUrl(c) + "#L" + c.line,
              }}
              intro={
                <>
                  GPT-6 Luna reads the Sentry frame and Entire checkpoint{" "}
                  <code>{c.checkpoint}</code>, then proposes inputs and a
                  validation rule for <code>{c.method}</code>. Daytona runs the
                  original and candidate in an offline Python sandbox. Nothing
                  is deployed. You can also say “Reproduce the incident and
                  verify the fix” in the on-call panel.
                </>
              }
              note="Results are shared for 10 minutes per incident. Only public test evidence is used."
            />
            <Card
              id="ev-inputs"
              source={active === "coupon" ? "Recorded inputs · $12.00 order" : "Incident input"}
              title={active === "coupon" ? "Coupon comparison" : "Billing period"}
            >
              <table className="ws-inputs">
                <tbody>
                  {inputs.map((row) => (
                    <tr key={row.label} className={row.incident ? "incident" : ""}>
                      <th scope="row">
                        {active === "coupon" ? (
                          <code>{row.label}</code>
                        ) : (
                          Object.entries(row.args).map(([k, v]) => (
                            <div key={k}>
                              <code>{k}</code> {String(v)}
                            </div>
                          ))
                        )}
                      </th>
                      <td>{row.outcome}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="ws-note">
                {active === "coupon"
                  ? "Only the invalid code reached Sentry. The other two are local comparison runs at the same revision."
                  : "Identical start and end dates. Negative amounts would represent credits. No real payment took place."}
              </p>
            </Card>
          </div>
        </div>
      </div>
    </>
  );
}
