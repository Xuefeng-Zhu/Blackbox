"use client";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { rosterChoices, type RosterEntry } from "@/lib/voiceTriage";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

// Synthetic voice sample buttons in the on-call and live agent panels.
export const sampleButton =
  "h-auto min-h-8 whitespace-normal border-success/25 bg-success-soft/40 py-1 text-left text-success shadow-none hover:bg-success-soft hover:text-success";

// Discoverable voice command help, visible without a microphone. No portals,
// so it also works inside the native voice dialog.
export default function VoiceHints({
  roster,
  issue,
  open: initial = false,
}: {
  roster: RosterEntry[];
  issue: string;
  open?: boolean;
}) {
  const [open, setOpen] = useState(initial);
  const choices = rosterChoices(roster);
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="mt-3 min-w-0 text-[13px] text-foreground/80"
    >
      <CollapsibleTrigger asChild>
        <Button variant="link" size="inline" className="text-[13px]">
          <ChevronDown
            aria-hidden
            className={cn("transition-transform", open && "rotate-180")}
          />
          Voice commands
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <p className="mt-1.5">
          Changes apply to <b>{issue}</b> only and always ask you to confirm.
        </p>
        <ul className="mt-1.5 grid list-disc gap-[3px] pl-[18px] [overflow-wrap:anywhere]">
          <li>“Assign this incident to me” · “Claim this incident”</li>
          <li>
            “Assign this incident to{" "}
            {choices[0]?.entry.name.split(" ")[0] ?? "Casey"}” · “Hand off to …”
          </li>
          <li>“Unassign this incident”</li>
          <li>“Mark this incident as investigating / mitigated / resolved”</li>
          <li>“Reopen this incident”</li>
          <li lang="zh">
            我来认领这个事件 · 把这个事件转派给 … · 标记为已解决 ·
            重新打开这个事件
          </li>
          <li>Then say “Confirm” or “Cancel” (确认 / 取消).</li>
        </ul>
        {choices.length > 0 && (
          <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            Teammates:{" "}
            {choices.map((c) => (
              <Badge
                key={c.entry.id}
                variant="muted"
                className="font-mono font-medium"
              >
                {c.n} {c.entry.name}
              </Badge>
            ))}
            <small className="basis-full text-muted-foreground">
              Say a unique first name, full name or “teammate 2”.
            </small>
          </p>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}
