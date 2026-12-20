// Team triage helpers shared by Convex and the Team Mode UI.
export const statuses = [
  "open",
  "investigating",
  "mitigated",
  "resolved",
] as const;
export type Status = (typeof statuses)[number];
export const statusLabel: Record<Status, string> = {
  open: "Open",
  investigating: "Investigating",
  mitigated: "Mitigated",
  resolved: "Resolved",
};
type Claims = {
  subject: string;
  name?: string;
  givenName?: string;
  familyName?: string;
  nickname?: string;
};
// Display names only. Never an email, phone number, URL or raw subject.
export function safeName(identity: Claims) {
  const candidates = [
    identity.name,
    [identity.givenName, identity.familyName].filter(Boolean).join(" "),
    identity.nickname,
  ];
  for (const raw of candidates) {
    const name = (raw ?? "")
      .normalize("NFKC")
      .replace(/[\u0000-\u001f\u007f]/g, " ")
      .replace(/[<>]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 48);
    if (
      name.length >= 2 &&
      !/@|https?:|www\.|\d{6,}/i.test(name) &&
      /\p{L}/u.test(name)
    )
      return name;
  }
  let hash = 0;
  for (const c of identity.subject) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  return "Teammate " + hash.toString(36).slice(-4).toUpperCase();
}
export type QueueItem = {
  id: string;
  title: string;
  environment: string;
  error: string;
  time: string;
  status: Status;
  owner: { id: string; name: string } | null;
  updatedAt: number;
  version: number;
  linked: boolean;
};
export type QueueFilter = {
  search: string;
  status: Status | "active" | "all";
  owner: "all" | "mine" | "unassigned";
};
// Most recently updated first; resolved incidents sink unless filtered.
export function sortQueue(items: QueueItem[]) {
  return [...items].sort(
    (a, b) =>
      Number(a.status === "resolved") - Number(b.status === "resolved") ||
      b.updatedAt - a.updatedAt ||
      a.id.localeCompare(b.id),
  );
}
export function filterQueue(
  items: QueueItem[],
  filter: QueueFilter,
  me: string | null,
) {
  const q = filter.search.trim().toLowerCase();
  return sortQueue(items).filter(
    (i) =>
      (filter.status === "all" ||
        (filter.status === "active"
          ? i.status !== "resolved"
          : i.status === filter.status)) &&
      (filter.owner === "all" ||
        (filter.owner === "mine"
          ? !!me && i.owner?.id === me
          : i.owner === null)) &&
      (!q ||
        [i.id, i.title, i.environment, i.error, i.owner?.name ?? ""].some((s) =>
          s.toLowerCase().includes(q),
        )),
  );
}
// Keep the viewer's selection while it exists; otherwise the first visible.
export function pickSelection(
  items: { id: string }[],
  selected: string | null,
) {
  return items.find((i) => i.id === selected)?.id ?? items[0]?.id ?? null;
}
// The viewer's pinned incident. `initial` is chosen once when nothing is
// pinned; live reordering never changes an existing choice.
export function selection(
  items: { id: string }[],
  visible: { id: string }[],
  selected: string | null,
) {
  const current =
    selected !== null && items.some((i) => i.id === selected) ? selected : null;
  return {
    current,
    missing: selected !== null && current === null,
    hidden: current !== null && !visible.some((i) => i.id === current),
    initial: visible[0]?.id ?? items[0]?.id ?? null,
  };
}
export const defaultFilter: QueueFilter = {
  search: "",
  status: "active",
  owner: "all",
};
export function queueCounts(items: QueueItem[], me: string | null) {
  const count = (f: (i: QueueItem) => boolean) => items.filter(f).length;
  return {
    all: items.length,
    active: count((i) => i.status !== "resolved"),
    mine: count((i) => !!me && i.owner?.id === me),
    unassigned: count((i) => i.owner === null),
    ...Object.fromEntries(
      statuses.map((s) => [s, count((i) => i.status === s)]),
    ),
  } as Record<Status | "all" | "active" | "mine" | "unassigned", number>;
}
