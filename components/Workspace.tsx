import { useEffect, useState, useRef } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import {
  ChevronDown,
  Box,
  Server,
  Calendar,
  Play,
  Square,
  Upload,
  X,
  Check,
  Link2,
  RotateCcw,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import {
  demo,
  parseEntire,
  timeline,
  reproduce,
  total,
  type Incident,
} from "@/lib/incident";
import { verificationReport } from "./Verification";
import type { Receipt } from "@/lib/replayTarget";
import { Chart, Timeline, Investigation } from "./Panels";

function download(
  d: Incident,
  verified: ReturnType<typeof reproduce> | null,
  result?: Receipt | null,
) {
  const report = [
    "# " + d.id + " — " + d.title,
    d === demo
      ? "Synthetic incident · No production data"
      : "Sentry issue snapshot · latest event",
    [d.service, d.environment, d.time, d.release].join(" · "),
    "## Timeline",
    ...timeline(d).map(
      (e) =>
        "- " +
        e.time +
        " UTC · " +
        e.title +
        " — " +
        e.summary +
        "\n  " +
        e.detail,
    ),
    "## Impact",
    d.counts.length
      ? total(d.counts) + " events in the displayed window."
      : "No volume data.",
    "## Verification",
    verified
      ? `Controlled replay of ${verified.requests} requests. ${verified.broken} failures on release, ${verified.timeoutOnly} after changing only the timeout, ${verified.fixed} after restoring retries. No production fix was deployed.`
      : result
        ? verificationReport(result)
        : "Not verified. Timing and checkpoint attribution alone do not prove causality.",
    "## Follow-up",
    d === demo
      ? "Review provider tail latency and idempotency before restoring retries."
      : result
        ? "Review the generated checks and validation rule before integrating them."
        : "Confirm the release timeline and reproduce the failing input in isolation.",
  ].join("\n\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([report], { type: "text/markdown" }),
  );
  link.download = d.id + "-postmortem.md";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

type Account = { signedIn: boolean; toggle: () => void };
export default function Workspace({ account }: { account?: Account }) {
  const [room, setRoom] = useState("");
  useEffect(() => {
    const params = new URLSearchParams(location.hash.slice(1));
    const candidate = params.get("room") || "";
    const id = /^[a-f0-9-]{36}$/.test(candidate)
      ? candidate
      : crypto.randomUUID();
    if (!candidate || candidate !== id)
      history.replaceState(null, "", "#room=" + id);
    // Keep demo replay results scoped to the URL shared by participants.
    const frame = requestAnimationFrame(() => setRoom(id));
    return () => cancelAnimationFrame(frame);
  }, []);
  const trial = useQuery(api.incidents.trial, room ? { room } : "skip");
  const settings = useQuery(api.incidents.settings);
  const team = useQuery(api.incidents.team, account?.signedIn ? {} : "skip");
  const verify = useMutation(api.incidents.verify);
  const sync = useAction(api.incidents.sync);
  const dial = useAction(api.phone.dial);
  const attach = useMutation(api.incidents.attach);
  const [live, setLive] = useState(false);
  const d = live && team?.data ? team.data : demo;
  const sample = d === demo;
  const [panel, setPanel] = useState<
    "Integrations" | "Incidents" | "Workspace" | null
  >(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<number | null>(null);
  const events = timeline(d);
  const playing = step !== null;
  useEffect(() => {
    if (step === null) return;
    const timer = setTimeout(
      () => setStep(step + 1 < events.length ? step + 1 : null),
      2200,
    );
    return () => clearTimeout(timer);
  }, [step, events.length]);
  function open(title: NonNullable<typeof panel>) {
    setMessage("");
    setPanel(title);
    dialog.current?.showModal();
  }
  function select(value: boolean) {
    setLive(value);
    setStep(null);
    dialog.current?.close();
  }
  async function handle(task: () => Promise<unknown>) {
    setBusy(true);
    setMessage("");
    try {
      await task();
    } catch (e) {
      setMessage(
        e instanceof ConvexError
          ? String(e.data)
          : e instanceof Error
            ? e.message
            : "Could not complete action.",
      );
    } finally {
      setBusy(false);
    }
  }
  const canManage = team?.admin;
  return (
    <>
      <header>
        <nav>
          <button className="brand" onClick={() => select(false)}>
            <svg viewBox="0 0 36 38" width="34" height="36" aria-hidden>
              <path
                fill="#111"
                d="M18 0 35 9 18 18 1 9ZM1 10l16.5 9v19L1 29Zm34 0-16.5 9v19L35 29Z"
              />
              <path d="m7 26 11-6 17-9v5l-17 9-11 6z" fill="#ff6714" />
            </svg>
            BLACKBOX
          </button>
          <button className="nav active" onClick={() => open("Incidents")}>
            Incidents
          </button>
          <button className="nav" onClick={() => open("Integrations")}>
            Integrations
          </button>
          <a className="public-replay" href="/demo">
            <Play size={14} fill="currentColor" />
            Public demo
          </a>
          <button className="btn workspace" onClick={() => open("Workspace")}>
            {sample ? "Demo" : "Team"} workspace <ChevronDown size={16} />
          </button>
          <button
            className="avatar"
            aria-label="Workspace settings"
            onClick={() => open("Workspace")}
          >
            {sample ? "D" : "T"}
          </button>
        </nav>
      </header>
      <main>
        <div className="crumb">
          <button onClick={() => open("Incidents")}>Incidents</button>
          <span>/</span>
          {d.id}
        </div>
        <div className="headline">
          <div className="name">
            <h1>{d.title}</h1>
            <span className={sample && trial ? "badge green" : "badge"}>
              {sample && trial ? "Patch tested" : "Investigating"}
            </span>
          </div>
          <div className="actions">
            <button
              className="btn primary"
              onClick={() => setStep(playing ? null : 0)}
            >
              {playing ? (
                <Square fill="currentColor" />
              ) : (
                <Play fill="currentColor" />
              )}
              {playing ? "Stop replay" : "Replay incident"}
            </button>
            <button
              className="btn"
              onClick={() =>
                download(
                  d,
                  sample ? (trial ?? null) : null,
                  sample ? null : team?.verification,
                )
              }
            >
              <Upload />
              Export
            </button>
          </div>
        </div>
        <div className="meta">
          <span>
            <Box />
            {d.service}
          </span>
          <span>
            <Server />
            {d.environment}
          </span>
          <span>
            <Calendar />
            {new Date(d.time).toLocaleDateString("en-US", {
              timeZone: "UTC",
              month: "short",
              day: "numeric",
              year: "numeric",
            })}{" "}
            {d.time.slice(11, 16)} UTC
          </span>
        </div>
        <div className="grid">
          <div className="left">
            <Chart data={d} step={step} />
            <Timeline key={d.id} events={events} step={step} />
          </div>
          <Investigation
            key={JSON.stringify([
              d.id,
              d.time,
              d.evidence?.checkpoint,
              d.release,
              team?.target?.key,
              sample,
              !!team,
              !!settings?.openai,
            ])}
            room={room}
            team={sample ? null : (team ?? null)}
            useModel={!!team && !!settings?.openai}
            data={d}
            trial={sample ? (trial ?? null) : null}
            voice={!!settings?.assembly && !!team}
            setup={() => open("Integrations")}
            pending={busy || trial === undefined}
            verify={() => handle(() => verify({ room, reset: !!trial }))}
          />
        </div>
        {!panel && message && <p role="alert">{message}</p>}
      </main>
      <dialog ref={dialog} onClose={() => setPanel(null)}>
        <div className="row">
          <h2>{panel}</h2>
          <button
            aria-label="Close"
            className="icon"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
        </div>
        {panel === "Incidents" ? (
          <>
            <button className="choice" onClick={() => select(false)}>
              <strong>INC-042 · {demo.title}</strong>
              <small>Demo · Synthetic checkout traffic</small>
            </button>
            {team?.data && (
              <button className="choice" onClick={() => select(true)}>
                <strong>{team.data.title}</strong>
                <small>{team.data.id} · Team</small>
              </button>
            )}
            <button className="btn" onClick={() => open("Integrations")}>
              Import from Sentry
            </button>
          </>
        ) : null}
        {panel === "Workspace" && (
          <>
            <p>
              Demo runs use synthetic Sentry and Entire records. Anyone with the
              same room link can see and reset the test result.
            </p>
            <div className="actions">
              <button
                className="btn"
                onClick={() =>
                  handle(async () => {
                    await navigator.clipboard.writeText(location.href);
                    setMessage("Demo room link copied.");
                  })
                }
              >
                <Link2 />
                Copy room link
              </button>
              <button
                className="btn"
                onClick={() => {
                  history.replaceState(
                    null,
                    "",
                    "#room=" + crypto.randomUUID(),
                  );
                  location.reload();
                }}
              >
                <RotateCcw />
                New demo
              </button>
            </div>
            <button className="choice" onClick={() => open("Integrations")}>
              Manage team integrations
            </button>
          </>
        )}
        {panel === "Integrations" && (
          <>
            <p>
              The demo uses sample data. Import one team incident at a time from
              the configured Sentry project.
            </p>
            {[
              ["Convex", settings ? "Connected" : "Connecting"],
              [
                "WorkOS",
                settings?.workos && account
                  ? team
                    ? "Team connected"
                    : "Configured"
                  : "Setup required",
              ],
              ["OpenAI", settings?.openai ? "Configured" : "Setup required"],
              ["Sentry", settings?.sentry ? "Configured" : "Setup required"],
              [
                "Entire",
                team?.data?.evidence ? "Checkpoint linked" : "Metadata import",
              ],
              [
                "AssemblyAI",
                settings?.assembly ? "Configured" : "Setup required",
              ],
            ].map(([name, status]) => (
              <div className="integration" key={name}>
                <b>{name}</b>
                <span>{status}</span>
              </div>
            ))}
            {!account || !settings?.workos ? (
              <p>
                To enable team access, follow the WorkOS setup in README.md. No
                credentials are needed for the demo.
              </p>
            ) : (
              <button className="btn" onClick={account.toggle}>
                {account.signedIn ? "Sign out" : "Sign in with WorkOS"}
              </button>
            )}
            {team === null && (
              <p>
                This session does not have access to the configured
                organization.
              </p>
            )}
            {team && !canManage && (
              <p>Only an organization admin can replace the shared incident.</p>
            )}
            {canManage && (
              <>
                {team.data && (
                  <>
                    <div className="integration">
                      <b>On-call · {team.data.id}</b>
                      <button
                        className="btn"
                        disabled={busy || !team.calling}
                        onClick={() => {
                          const incident = team.data;
                          if (
                            !incident ||
                            !confirm(
                              "Call the configured on-call engineer now about " +
                                incident.id +
                                "? Twilio charges may apply. After PIN confirmation, voice questions are recorded and sent to AssemblyAI, and OpenAI receives the transcript and incident evidence.",
                            )
                          )
                            return;
                          void handle(async () => {
                            await dial({
                              issue: incident.id,
                              eventUtc: incident.time,
                            });
                            setMessage(
                              "Twilio accepted the call. The engineer must enter their PIN to hear the incident.",
                            );
                          });
                        }}
                      >
                        Call engineer
                      </button>
                    </div>
                    {!team.calling && (
                      <p>
                        Phone calls are off. Configure Twilio and the on-call
                        number in Convex to enable them.
                      </p>
                    )}
                  </>
                )}
                <form
                  className="actions"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const issueId = String(
                      new FormData(event.currentTarget).get("id"),
                    );
                    void handle(async () => {
                      await sync({ issueId });
                      select(true);
                    });
                  }}
                >
                  <input
                    required
                    placeholder="Numeric Sentry issue ID"
                    aria-label="Sentry issue ID"
                    pattern="[0-9]+"
                    name="id"
                  />
                  <button
                    disabled={busy || !settings?.sentry}
                    className="btn primary"
                  >
                    {busy ? "Working…" : "Sync issue"}
                  </button>
                </form>
                {team?.data && (
                  <label>
                    Entire session metadata.json
                    <input
                      type="file"
                      accept=".json"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (!file) return;
                        void handle(async () => {
                          if (file.size > 1000000)
                            throw Error("Select metadata under 1 MB.");
                          const metadata = parseEntire(
                            JSON.parse(await file.text()),
                          );
                          if (
                            confirm(
                              "Share checkpoint, agent, file paths, intent and commit with your team?\n" +
                                metadata.intent,
                            )
                          ) {
                            await attach({ metadata });
                            select(true);
                          }
                        });
                      }}
                    />
                  </label>
                )}
              </>
            )}
          </>
        )}
        {message && <p role="status">{message}</p>}
        <div className="dialogFooter">
          <Check size={15} /> {sample ? "Demo workspace" : "Team workspace"}
        </div>
      </dialog>
    </>
  );
}
