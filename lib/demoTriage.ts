import { statusLabel, type Status } from "./triage";
import { clock } from "./incident";

// Demo triage for the three public cases. Fixed fictional personas, fixed
// case IDs and enum actions only: no free text, names or team data.
export const demoCaseIds = ["coupon", "period", "clock"] as const;
export type DemoCaseId = (typeof demoCaseIds)[number];
export const personas = [
  { id: "avery", name: "Avery (Demo)", role: "On-call SRE" },
  { id: "blake", name: "Blake (Demo)", role: "Billing engineer" },
  { id: "casey", name: "Casey (Demo)", role: "Frontend engineer" },
] as const;
export type Persona = (typeof personas)[number]["id"];
export const personaName = (id?: string | null) =>
  personas.find((p) => p.id === id)?.name ?? "Unassigned";
export const isPersona = (id: unknown): id is Persona =>
  personas.some((p) => p.id === id);

export type DemoChange = {
  at: number;
  by: Persona;
  kind: "owner" | "status" | "reset";
  from?: string;
  to?: string;
};
export type DemoTriage = {
  status: Status;
  owner?: Persona;
  version: number;
  updatedAt: number;
  history: DemoChange[];
};
export type DemoRoomState = Record<DemoCaseId, DemoTriage>;
// Sensible starting point: billing on-call already investigating the coupon,
// proration handed to billing, clock waiting for an owner.
const initial: Record<DemoCaseId, Pick<DemoTriage, "status" | "owner">> = {
  coupon: { status: "investigating", owner: "avery" },
  period: { status: "open", owner: "blake" },
  clock: { status: "open" },
};
export function initialRoom(versions?: Partial<Record<DemoCaseId, number>>) {
  return Object.fromEntries(
    demoCaseIds.map((id) => [
      id,
      {
        ...initial[id],
        version: versions?.[id] ?? 0,
        updatedAt: 0,
        history: [],
      },
    ]),
  ) as unknown as DemoRoomState;
}
export const historyLimit = 20;

const v4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const validRoom = (room: unknown): room is string =>
  typeof room === "string" && v4.test(room);
export function newRoom() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return [
    h.slice(0, 8),
    h.slice(8, 12),
    h.slice(12, 16),
    h.slice(16, 20),
    h.slice(20),
  ].join("-");
}

// Hash state: #case=<id>[&room=<uuid>]. Case shares omit the room; invites
// and in-room navigation keep it.
export function readRoom(hash: string) {
  const room = new URLSearchParams(hash.replace(/^#/, "")).get("room");
  return validRoom(room) ? room : null;
}
export function caseHash(id: DemoCaseId, room?: string | null) {
  return "#case=" + id + (room && validRoom(room) ? "&room=" + room : "");
}

export function describeChange(c: DemoChange) {
  const who = personaName(c.by);
  if (c.kind === "reset") return who + " reset demo triage";
  if (c.kind === "status")
    return (
      who +
      " set status " +
      statusLabel[(c.from ?? "open") as Status] +
      " → " +
      statusLabel[(c.to ?? "open") as Status]
    );
  return (
    who + " changed owner " + personaName(c.from) + " → " + personaName(c.to)
  );
}
export const changeTime = (at: number) => clock(at) + " UTC";
// Markdown for the export. Never includes the room key.
export function triageMarkdown(t: DemoTriage) {
  return [
    "## Demo triage",
    "Fictional demo personas. Status " +
      statusLabel[t.status] +
      " · Owner " +
      personaName(t.owner) +
      ". Triage status is separate from Daytona verification.",
    t.history.length
      ? t.history
          .slice()
          .reverse()
          .map(
            (c) =>
              "- " + new Date(c.at).toISOString() + " · " + describeChange(c),
          )
          .join("\n")
      : "No changes in this demo room yet.",
  ].join("\n\n");
}
