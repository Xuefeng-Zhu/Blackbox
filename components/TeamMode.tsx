"use client";
import {
  Component,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import type { FunctionReturnType } from "convex/server";
import { Inbox, LogOut, Phone, Upload } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { QueueFilters, QueueNotice, QueueRow } from "./QueueControls";
import { TriageToolbar } from "./TriageControls";
import { api } from "@/convex/_generated/api";
import { answer, parseEntire, timeline, type Incident } from "@/lib/incident";
import { replayPhrase } from "@/lib/voiceReplay";
import { wavBytes } from "@/lib/voiceClip";
import { downloadMarkdown } from "@/lib/demoCases";
import { teamReport } from "@/lib/teamReport";
import {
  defaultFilter,
  filterQueue,
  queueCounts,
  selection,
  statusLabel,
  type QueueFilter,
  type Status,
} from "@/lib/triage";
import { verificationReport } from "@/lib/verification";
import { Luna, useDemoChat } from "@/app/demo/Luna";
import { Chart } from "./Panels";
import QueueLayout from "./QueueLayout";
import VoiceHints from "./VoiceHints";
import type { VoiceTriage } from "@/lib/voiceTriage";
import {
  EvidenceCard,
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

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <Empty
        title="Team incidents could not load"
        body="Convex rejected or could not complete the request. Reload to try again. No demo data is shown in Team Mode."
        action={
          <Button variant="outline" onClick={() => location.reload()}>
            Reload
          </Button>
        }
      />
    ) : (
      this.props.children
    );
  }
}

// Team Mode is mounted only for a signed-in session and keyed by account, so
// demo questions, receipts and exports never carry over.
export default function TeamMode(props: {
  settings: Settings;
  signOut: () => void;
}) {
  return (
    <Boundary>
      <TeamQueue {...props} />
    </Boundary>
  );
}

function TeamQueue({
  settings,
  signOut,
}: {
  settings: Settings;
  signOut: () => void;
}) {
  const join = useMutation(api.incidents.join);
  const queue = useQuery(api.incidents.queue, {});
  // Register this teammate from the verified WorkOS identity, but only once
  // the queue confirms org membership. The ref keeps it to a single call per
  // mount, including Strict Mode's repeated effects.
  const authorized = !!queue;
  const joined = useRef<Promise<unknown> | null>(null);
  const [registration, setRegistration] = useState<"ok" | "failed" | null>(
    null,
  );
  const register = useCallback(() => {
    const call = join({});
    joined.current = call;
    call.then(
      () => joined.current === call && setRegistration("ok"),
      () => joined.current === call && setRegistration("failed"),
    );
  }, [join]);
  useEffect(() => {
    if (authorized && !joined.current) register();
  }, [authorized, register]);
  const members = useQuery(api.incidents.members, {});
  // Each viewer keeps their own selection; it survives live updates.
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState<QueueFilter>(defaultFilter);
  const items = queue?.items ?? [];
  const me = members?.find((m) => m.me)?.id ?? null;
  const visible = filterQueue(items, filter, me);
  const counts = queueCounts(items, me);
  const sel = selection(items, visible, selected);
  // Pin the first choice once. Live reordering, other members' updates or
  // filters never switch the open incident.
  if (selected === null && sel.initial) setSelected(sel.initial);
  const current = sel.current ?? (selected === null ? sel.initial : null);
  const all: QueueFilter = { search: "", status: "all", owner: "all" };
  const filtered =
    filter.search !== "" || filter.status !== "all" || filter.owner !== "all";
  const team = useQuery(
    api.incidents.team,
    !queue ? "skip" : current ? { issue: current } : items.length ? "skip" : {},
  );
  if (queue === undefined)
    return (
      <Empty
        title="Opening your team workspace…"
        body="Checking your WorkOS organization and loading the incident queue."
      />
    );
  if (queue === null)
    return (
      <Empty
        title="No access to this organization"
        body="This WorkOS session is not a member of the configured organization. No team data was loaded."
        action={
          <Button variant="outline" onClick={signOut}>
            <LogOut data-icon="inline-start" aria-hidden /> Sign out
          </Button>
        }
      />
    );
  const d = team?.data;
  return (
    // Live queue in the left sidebar (drawer on small screens). The pinned
    // selection and the detail stay mounted when the sidebar collapses.
    <QueueLayout
      label="Team incidents"
      count={items.length}
      sidebar={(pick) => (
        // Inside the labelled sidebar, so this needs no landmark of its own.
        <div className="grid min-w-0 gap-2.5">
          {registration === "failed" && (
            <p className="m-0 text-[12.5px] text-brand-ink" role="status">
              Teammate registration failed, so you can&apos;t be assigned yet.{" "}
              <Button
                variant="link"
                size="inline"
                className="text-[12.5px]"
                onClick={() => {
                  setRegistration(null);
                  register();
                }}
              >
                Retry
              </Button>
            </p>
          )}
          <QueueFilters
            filter={filter}
            setFilter={setFilter}
            counts={counts}
            searchLabel="Search incidents"
            placeholder="Search ID, title, owner…"
            allStatuses="All statuses"
          />
          {sel.hidden ? (
            <QueueNotice
              status
              action="Show all"
              onAction={() => setFilter(all)}
            >
              <b>{current}</b> is outside current filters.
            </QueueNotice>
          ) : (
            filtered && (
              <QueueNotice action="Show all" onAction={() => setFilter(all)}>
                Showing {visible.length} of {items.length}
              </QueueNotice>
            )
          )}
          <div
            className="grid grid-cols-[minmax(0,1fr)] gap-1"
            role="listbox"
            aria-label="Incidents"
          >
            {visible.map((i) => (
              <QueueRow
                key={i.id}
                selected={i.id === current}
                title={i.title}
                status={i.status}
                meta={i.id + " · " + i.environment}
                owner={i.owner ? i.owner.name : "Unassigned"}
                onSelect={() => {
                  setSelected(i.id);
                  pick();
                }}
              />
            ))}
            {!items.length && (
              <p className="bb-note">No imported incidents yet.</p>
            )}
            {!!items.length && !visible.length && (
              <p className="bb-note">No incidents match these filters.</p>
            )}
          </div>
        </div>
      )}
    >
      <div className="min-w-0">
        {sel.missing ? (
          <Empty
            title="Incident no longer available"
            body="The incident you had open is no longer in this team's queue."
            action={
              <Button
                variant="outline"
                onClick={() => setSelected(sel.initial)}
                disabled={!sel.initial}
              >
                Open the first incident
              </Button>
            }
          />
        ) : team === undefined ? (
          <Empty
            title="Loading incident…"
            body="Reading the selected incident."
          />
        ) : team === null ? (
          <Empty
            title="No access"
            body="This session can no longer read team incidents."
          />
        ) : d ? (
          <>
            {/* Keyed so an error from the previous incident never shows here. */}
            <TriageBar key={d.id} team={team} members={members ?? []} />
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
              onSynced={setSelected}
              members={members ?? []}
            />
          </>
        ) : (
          <div className="ws-grid">
            <Empty
              title="No team incident yet"
              body={
                team.admin
                  ? "Import an issue from your Sentry project to start. Then attach the Entire session metadata for its release."
                  : "An organization admin has not imported an incident. Demo cases are not shown in Team Mode."
              }
            />
            <TeamControls
              team={team}
              settings={settings}
              onSynced={setSelected}
            />
          </div>
        )}
      </div>
    </QueueLayout>
  );
}

type Members = NonNullable<FunctionReturnType<typeof api.incidents.members>>;
function TriageBar({ team, members }: { team: Team; members: Members }) {
  const assign = useMutation(api.incidents.assign);
  const setStatus = useMutation(api.incidents.setStatus);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const t = team.triage;
  const d = team.data;
  if (!t || !d) return null;
  const triage = t;
  async function run(task: () => Promise<unknown>) {
    setBusy(true);
    setMessage("");
    try {
      await task();
    } catch (e) {
      setMessage(errorText(e, "Could not update the incident."));
    } finally {
      setBusy(false);
    }
  }
  const base = { issue: d.id, version: triage.version };
  const mine = !!team.me && triage.owner?.id === team.me;
  return (
    <TriageToolbar
      label="Owner and status"
      status={triage.status}
      owner={triage.owner?.name ?? "Unassigned"}
      busy={busy}
      onStatus={(status) => run(() => setStatus({ ...base, status }))}
      assignMe={
        !mine ? () => run(() => assign({ ...base, owner: "me" })) : undefined
      }
      unassign={
        triage.owner
          ? () => run(() => assign({ ...base, owner: "none" }))
          : undefined
      }
      reassign={{
        label: "Reassign to a teammate",
        group: "Teammates",
        disabled: members.length < 2,
        options: members
          .filter((m) => m.id !== triage.owner?.id)
          .map((m) => ({ id: m.id, name: m.name + (m.me ? " (you)" : "") })),
        pick: (id) => {
          const owner = members.find((m) => m.id === id)?.id;
          if (owner) void run(() => assign({ ...base, owner }));
        },
      }}
      history={
        triage.history.length > 0
          ? {
              summary: "History (" + triage.history.length + ")",
              entries: [...triage.history].reverse().map((h, i) => ({
                key: String(i),
                time:
                  new Date(h.at).toISOString().slice(0, 16).replace("T", " ") +
                  " UTC",
                text:
                  h.by +
                  " " +
                  (h.kind === "status"
                    ? "set status " +
                      statusLabel[(h.to ?? "open") as Status] +
                      " (was " +
                      statusLabel[(h.from ?? "open") as Status] +
                      ")"
                    : h.to
                      ? "assigned " +
                        h.to +
                        (h.from ? " (was " + h.from + ")" : "")
                      : "unassigned " + (h.from ?? "")),
              })),
            }
          : null
      }
    >
      {message && (
        <p className="basis-full text-[13.5px] text-destructive" role="alert">
          {message}
        </p>
      )}
    </TriageToolbar>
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
    <Card
      className="mt-6 grid justify-items-start gap-2 p-7 first:mt-0 max-[650px]:p-5"
      role="status"
    >
      <Inbox size={28} className="text-brand" aria-hidden />
      <h2 className="bb-h2 text-[19px]">{title}</h2>
      <p className="mb-1.5 text-foreground/80">{body}</p>
      {action}
    </Card>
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
  onSynced,
  members,
}: {
  team: Team;
  data: Incident;
  settings: Settings;
  onSynced: (issue: string) => void;
  members: Members;
}) {
  // Voice triage for this incident, using the same versioned mutations and
  // permissions as the manual controls. Bound at recording time.
  const assign = useMutation(api.incidents.assign);
  const setStatus = useMutation(api.incidents.setStatus);
  const roster = members.map((m) => ({ id: m.id as string, name: m.name }));
  const tri = team.triage;
  // The key includes the roster so numbered choices stay consistent; a
  // roster change invalidates a pending preview.
  const voice: VoiceTriage | null = tri
    ? {
        mode: "team",
        issue: d.id,
        key: JSON.stringify([
          "team",
          d.id,
          d.time,
          tri.version,
          team.me,
          roster.map((r) => r.id + ":" + r.name),
        ]),
        roster,
        actor: roster.find((r) => r.id === team.me) ?? null,
        status: tri.status,
        owner: tri.owner ? { id: tri.owner.id, name: tri.owner.name } : null,
        samples: false,
        bind: () => {
          const issue = d.id;
          const version = tri.version;
          return (change) =>
            change.kind === "status"
              ? setStatus({ issue, version, status: change.status })
              : assign({
                  issue,
                  version,
                  owner: change.owner as Members[number]["id"] | "me" | "none",
                });
        },
      }
    : null;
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
          {
            label: statusLabel[team.triage?.status ?? "open"],
            tone: team.triage?.status === "resolved" ? "green" : undefined,
          },
          ...(team.verification
            ? [{ label: "Verified in Daytona", tone: "green" as const }]
            : []),
        ]}
        summary={
          e
            ? "The Sentry release matches an Entire checkpoint. Review the changed files before attributing the error to the agent."
            : "This Sentry event has no linked agent change. Import Entire session metadata with a matching commit to compare evidence."
        }
        meta={{
          service: d.service,
          environment: d.environment,
          release: d.release,
        }}
        actions={
          <ExportButton
            onClick={() =>
              downloadMarkdown(
                d.id + "-postmortem.md",
                teamReport(d, team.verification, chat.turns, team.triage),
              )
            }
          />
        }
      />
      <Luna chat={chat} go={goToEvidence} triage={voice} />
      <VoiceHints issue={d.id} roster={roster} />
      <div className="ws-grid">
        <div className="ws-col">
          <EvidenceCard
            id="ev-sentry"
            source="Sentry · latest event"
            title={d.error}
          >
            {d.fault ? (
              <p>
                <code>{d.fault.path}</code> L{d.fault.line} in{" "}
                <code>{d.fault.method}</code> · {d.fault.type}
              </p>
            ) : (
              <p className="bb-note">
                No in-app Python or TypeScript frame was imported for this
                event.
              </p>
            )}
          </EvidenceCard>
          {d.counts.length > 0 && <Chart data={d} step={null} />}
          <EvidenceCard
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
                <div className="bb-files">
                  {e.files.length ? (
                    e.files.map((f) => (
                      <span key={f}>
                        <span>{f}</span>
                        {d.fault &&
                          (f === d.fault.path ||
                            d.fault.path.endsWith("/" + f) ||
                            f.endsWith("/" + d.fault.path)) && (
                            <Badge variant="brand">Error site</Badge>
                          )}
                      </span>
                    ))
                  ) : (
                    <span>No files recorded</span>
                  )}
                </div>
              </>
            ) : (
              <p className="bb-note">
                Attach the Entire session metadata.json whose commit matches the
                full SHA in release <code>{d.release}</code>.
              </p>
            )}
          </EvidenceCard>
          <EvidenceCard source="Sentry + Entire" title="Evidence timeline">
            <EvidenceTimeline items={milestones} />
            <small className="bb-note mt-3 block">
              {timeline(d).length} recorded events · Event time is not a
              deployment time.
            </small>
          </EvidenceCard>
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
          <TeamControls team={team} settings={settings} onSynced={onSynced} />
        </div>
      </div>
    </>
  );
}

type Metadata = ReturnType<typeof parseEntire>;
function TeamControls({
  team,
  settings,
  onSynced,
}: {
  team: Team;
  settings: Settings;
  onSynced: (issue: string) => void;
}) {
  const sync = useAction(api.incidents.sync);
  const dial = useAction(api.phone.dial);
  const attach = useMutation(api.incidents.attach);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  // Parsed metadata waiting for the admin to confirm sharing it.
  const [sharing, setSharing] = useState<{
    metadata: Metadata;
    issue: string;
  } | null>(null);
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
    <EvidenceCard
      source="Team controls · WorkOS admin"
      title="Imports and on-call"
    >
      {!team.admin ? (
        <p className="bb-note">
          Only an organization admin can import incidents, attach checkpoints or
          call the on-call engineer.
        </p>
      ) : (
        <FieldGroup className="mt-3.5 gap-4">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const issueId = String(
                new FormData(event.currentTarget).get("id"),
              );
              void handle(async () => {
                const issue = await sync({ issueId });
                // Select the imported incident for this viewer.
                if (typeof issue === "string") onSynced(issue);
                setMessage("Imported the latest Sentry event.");
              });
            }}
          >
            <Field>
              <FieldLabel htmlFor="sentry-id" className="text-sm">
                Import or refresh a Sentry issue
              </FieldLabel>
              <div className="flex gap-2 max-[385px]:flex-col">
                <Input
                  id="sentry-id"
                  required
                  placeholder="Numeric Sentry issue ID"
                  inputMode="numeric"
                  pattern="[0-9]+"
                  name="id"
                  className="h-10 flex-1"
                />
                <Button type="submit" disabled={busy || !settings?.sentry}>
                  {busy ? "Working…" : "Sync issue"}
                </Button>
              </div>
              {!settings?.sentry && (
                <FieldDescription>
                  Configure Sentry on Convex to import issues.
                </FieldDescription>
              )}
            </Field>
          </form>
          {d && (
            <Field>
              <FieldLabel htmlFor="entire-metadata" className="text-sm">
                <Upload size={16} aria-hidden />
                Attach Entire session metadata.json
              </FieldLabel>
              <Input
                id="entire-metadata"
                type="file"
                accept=".json,application/json"
                disabled={busy}
                className="h-10 cursor-pointer py-2 file:mr-3 file:cursor-pointer"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  const issue = d.id;
                  void handle(async () => {
                    if (file.size > 1000000)
                      throw Error("Select metadata under 1 MB.");
                    const metadata = parseEntire(JSON.parse(await file.text()));
                    // Nothing is shared until the admin confirms.
                    setSharing({ metadata, issue });
                  });
                }}
              />
            </Field>
          )}
          {d && (
            <>
              <Separator />
              <Field className="items-start">
                <Button
                  variant="outline"
                  className="w-fit"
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
                  <Phone data-icon="inline-start" aria-hidden /> Call on-call
                  engineer
                </Button>
                {!team.calling && (
                  <FieldDescription>
                    Phone calls are off. Configure Twilio and the on-call number
                    in Convex to enable them.
                  </FieldDescription>
                )}
              </Field>
            </>
          )}
        </FieldGroup>
      )}
      <AlertDialog
        open={!!sharing}
        onOpenChange={(open) => {
          if (!open) setSharing(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Share this checkpoint with your team?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Share checkpoint, agent, file paths, intent and commit with your
              team?
            </AlertDialogDescription>
          </AlertDialogHeader>
          {sharing && (
            <p className="rounded-lg bg-muted p-3 text-sm [overflow-wrap:anywhere]">
              <code>{sharing.metadata.checkpoint}</code>
              {sharing.metadata.intent ? " · " + sharing.metadata.intent : ""}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const pending = sharing;
                setSharing(null);
                if (!pending) return;
                void handle(async () => {
                  await attach(pending);
                  setMessage(
                    "Checkpoint " + pending.metadata.checkpoint + " linked.",
                  );
                });
              }}
            >
              Share checkpoint
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {message && (
        <p role="status" className="bb-note">
          {message}
        </p>
      )}
    </EvidenceCard>
  );
}
