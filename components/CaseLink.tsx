"use client";
import { useEffect, useRef, useState } from "react";
import { Check, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { demoCases, type CaseId } from "@/lib/demoCases";

// Public share URL of a demo case. Built from the case alone, so a joined
// demo room in the current fragment is never included.
export function caseShareUrl(id: CaseId, origin: string) {
  return new URL(demoCases[id].share, origin).href;
}

type Copy = { id: CaseId; url: string; copied: boolean | null };
// "Copy link" state for the open case. It belongs to one case and is
// dropped when the case changes, so a note always matches its link.
export function useCaseLink(id: CaseId) {
  const [copy, setCopy] = useState<Copy | null>(null);
  if (copy && copy.id !== id) setCopy(null);
  function start() {
    const url = caseShareUrl(id, location.origin);
    const settle = (copied: boolean) =>
      setCopy((v) => (v?.id === id && v.url === url ? { ...v, copied } : v));
    setCopy({ id, url, copied: null });
    let write: Promise<void> | undefined;
    try {
      write = navigator.clipboard?.writeText(url);
    } catch {}
    if (!write) return settle(false);
    write.then(
      () => settle(true),
      () => settle(false),
    );
  }
  return {
    copy: copy?.id === id ? copy : null,
    start,
    clear: () => setCopy(null),
  };
}
type CaseLinkState = ReturnType<typeof useCaseLink>;

export function CopyLinkButton({ link }: { link: CaseLinkState }) {
  return (
    <Button
      id="case-link-button"
      variant="outline"
      onClick={link.start}
      aria-describedby="case-link-status"
    >
      <Link2 data-icon="inline-start" aria-hidden />
      Copy link
    </Button>
  );
}

// Live region (always mounted, so the result is announced) plus a
// selectable field when the clipboard is unavailable or refuses.
export function CaseLinkStatus({ link }: { link: CaseLinkState }) {
  const { copy } = link;
  const field = useRef<HTMLInputElement>(null);
  const failed = copy?.copied === false;
  useEffect(() => {
    if (failed) field.current?.select();
  }, [failed]);
  return (
    <>
      <p
        id="case-link-status"
        role="status"
        className={
          "mt-2 flex items-center gap-1.5 text-[13px] empty:mt-0 " +
          (failed ? "text-brand-ink" : "text-success")
        }
      >
        {copy?.copied ? (
          <>
            <Check size={14} aria-hidden /> Case link copied.
          </>
        ) : failed ? (
          "Couldn't copy automatically. Select the link below and copy it."
        ) : null}
      </p>
      {failed && (
        <Field className="mt-2 max-w-xl rounded-lg border border-status-open/25 bg-brand-soft px-3 py-2.5">
          <FieldLabel htmlFor="case-link" className="text-[12.5px]">
            Case link
          </FieldLabel>
          <InputGroup className="h-[34px]">
            <InputGroupInput
              ref={field}
              id="case-link"
              readOnly
              value={copy.url}
              className="font-mono text-xs"
              onFocus={(e) => e.currentTarget.select()}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                onClick={() => {
                  link.clear();
                  document.getElementById("case-link-button")?.focus();
                }}
              >
                Done
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
          <FieldDescription>
            Opens this case only. Your demo room is not included.
          </FieldDescription>
        </Field>
      )}
    </>
  );
}
