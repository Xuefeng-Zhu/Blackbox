"use client";
import type { ReactNode } from "react";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  statusLabel,
  statuses,
  type QueueFilter,
  type Status,
} from "@/lib/triage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// Presentational queue controls shared by the Demo and Team sidebars. The
// filter state lives in the parent, so the sidebar (desktop column or
// mobile sheet) can mount and unmount without losing it.
type Counts = Record<Status | "active" | "all" | "mine" | "unassigned", number>;
const statusFilters = new Set<string>(["active", "all", ...statuses]);
const ownerFilters = new Set<string>(["all", "mine", "unassigned"]);

export function QueueFilters({
  filter,
  setFilter,
  counts,
  searchLabel,
  placeholder,
  allStatuses = "All",
  className,
}: {
  filter: QueueFilter;
  setFilter: (f: QueueFilter) => void;
  counts: Counts;
  searchLabel: string;
  placeholder: string;
  allStatuses?: string;
  className?: string;
}) {
  return (
    <div className={cn("grid min-w-0 grid-cols-2 gap-2", className)}>
      <InputGroup className="col-span-2 h-9">
        <InputGroupAddon aria-hidden>
          <Search />
        </InputGroupAddon>
        <InputGroupInput
          type="search"
          placeholder={placeholder}
          aria-label={searchLabel}
          value={filter.search}
          onChange={(e) => setFilter({ ...filter, search: e.target.value })}
        />
      </InputGroup>
      <Select
        value={filter.status}
        onValueChange={(v) => {
          if (statusFilters.has(v))
            setFilter({ ...filter, status: v as QueueFilter["status"] });
        }}
      >
        <SelectTrigger aria-label="Filter by status">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectLabel>Queue</SelectLabel>
            <SelectItem value="active">Active ({counts.active})</SelectItem>
            <SelectItem value="all">
              {allStatuses} ({counts.all})
            </SelectItem>
          </SelectGroup>
          <SelectSeparator />
          <SelectGroup>
            <SelectLabel>Status</SelectLabel>
            {statuses.map((s) => (
              <SelectItem key={s} value={s}>
                {statusLabel[s]} ({counts[s]})
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      <Select
        value={filter.owner}
        onValueChange={(v) => {
          if (ownerFilters.has(v))
            setFilter({ ...filter, owner: v as QueueFilter["owner"] });
        }}
      >
        <SelectTrigger aria-label="Filter by owner">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectLabel>Owner</SelectLabel>
            <SelectItem value="all">Anyone</SelectItem>
            <SelectItem value="mine">Mine ({counts.mine})</SelectItem>
            <SelectItem value="unassigned">
              Unassigned ({counts.unassigned})
            </SelectItem>
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  );
}

// One incident row: flat until hovered, orange edge when open.
export function QueueRow({
  selected,
  title,
  status,
  meta,
  owner,
  onSelect,
}: {
  selected: boolean;
  title: string;
  status: Status;
  meta: ReactNode;
  owner: string;
  onSelect: () => void;
}) {
  return (
    <Button
      variant="ghost"
      role="option"
      aria-selected={selected}
      onClick={onSelect}
      className="grid h-auto w-full min-w-0 justify-stretch gap-0.5 whitespace-normal rounded-lg border border-transparent py-2 pl-3 pr-2.5 text-left font-normal aria-selected:border-brand/40 aria-selected:bg-brand-soft aria-selected:shadow-[inset_3px_0_hsl(var(--brand))]"
    >
      <span className="flex min-w-0 items-start justify-between gap-2">
        <b className="line-clamp-2 min-w-0 text-[13.5px] font-semibold leading-[1.3] [overflow-wrap:anywhere]">
          {title}
        </b>
        <StatusBadge status={status} className="px-1.5 py-px text-[11px]" />
      </span>
      <small className="min-w-0 font-mono text-[11.5px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">
        {meta}
      </small>
      <small className="min-w-0 text-xs leading-snug text-foreground/75">
        {owner}
      </small>
    </Button>
  );
}

export function StatusBadge({
  status,
  className,
}: {
  status: Status;
  className?: string;
}) {
  return (
    <Badge variant={status} className={className}>
      {statusLabel[status]}
    </Badge>
  );
}

// "X is outside current filters" / "Showing n of m", with a reset action.
export function QueueNotice({
  children,
  action,
  onAction,
  status = false,
}: {
  children: ReactNode;
  action: string;
  onAction: () => void;
  status?: boolean;
}) {
  return (
    <div
      className="flex min-w-0 flex-wrap items-center justify-between gap-x-2.5 gap-y-1.5 rounded-lg bg-accent px-2.5 py-2 text-[12.5px] text-foreground/80 [overflow-wrap:anywhere]"
      role={status ? "status" : undefined}
    >
      <span className="min-w-0">{children}</span>
      <Button
        variant="link"
        size="inline"
        className="text-[12.5px]"
        onClick={onAction}
      >
        {action}
      </Button>
    </div>
  );
}
