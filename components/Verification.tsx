"use client";
import { useState } from "react";
import { CheckCircle2, ChevronDown } from "lucide-react";
import type { Receipt } from "@/lib/replayTarget";
import { verificationKind } from "@/lib/verification";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import styles from "@/app/demo/daytona.module.css";
export { verificationReport } from "@/lib/verification";

// A generated file in the receipt, collapsed by default.
function CodeBlock({
  summary,
  note,
  code,
}: {
  summary: string;
  note?: string;
  code: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="mt-2.5 border-t pt-2.5"
    >
      <CollapsibleTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="-ml-2 h-auto min-h-8 whitespace-normal text-left text-sm font-semibold"
        >
          <ChevronDown
            aria-hidden
            data-icon="inline-start"
            className={cn("transition-transform", open && "rotate-180")}
          />
          {summary}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        {note && <small className="bb-note mt-1 block">{note}</small>}
        <pre className="my-2.5 whitespace-pre-wrap rounded-lg bg-[#191a1e] p-3.5 font-mono text-xs leading-[1.7] text-white [overflow-wrap:anywhere]">
          {code}
        </pre>
      </CollapsibleContent>
    </Collapsible>
  );
}

export function Verification({
  result: r,
  status,
}: {
  result: Receipt;
  status: string;
}) {
  const d = r.detail;
  if (!d) return null;
  const kind = verificationKind(r);
  return (
    <>
      <div className="mb-2 mt-4 flex items-center gap-2 text-sm font-semibold text-success">
        <CheckCircle2 size={16} aria-hidden />
        {kind.summary} · {status}
      </div>
      <Table className={styles.receipt}>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-0">Input</TableHead>
            <TableHead>Original</TableHead>
            <TableHead>Candidate</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {r.results.map((row) => (
            <TableRow key={row.code}>
              <TableHead
                scope="row"
                className="h-auto py-2.5 pl-0 font-mono text-xs font-normal text-foreground"
              >
                {row.code}
              </TableHead>
              <TableCell className="py-2.5">{row.original}</TableCell>
              <TableCell className="py-2.5">{row.candidate}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <small className="bb-note mt-2.5 block">
        {d.observed
          ? "Controlled incident input"
          : "Inferred input · Original arguments unknown"}{" "}
        · {kind.language} · {d.model}
      </small>
      <CodeBlock
        summary={"Candidate validation · " + kind.language}
        code={d.candidate}
      />
      <CodeBlock
        summary={kind.testLabel}
        note={kind.private ? kind.usage : undefined}
        code={d.tests}
      />
      <small className="bb-note mt-2.5 block">
        {new Date(r.finishedAt).toISOString().slice(0, 19).replace("T", " ")}{" "}
        UTC · {(r.elapsedMs / 1000).toFixed(2)} s · {kind.runtime} · Sandbox
        deleted
      </small>
    </>
  );
}
