"use client";
import { useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { Link2, LogOut, Users } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { QueueFilters, QueueNotice, QueueRow } from "./QueueControls";
import { TriageToolbar } from "./TriageControls";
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
  ): Promise<boolean> {
    const target = room.room;
    if (!target) return false;
    setBusy(true);
    setError(null);
    try {
      await task(target);
      return true;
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
      return false;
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
    // Resets all three cases in `expected`, the room the confirmation was
    // opened for. Nothing happens if the open room has changed since.
    async reset(expected: string): Promise<"done" | "failed" | "stale"> {
      if (
        !expected ||
        latest.current.room !== expected ||
        room.room !== expected
      )
        return "stale";
      const ok = await run((target) =>
        reset({ room: target, actor: latest.current.actor }),
      );
      return ok ? "done" : "failed";
    },
  };
}
type Actions = ReturnType<typeof useDemoActions>;
// What Demo Mode shares with the workspace menu for "Reset demo". `room` is
// the room shown now; `reset` only acts on the room it is given.
export type DemoMenu = {
  room: string | null;
  ready: boolean;
  busy: boolean;
  reset: Actions["reset"];
};
export type ResetResult = Awaited<ReturnType<Actions["reset"]>>;
// Confirmation for "Reset demo" in the workspace menu. `room` is the room the
// dialog was opened for; it closes if the open room changes. Focus returns
// to the menu button, since the menu item is gone.
export function DemoResetDialog({
  room,
  menu,
  onClose,
  onResult,
  returnFocus,
}: {
  room: string | null;
  menu: DemoMenu | null;
  onClose: () => void;
  onResult: (result: ResetResult) => void;
  returnFocus: () => void;
}) {
  const open = !!room && room === menu?.room;
  return (
    <AlertDialog open={open} onOpenChange={(v) => !v && onClose()}>
      <AlertDialogContent
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          returnFocus();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>Reset demo triage?</AlertDialogTitle>
          <AlertDialogDescription>
            Reset owners and status for all three demo cases? Verification
            results and chat stay.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={!menu?.ready || menu.busy}
            onClick={() => {
              if (!room || !menu) return;
              void menu.reset(room).then(onResult);
            }}
          >
            Reset demo triage
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
// Queue filters and the invite panel for the demo sidebar. Held by the
// parent so the sidebar (desktop column or mobile sheet) can unmount freely.
export function useDemoQueue(room: Room, active: DemoCaseId) {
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
  return {
    filter,
    setFilter,
    invite,
    inviteLink,
    openInvite,
    closeInvite: () => setInvite(null),
  };
}
type Queue = ReturnType<typeof useDemoQueue>;
export function DemoQueue({
  active,
  triage,
  ready,
  room,
  actions,
  queue,
  onPick = () => {},
}: {
  active: DemoCaseId;
  triage: DemoRoomState;
  ready: boolean;
  room: Room;
  actions: Actions;
  queue: Queue;
  // Called after a case is chosen (closes the sheet on small screens).
  onPick?: () => void;
}) {
  const { filter, setFilter, invite, inviteLink } = queue;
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
  // Rendered inside the labelled queue sidebar, so no second landmark here.
  return (
    <div className="grid min-w-0 gap-2.5">
      <div className="grid min-w-0 gap-1">
        <Label
          htmlFor="dq-actor"
          className="flex items-center gap-1.5 text-[12.5px] font-semibold text-foreground/80"
        >
          <Users size={15} aria-hidden />
          Acting as
        </Label>
        <Select
          value={room.actor}
          onValueChange={(v) => {
            if (isPersona(v)) room.setActor(v);
          }}
        >
          <SelectTrigger id="dq-actor" className="h-[34px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectLabel>Demo personas</SelectLabel>
              {personas.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name} · {p.role}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
      <QueueFilters
        filter={filter}
        setFilter={setFilter}
        counts={counts}
        searchLabel="Search demo cases"
        placeholder="Search cases…"
      />
      <div
        className="grid grid-cols-[minmax(0,1fr)] gap-1"
        role="listbox"
        aria-label="Demo cases"
      >
        {visible.map((i) => {
          const c = demoCases[i.id as DemoCaseId];
          return (
            <QueueRow
              key={i.id}
              selected={i.id === active}
              title={c.title}
              status={i.status}
              meta={c.issue + " · " + c.error}
              owner={i.owner?.name ?? "Unassigned"}
              onSelect={() => {
                selectCase(i.id as DemoCaseId);
                onPick();
              }}
            />
          );
        })}
        {!visible.length && (
          <p className="text-[13px] text-muted-foreground">
            No demo cases match these filters.
          </p>
        )}
      </div>
      {sel.hidden && (
        <QueueNotice
          status
          action="Reset filters"
          onAction={() => setFilter(all)}
        >
          <b>{demoCases[active].issue}</b> is outside current filters.
        </QueueNotice>
      )}
      <Separator />
      <div className="grid min-w-0 gap-2">
        <p className="m-0 text-[12.5px] text-muted-foreground [overflow-wrap:anywhere]">
          {room.joined
            ? "Shared demo room. Anyone with the link can edit demo owners and status."
            : "Demo: switch “Acting as” to hand off a case. Same-browser tabs update live."}
          {!room.persisted &&
            " Browser storage is unavailable, so this room lasts until reload."}
          {!ready && " Connecting…"}
        </p>
        <div className="flex min-w-0 flex-wrap gap-x-3.5 gap-y-1.5">
          {room.joined && (
            <Button
              variant="link"
              size="inline"
              className="text-[13px]"
              onClick={() => {
                queue.closeInvite();
                room.leave();
              }}
            >
              <LogOut size={14} data-icon="inline-start" /> Leave room
            </Button>
          )}
          <Button
            variant="link"
            size="inline"
            className="text-[13px]"
            onClick={queue.openInvite}
            disabled={!room.room}
            aria-expanded={!!inviteLink}
            aria-controls="dq-invite"
          >
            <Link2 size={14} data-icon="inline-start" /> Invite teammate
          </Button>
        </div>
      </div>
      {inviteLink && (
        <Field
          id="dq-invite"
          className="rounded-lg border border-status-open/25 bg-brand-soft px-3 py-2.5"
        >
          <FieldLabel htmlFor="dq-invite-link" className="text-[12.5px]">
            Invite link
          </FieldLabel>
          <InputGroup className="h-[34px]">
            <InputGroupInput
              id="dq-invite-link"
              readOnly
              value={inviteLink}
              className="font-mono text-xs"
              onFocus={(e) => e.currentTarget.select()}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton onClick={queue.closeInvite}>
                Done
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
          <FieldDescription role="status">
            {invite?.copied
              ? "Copied. "
              : invite?.copied === false
                ? "Select the link and copy it. "
                : ""}
            Anyone with this link can change owners and status in this demo
            room. Demo data only.
          </FieldDescription>
        </Field>
      )}
      {actions.error && (
        <Alert variant="destructive" className="px-3 py-2 text-[13px]">
          <AlertDescription>
            {actions.error.text}{" "}
            <Button variant="link" size="inline" onClick={actions.error.retry}>
              Retry
            </Button>{" "}
            <Button variant="link" size="inline" onClick={actions.dismiss}>
              Dismiss
            </Button>
          </AlertDescription>
        </Alert>
      )}
    </div>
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
    <TriageToolbar
      label="Demo owner and status"
      status={t.status}
      owner={personaName(t.owner)}
      busy={busy}
      onStatus={(status) => actions.change(caseId, { kind: "status", status })}
      assignMe={
        t.owner !== actor
          ? () => actions.change(caseId, { kind: "owner", owner: actor })
          : undefined
      }
      unassign={
        t.owner
          ? () => actions.change(caseId, { kind: "owner", owner: "none" })
          : undefined
      }
      reassign={{
        label: "Reassign to a demo persona",
        group: "Demo personas",
        options: personas
          .filter((p) => p.id !== t.owner)
          .map((p) => ({
            id: p.id,
            name: p.name + (p.id === actor ? " (you)" : ""),
          })),
        pick: (owner) => {
          if (isPersona(owner))
            void actions.change(caseId, { kind: "owner", owner });
        },
      }}
      history={{
        summary:
          "History (" +
          t.history.length +
          ") · Demo triage, separate from Daytona verification",
        entries: [...t.history]
          .reverse()
          .slice(0, 8)
          .map((h, i) => ({
            key: String(i),
            time: changeTime(h.at),
            text: describeChange(h),
          })),
        empty: "No changes yet in this demo room.",
      }}
    />
  );
}
