"use client";
import { useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import type { FunctionReturnType } from "convex/server";
import { Inbox, LogOut, Phone, Upload } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { answer, parseEntire, timeline, type Incident } from "@/lib/incident";
import { replayPhrase } from "@/lib/voiceReplay";
import { wavBytes } from "@/lib/voiceClip";
import { downloadMarkdown } from "@/lib/demoCases";
import { teamReport } from "@/lib/teamReport";
import { verificationReport } from "@/lib/verification";
import { Luna, useDemoChat } from "@/app/demo/Luna";
import { Chart } from "./Panels";
import {
  Card,
  CaseHeader,
  EvidenceTimeline,
  ExportButton,
  SandboxCard,
  goToEvidence,
} from "./CaseKit";

type Team = NonNullable<FunctionReturnType<typeof api.incidents.team>>;
type Settings = FunctionReturnType<typeof api.incidents.settings> | undefined;
const errorText = (e: unknown, fallback: string) =>
  e instanceof ConvexError && typeof e.data === "string"
    ? e.data
    : e instanceof Error && e.message
      ? e.message
      : fallback;

// Team Mode is mounted only for a signed-in session and keyed by account, so
// demo questions, receipts and exports never carry over.
export default function TeamMode({
  settings,
  signOut,
}: {
  settings: Settings;
  signOut: () => void;
}) {
  const team = useQuery(api.incidents.team, {});
  if (team === undefined)
    return (
      <Empty title="Opening your team workspace…" body="Checking your WorkOS organization and role." />
    );
  if (team === null)
    return (
      <Empty
        title="No access to this organization"
        body="This WorkOS session is not a member of the configured organization. No team data was loaded."
        action={
          <button className="btn" onClick={signOut}>
            <LogOut /> Sign out
          </button>
        }
      />
    );
  const d = team.data;
  return (
    <>
      <div className="ws-cases" role="tablist" aria-label="Team incidents">
        {d ? (
          <button role="tab" aria-selected>
            <b>{d.title}</b>
            <small>
              {d.id} · {d.environment} · Team
            </small>
          </button>
        ) : (
          <span className="ws-cases-empty">No imported incidents</span>
        )}
      </div>
      {d ? (
        <TeamCase
          key={JSON.stringify([
            d.id,
            d.time,
            d.release,
            d.evidence?.checkpoint,
            team.target?.key,
          ])}
          team={team}
          data={d}
          settings={settings}
        />
      ) : (
        <div className="ws-empty-grid">
          <Empty
            title="No team incident yet"
            body={
              team.admin
                ? "Import an issue from your Sentry project to start. Then attach the Entire session metadata for its release."
                : "An organization admin has not imported an incident. Demo cases are not shown in Team Mode."
            }
          />
          <TeamControls team={team} settings={settings} />
        </div>
      )}
    </>
  );
}

function Empty({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: React.ReactNode;
}) {
  return (
    <section className="ws-card ws-empty" role="status">
      <Inbox size={28} />
      <h2>{title}</h2>
      <p>{body}</p>
      {action}
    </section>
  );
}

function useTeamSandbox(team: Team, d: Incident) {
  const action = useAction(api.daytona.replay);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");
  const [fresh, setFresh] = useState<number>();
  const result = team.verification ?? undefined;
  const run = result
    ? { result, cached: fresh !== result.finishedAt }
    : undefined;
  const allowed = team.admin && !!team.target && !!d.evidence;
  async function replay() {
    if (pending) return;
    if (!allowed || !d.evidence) {
      setFailure(
        team.admin
          ? "Link a matching Entire checkpoint and a supported frame first."
          : "Only an organization admin can start verification.",
      );
      return;
    }
    setPending(true);
    setFailure("");
    try {
      const response = await action({
        team: { issue: d.id, time: d.time, checkpoint: d.evidence.checkpoint },
      });
      setFresh(response.cached ? undefined : response.result.finishedAt);
      return response;
    } catch (e) {
      setFailure(errorText(e, "Could not complete verification."));
    } finally {
      setPending(false);
    }
  }
  return {
    run,
    pending,
    failure,
    replay,
    allowed,
    report: result ? "\n\n" + verificationReport(result) : "",
  };
}

function TeamCase({
  team,
  data: d,
  settings,
}: {
  team: Team;
  data: Incident;
  settings: Settings;
}) {
  const ask = useAction(api.investigate.ask);
  const transcribe = useAction(api.voice.transcribe);
  const sandbox = useTeamSandbox(team, d);
  const e = d.evidence;
  const chat = useDemoChat(
    sandbox.replay,
    false,
    {
      ask: async (question) =>
        settings?.openai
          ? ask({
              question,
              source: {
                issue: d.id,
                eventUtc: d.time,
                checkpoint: e?.checkpoint ?? "",
              },
            })
          : { text: answer(question, d, false), model: "local" },
      transcribe: (pcm) => transcribe({ audio: wavBytes(pcm) }),
    },
    {
      issue: d.id,
      briefing:
        "Sentry reported " +
        d.error +
        " in " +
        d.environment +
        ". " +
        (e
          ? "The release matches Entire checkpoint " + e.checkpoint + ". "
          : "No Entire checkpoint is linked yet. ") +
        (sandbox.allowed
          ? "To test a validation rule in Daytona, say, " + replayPhrase + "."
          : "Ask a question about the evidence."),
      samples: false,
      idle: settings?.openai
        ? "Team Q&A · OpenAI receives your question and this incident's evidence."
        : "OpenAI is not configured · Local rule-based answers.",
      active: settings?.openai
        ? "OpenAI receives this question and the selected team evidence. Omit secrets."
        : "Local lookup. Nothing leaves Convex.",
      footer: settings?.assembly
        ? "Team evidence only. Recordings you send go to AssemblyAI."
        : "AssemblyAI is not configured. Type your question instead.",
    },
  );
  const milestones = [
    ...(e
      ? [
          {
            at: e.created || undefined,
            source: "Entire",
            title: "Checkpoint " + e.checkpoint,
            detail:
              (e.intent || e.agent + " changed " + e.files.length + " files.") +
              " Commit " +
              e.commit.slice(0, 8) +
              ".",
          },
        ]
      : []),
    {
      at: d.time,
      source: "Sentry",
      title: "Latest event · " + d.error,
      detail: d.environment + " · Release " + d.release,
    },
  ];
  return (
    <>
      <CaseHeader
        issue={d.id}
        time={d.time}
        title={d.title}
        badges={[
          { label: "Team · Sentry import", tone: "gray" },
          ...(team.verification
            ? [{ label: "Verified in Daytona", tone: "green" as const }]
            : [{ label: "Investigating" }]),
        ]}
        summary={
          e
            ? "The Sentry release matches an Entire checkpoint. Review the changed files before attributing the error to the agent."
            : "This Sentry event has no linked agent change. Import Entire session metadata with a matching commit to compare evidence."
        }
        meta={{ service: d.service, environment: d.environment, release: d.release }}
        actions={
          <ExportButton
            onClick={() =>
              downloadMarkdown(
                d.id + "-postmortem.md",
                teamReport(d, team.verification, chat.turns),
              )
            }
          />
        }
      />
      <Luna chat={chat} go={goToEvidence} />
      <div className="ws-grid">
        <div className="ws-col">
          <Card id="ev-sentry" source="Sentry · latest event" title={d.error}>
            {d.fault ? (
              <p>
                <code>{d.fault.path}</code> L{d.fault.line} in{" "}
                <code>{d.fault.method}</code> · {d.fault.type}
              </p>
            ) : (
              <p className="ws-note">
                No in-app Python or TypeScript frame was imported for this
                event.
              </p>
            )}
          </Card>
          {d.counts.length > 0 && <Chart data={d} step={null} />}
          <Card
            id="ev-entire"
            source="Entire · checkpoint"
            title={e ? "Checkpoint " + e.checkpoint : "No checkpoint linked"}
          >
            {e ? (
              <>
                <p>
                  {e.agent} · Commit <code>{e.commit.slice(0, 12)}</code>
                  {e.intent ? " · " + e.intent : ""}
                </p>
                <div className="ws-files">
                  {e.files.length ? (
                    e.files.map((f) => (
                      <span key={f}>
                        <span>{f}</span>
                        {d.fault &&
                          (f === d.fault.path ||
                            d.fault.path.endsWith("/" + f) ||
                            f.endsWith("/" + d.fault.path)) && <b>Error site</b>}
                      </span>
                    ))
                  ) : (
                    <span>No files recorded</span>
                  )}
                </div>
              </>
            ) : (
              <p className="ws-note">
                Attach the Entire session metadata.json whose commit matches
                the full SHA in release <code>{d.release}</code>.
              </p>
            )}
          </Card>
          <Card source="Sentry + Entire" title="Evidence timeline">
            <EvidenceTimeline items={milestones} />
            <small className="ws-note">
              {timeline(d).length} recorded events · Event time is not a
              deployment time.
            </small>
          </Card>
        </div>
        <div className="ws-col">
          <SandboxCard
            run={sandbox.run}
            pending={sandbox.pending}
            failure={sandbox.failure}
            replay={sandbox.allowed ? sandbox.replay : undefined}
            shared={false}
            problem={team.problem}
            target={
              team.target
                ? {
                    repo: team.target.repo,
                    frame: team.target.path,
                    line: team.target.line,
                  }
                : undefined
            }
            intro={
              team.target
                ? team.admin
                  ? "GPT-6 Luna uses the public source, checkpoint file list and exception location to propose test inputs and a validation rule. Daytona runs both versions offline. Or say “" +
                    replayPhrase +
                    "” in the on-call panel."
                  : "An organization admin can start verification."
                : "Verification needs a matching Entire checkpoint and a supported Python or TypeScript frame."
            }
            note="Receipts are scoped to your organization and this incident. No deployment."
          />
          <TeamControls team={team} settings={settings} />
        </div>
      </div>
    </>
  );
}

function TeamControls({ team, settings }: { team: Team; settings: Settings }) {
  const sync = useAction(api.incidents.sync);
  const dial = useAction(api.phone.dial);
  const attach = useMutation(api.incidents.attach);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function handle(task: () => Promise<unknown>) {
    setBusy(true);
    setMessage("");
    try {
      await task();
    } catch (e) {
      setMessage(errorText(e, "Could not complete action."));
    } finally {
      setBusy(false);
    }
  }
  const d = team.data;
  return (
    <Card source="Team controls · WorkOS admin" title="Imports and on-call">
      {!team.admin ? (
        <p className="ws-note">
          Only an organization admin can import incidents, attach checkpoints
          or call the on-call engineer.
        </p>
      ) : (
        <>
          <form
            className="ws-form"
            onSubmit={(event) => {
              event.preventDefault();
              const issueId = String(
                new FormData(event.currentTarget).get("id"),
              );
              void handle(async () => {
                await sync({ issueId });
                setMessage("Imported the latest Sentry event.");
              });
            }}
          >
            <label htmlFor="sentry-id">
              {d ? "Replace with another Sentry issue" : "Import a Sentry issue"}
            </label>
            <div>
              <input
                id="sentry-id"
                required
                placeholder="Numeric Sentry issue ID"
                inputMode="numeric"
                pattern="[0-9]+"
                name="id"
              />
              <button
                disabled={busy || !settings?.sentry}
                className="btn primary"
              >
                {busy ? "Working…" : "Sync issue"}
              </button>
            </div>
            {!settings?.sentry && (
              <small>Configure Sentry on Convex to import issues.</small>
            )}
          </form>
          {d && (
            <label className="ws-upload">
              <Upload size={16} />
              <span>Attach Entire session metadata.json</span>
              <input
                type="file"
                accept=".json,application/json"
                disabled={busy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  void handle(async () => {
                    if (file.size > 1000000)
                      throw Error("Select metadata under 1 MB.");
                    const metadata = parseEntire(JSON.parse(await file.text()));
                    if (
                      confirm(
                        "Share checkpoint, agent, file paths, intent and commit with your team?\n" +
                          metadata.intent,
                      )
                    ) {
                      await attach({ metadata });
                      setMessage("Checkpoint " + metadata.checkpoint + " linked.");
                    }
                  });
                }}
              />
            </label>
          )}
          {d && (
            <div className="ws-call">
              <button
                className="btn"
                disabled={busy || !team.calling}
                onClick={() => {
                  if (
                    !confirm(
                      "Call the configured on-call engineer now about " +
                        d.id +
                        "? Twilio charges may apply. After PIN confirmation, voice questions are recorded and sent to AssemblyAI, and OpenAI receives the transcript and incident evidence.",
                    )
                  )
                    return;
                  void handle(async () => {
                    await dial({ issue: d.id, eventUtc: d.time });
                    setMessage(
                      "Twilio accepted the call. The engineer must enter their PIN to hear the incident.",
                    );
                  });
                }}
              >
                <Phone /> Call on-call engineer
              </button>
              {!team.calling && (
                <small>
                  Phone calls are off. Configure Twilio and the on-call number
                  in Convex to enable them.
                </small>
              )}
            </div>
          )}
        </>
      )}
      {message && (
        <p role="status" className="ws-note">
          {message}
        </p>
      )}
    </Card>
  );
}
