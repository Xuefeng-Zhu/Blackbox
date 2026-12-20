"use client";
import { useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { ChevronDown, Link2, LogOut, RotateCcw, Users } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { demoCases, readCase } from "@/lib/demoCases";
import {
  caseHash,
  changeTime,
  demoCaseIds,
  describeChange,
  isPersona,
  newRoom,
  personaName,
  personas,
  readRoom,
  validRoom,
  type DemoCaseId,
  type DemoRoomState,
  type DemoTriage,
  type Persona,
} from "@/lib/demoTriage";
import {
  defaultFilter,
  filterQueue,
  queueCounts,
  selection,
  statusLabel,
  statuses,
  type QueueFilter,
  type QueueItem,
} from "@/lib/triage";

const roomKey = "blackbox.demoRoom";
const actorKey = "blackbox.demoActor";
// Select a case while keeping any shared room in the fragment, so the
// workspace menu, queue and browser hash stay in sync.
export function selectCase(id: DemoCaseId) {
  history.replaceState(null, "", caseHash(id, readRoom(location.hash)));
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

// Personal room from localStorage (or memory if storage is unavailable). A
// #room= fragment joins a shared room without replacing the personal one.
// "Acting as" is per tab via sessionStorage.
export function useDemoRoom() {
  const [personal, setPersonal] = useState<string | null>(null);
  const [persisted, setPersisted] = useState(true);
  const [shared, setShared] = useState<string | null>(null);
  const [actor, setActorState] = useState<Persona>("avery");
  useEffect(() => {
    const init = () => {
      let id: string | null = null;
      try {
        id = localStorage.getItem(roomKey);
        if (!validRoom(id)) {
          id = newRoom();
          localStorage.setItem(roomKey, id);
        }
      } catch {
        id = newRoom();
        setPersisted(false);
      }
      setPersonal(id);
      try {
        const saved = sessionStorage.getItem(actorKey);
        if (isPersona(saved)) setActorState(saved);
      } catch {}
      setShared(readRoom(location.hash));
    };
    const frame = requestAnimationFrame(init);
    const sync = () => setShared(readRoom(location.hash));
    window.addEventListener("hashchange", sync);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", sync);
    };
  }, []);
  return {
    room: shared ?? personal,
    joined: !!shared && shared !== personal,
    persisted,
    actor,
    setActor(a: Persona) {
      setActorState(a);
      try {
        sessionStorage.setItem(actorKey, a);
      } catch {}
    },
    leave() {
      history.replaceState(null, "", caseHash(readCase(location.hash)));
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    },
  };
}
type Room = ReturnType<typeof useDemoRoom>;

// Mutations read the latest versions, so a retry never reuses a stale one.
// A failure belongs to its room (and case): after switching, it is hidden
// and its retry does nothing.
export function useDemoActions(
  room: Room,
  triage: DemoRoomState,
  active: DemoCaseId,
) {
  const act = useMutation(api.demoTriage.act);
  const reset = useMutation(api.demoTriage.reset);
  const latest = useRef({ triage, room: room.room, active, actor: room.actor });
  useEffect(() => {
    latest.current = { triage, room: room.room, active, actor: room.actor };
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{
    text: string;
    room: string;
    caseId?: DemoCaseId;
    retry: () => void;
  } | null>(null);
  const current = (target: string, caseId?: DemoCaseId) =>
    latest.current.room === target &&
    (!caseId || latest.current.active === caseId);
  async function run(
    task: (target: string) => Promise<unknown>,
    caseId?: DemoCaseId,
  ) {
    const target = room.room;
    if (!target) return;
    setBusy(true);
    setError(null);
    try {
      await task(target);
    } catch (e) {
      setError({
        text:
          e instanceof ConvexError && typeof e.data === "string"
            ? e.data
            : "Could not save the demo change.",
        room: target,
        caseId,
        retry: () => {
          if (current(target, caseId)) void run(task, caseId);
          else setError(null);
        },
      });
    } finally {
      setBusy(false);
    }
  }
  return {
    busy,
    error:
      error &&
      error.room === room.room &&
      (!error.caseId || error.caseId === active)
        ? error
        : null,
    dismiss: () => setError(null),
    change(
      caseId: DemoCaseId,
      change:
        | { kind: "status"; status: DemoTriage["status"] }
        | { kind: "owner"; owner: Persona | "none" },
    ) {
      return run(
        (target) =>
          act({
            room: target,
            caseId,
            version: latest.current.triage[caseId].version,
            actor: latest.current.actor,
            change,
          }),
        caseId,
      );
    },
    reset: () =>
      run((target) => reset({ room: target, actor: latest.current.actor })),
  };
}
type Actions = ReturnType<typeof useDemoActions>;

export function DemoQueue({
  active,
  triage,
  ready,
  room,
  actions,
}: {
  active: DemoCaseId;
  triage: DemoRoomState;
  ready: boolean;
  room: Room;
  actions: Actions;
}) {
  const [open, setOpen] = useState(true);
  const [filter, setFilter] = useState<QueueFilter>(defaultFilter);
  // The invite panel belongs to one room and case. It closes on leave, room
  // switch or case switch, so a "Copied" note always matches the link shown.
  const [invite, setInvite] = useState<{
    room: string;
    caseId: DemoCaseId;
    copied: boolean | null;
  } | null>(null);
  if (invite && (invite.room !== room.room || invite.caseId !== active))
    setInvite(null);
  const items: QueueItem[] = demoCaseIds.map((id) => {
    const c = demoCases[id];
    const t = triage[id];
    return {
      id,
      title: c.title + " " + c.issue,
      environment: c.environment,
      error: c.error,
      time: c.time,
      status: t.status,
      owner: t.owner ? { id: t.owner, name: personaName(t.owner) } : null,
      updatedAt: t.updatedAt,
      version: t.version,
      linked: c.source === "entire",
    };
  });
  // Fixed row order: live updates never reshuffle or switch the case.
  const visible = filterQueue(items, filter, room.actor).sort(
    (a, b) =>
      demoCaseIds.indexOf(a.id as DemoCaseId) -
      demoCaseIds.indexOf(b.id as DemoCaseId),
  );
  const counts = queueCounts(items, room.actor);
  const sel = selection(items, visible, active);
  const all: QueueFilter = { search: "", status: "all", owner: "all" };
  function openInvite() {
    const target = room.room;
    if (!target) return;
    const caseId = active;
    setInvite({ room: target, caseId, copied: null });
    const link = location.origin + "/" + caseHash(caseId, target);
    const copy = navigator.clipboard?.writeText(link);
    if (!copy) return setInvite({ room: target, caseId, copied: false });
    const settle = (copied: boolean) =>
      setInvite((v) =>
        v?.room === target && v.caseId === caseId ? { ...v, copied } : v,
      );
    copy.then(
      () => settle(true),
      () => settle(false),
    );
  }
  const inviteLink =
    invite && invite.room === room.room && invite.caseId === active
      ? location.origin + "/" + caseHash(invite.caseId, invite.room)
      : null;
  const t = triage[active];
  return (
    <section className="ws-card dq" aria-label="Demo incident queue">
      <div className="dq-head">
        <button
          className="dq-toggle"
          aria-expanded={open}
          aria-controls="dq-body"
          onClick={() => setOpen(!open)}
        >
          <ChevronDown size={17} className={open ? "" : "dq-closed"} />
          <b>Incident queue</b>
          <span className="dq-count">{items.length}</span>
          {!open && (
            <span className="dq-summary">
              {demoCases[active].issue} · {statusLabel[t.status]} ·{" "}
              {personaName(t.owner)}
            </span>
          )}
        </button>
        <label className="dq-actor">
          <Users size={15} aria-hidden />
          <span>Acting as</span>
          <select
            value={room.actor}
            onChange={(e) => {
              if (isPersona(e.target.value)) room.setActor(e.target.value);
            }}
          >
            {personas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.role}
              </option>
            ))}
          </select>
        </label>
      </div>
      {open && (
        <div id="dq-body" className="dq-body">
          <div className="dq-tools">
            <input
              type="search"
              placeholder="Search cases…"
              aria-label="Search demo cases"
              value={filter.search}
              onChange={(e) => setFilter({ ...filter, search: e.target.value })}
            />
            <select
              aria-label="Filter by status"
              value={filter.status}
              onChange={(e) =>
                setFilter({
                  ...filter,
                  status: e.target.value as QueueFilter["status"],
                })
              }
            >
              <option value="active">Active ({counts.active})</option>
              <option value="all">All ({counts.all})</option>
              {statuses.map((s) => (
                <option key={s} value={s}>
                  {statusLabel[s]} ({counts[s]})
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by owner"
              value={filter.owner}
              onChange={(e) =>
                setFilter({
                  ...filter,
                  owner: e.target.value as QueueFilter["owner"],
                })
              }
            >
              <option value="all">Anyone</option>
              <option value="mine">Mine ({counts.mine})</option>
              <option value="unassigned">
                Unassigned ({counts.unassigned})
              </option>
            </select>
          </div>
          <div className="dq-rows" role="listbox" aria-label="Demo cases">
            {visible.map((i) => {
              const c = demoCases[i.id as DemoCaseId];
              return (
                <button
                  key={i.id}
                  role="option"
                  aria-selected={i.id === active}
                  onClick={() => selectCase(i.id as DemoCaseId)}
                >
                  <span className="tq-row">
                    <b>{c.title}</b>
                    <span className={"tq-status " + i.status}>
                      {statusLabel[i.status]}
                    </span>
                  </span>
                  <small>
                    {c.issue} · {c.error} · {i.owner?.name ?? "Unassigned"}
                  </small>
                </button>
              );
            })}
            {!visible.length && (
              <p className="ws-note">No demo cases match these filters.</p>
            )}
          </div>
          {sel.hidden && (
            <div className="tq-hidden" role="status">
              <span>
                <b>{demoCases[active].issue}</b> is outside current filters.
              </span>
              <button className="ws-link" onClick={() => setFilter(all)}>
                Reset filters
              </button>
            </div>
          )}
          <div className="dq-foot">
            <span className="ws-note">
              {room.joined
                ? "Shared demo room. Anyone with the link can edit demo owners and status."
                : "Demo: switch “Acting as” to hand off a case. Same-browser tabs update live."}
              {!room.persisted &&
                " Browser storage is unavailable, so this room lasts until reload."}
              {!ready && " Connecting…"}
            </span>
            <span className="dq-buttons">
              {room.joined && (
                <button
                  className="ws-link"
                  onClick={() => {
                    setInvite(null);
                    room.leave();
                  }}
                >
                  <LogOut size={14} /> Leave room
                </button>
              )}
              <button
                className="ws-link"
                onClick={openInvite}
                disabled={!room.room}
                aria-expanded={!!inviteLink}
                aria-controls="dq-invite"
              >
                <Link2 size={14} /> Invite teammate
              </button>
              <button
                className="ws-link"
                disabled={!ready || actions.busy}
                onClick={() => {
                  if (
                    confirm(
                      "Reset owners and status for all three demo cases? Verification results and chat stay.",
                    )
                  )
                    void actions.reset();
                }}
              >
                <RotateCcw size={14} /> Reset demo triage
              </button>
            </span>
          </div>
          {inviteLink && (
            <div id="dq-invite" className="dq-invite">
              <label htmlFor="dq-invite-link">Invite link</label>
              <div>
                <input
                  id="dq-invite-link"
                  readOnly
                  value={inviteLink}
                  onFocus={(e) => e.currentTarget.select()}
                />
                <button className="ws-link" onClick={() => setInvite(null)}>
                  Done
                </button>
              </div>
              <p className="ws-note" role="status">
                {invite?.copied
                  ? "Copied. "
                  : invite?.copied === false
                    ? "Select the link and copy it. "
                    : ""}
                Anyone with this link can change owners and status in this demo
                room. Demo data only.
              </p>
            </div>
          )}
        </div>
      )}
      {actions.error && (
        <p className="ws-alert dq-error" role="alert">
          {actions.error.text}{" "}
          <button className="ws-link" onClick={actions.error.retry}>
            Retry
          </button>{" "}
          <button className="ws-link" onClick={actions.dismiss}>
            Dismiss
          </button>
        </p>
      )}
    </section>
  );
}

// Owner and status controls for the selected demo case.
export function DemoTriageBar({
  caseId,
  triage: t,
  actor,
  ready,
  actions,
}: {
  caseId: DemoCaseId;
  triage: DemoTriage;
  actor: Persona;
  ready: boolean;
  actions: Actions;
}) {
  const busy = !ready || actions.busy;
  return (
    <section
      className="ws-card tq-triage dq-bar"
      aria-label="Demo owner and status"
    >
      <div className="tq-statuses" role="group" aria-label="Status">
        {statuses.map((s) => (
          <button
            key={s}
            aria-pressed={t.status === s}
            className={"tq-status " + s}
            disabled={busy || t.status === s}
            onClick={() =>
              actions.change(caseId, { kind: "status", status: s })
            }
          >
            {statusLabel[s]}
          </button>
        ))}
        {(t.status === "resolved" || t.status === "mitigated") && (
          <button
            className="btn"
            disabled={busy}
            onClick={() =>
              actions.change(caseId, { kind: "status", status: "open" })
            }
          >
            Reopen
          </button>
        )}
      </div>
      <div className="tq-owner">
        <span>
          Owner <b>{personaName(t.owner)}</b>
        </span>
        {t.owner !== actor && (
          <button
            className="btn"
            disabled={busy}
            onClick={() =>
              actions.change(caseId, { kind: "owner", owner: actor })
            }
          >
            Assign to me
          </button>
        )}
        {t.owner && (
          <button
            className="btn"
            disabled={busy}
            onClick={() =>
              actions.change(caseId, { kind: "owner", owner: "none" })
            }
          >
            Unassign
          </button>
        )}
        <select
          aria-label="Reassign to a demo persona"
          value=""
          disabled={busy}
          onChange={(e) => {
            if (isPersona(e.target.value))
              void actions.change(caseId, {
                kind: "owner",
                owner: e.target.value,
              });
          }}
        >
          <option value="">Reassign…</option>
          {personas
            .filter((p) => p.id !== t.owner)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.id === actor ? " (you)" : ""}
              </option>
            ))}
        </select>
      </div>
      <details className="tq-history">
        <summary>
          History ({t.history.length}) · Demo triage, separate from Daytona
          verification
        </summary>
        {t.history.length ? (
          <ol>
            {[...t.history]
              .reverse()
              .slice(0, 8)
              .map((h, i) => (
                <li key={i}>
                  <time>{changeTime(h.at)}</time> {describeChange(h)}
                </li>
              ))}
          </ol>
        ) : (
          <p className="ws-note">No changes yet in this demo room.</p>
        )}
      </details>
    </section>
  );
}
