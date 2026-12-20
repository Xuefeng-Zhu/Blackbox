"use client";
import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { statusLabel, statuses, type Status } from "@/lib/triage";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

// Selected status keeps its triage colour, so it reads like the queue badge.
const statusOn: Record<Status, string> = {
  open: "data-[state=on]:border-status-open/40 data-[state=on]:bg-status-open-soft data-[state=on]:text-status-open",
  investigating:
    "data-[state=on]:border-status-investigating/40 data-[state=on]:bg-status-investigating-soft data-[state=on]:text-status-investigating",
  mitigated:
    "data-[state=on]:border-status-mitigated/40 data-[state=on]:bg-status-mitigated-soft data-[state=on]:text-status-mitigated",
  resolved:
    "data-[state=on]:border-status-resolved/40 data-[state=on]:bg-status-resolved-soft data-[state=on]:text-status-resolved",
};
const isStatus = (v: string): v is Status =>
  (statuses as readonly string[]).includes(v);

export type HistoryEntry = { key: string; time: string; text: string };

// Owner and status controls for one incident (Demo personas or Team
// members). Writes go through the callbacks; nothing here holds triage data.
export function TriageToolbar({
  label,
  status,
  owner,
  busy,
  onStatus,
  assignMe,
  unassign,
  reassign,
  history,
  className,
  children,
}: {
  label: string;
  status: Status;
  owner: string;
  busy: boolean;
  onStatus: (s: Status) => void;
  assignMe?: () => void;
  unassign?: () => void;
  reassign: {
    label: string;
    group: string;
    options: { id: string; name: string }[];
    disabled?: boolean;
    pick: (id: string) => void;
  };
  history: {
    summary: string;
    entries: HistoryEntry[];
    empty?: string;
  } | null;
  className?: string;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Card
      role="region"
      aria-label={label}
      className={cn(
        "mt-3.5 flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          type="single"
          aria-label="Status"
          value={status}
          disabled={busy}
          onValueChange={(v) => {
            if (isStatus(v) && v !== status) onStatus(v);
          }}
          className="max-[650px]:grid max-[650px]:w-full max-[650px]:grid-cols-2"
        >
          {statuses.map((s) => (
            <ToggleGroupItem
              key={s}
              value={s}
              variant="outline"
              size="sm"
              className={statusOn[s]}
            >
              {statusLabel[s]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {(status === "resolved" || status === "mitigated") && (
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => onStatus("open")}
          >
            Reopen
          </Button>
        )}
      </div>
      <div className="flex min-w-0 flex-[1_1_300px] flex-wrap items-center gap-2 min-[901px]:justify-end">
        <span className="mr-1 text-sm max-[650px]:basis-full">
          Owner <b className="font-semibold">{owner}</b>
        </span>
        {assignMe && (
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={assignMe}
          >
            Assign to me
          </Button>
        )}
        {unassign && (
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={unassign}
          >
            Unassign
          </Button>
        )}
        <Select
          value=""
          disabled={busy || reassign.disabled}
          onValueChange={(v) => {
            if (reassign.options.some((o) => o.id === v)) reassign.pick(v);
          }}
        >
          <SelectTrigger
            aria-label={reassign.label}
            className="h-8 w-auto min-w-[9.5rem] max-w-full max-[650px]:flex-1"
          >
            <SelectValue placeholder="Reassign…" />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectLabel>{reassign.group}</SelectLabel>
              {reassign.options.map((o) => (
                <SelectItem key={o.id} value={o.id}>
                  {o.name}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
      {children}
      {history && (
        <Collapsible open={open} onOpenChange={setOpen} className="basis-full">
          <CollapsibleTrigger asChild>
            <Button
              variant="link"
              size="inline"
              className="h-auto whitespace-normal text-left text-[13px] font-medium text-muted-foreground"
            >
              <ChevronDown
                aria-hidden
                className={cn("transition-transform", open && "rotate-180")}
              />
              {history.summary}
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            {history.entries.length ? (
              <ol className="mt-2 grid gap-1.5 text-[13px]">
                {history.entries.map((h) => (
                  <li key={h.key} className="min-w-0 [overflow-wrap:anywhere]">
                    <time className="text-muted-foreground">{h.time}</time>{" "}
                    {h.text}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-2 text-[13px] text-muted-foreground">
                {history.empty}
              </p>
            )}
          </CollapsibleContent>
        </Collapsible>
      )}
    </Card>
  );
}
