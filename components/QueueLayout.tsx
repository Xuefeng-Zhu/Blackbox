"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { ListFilter, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

// Must match the `.ql` breakpoint in app/globals.css.
export const drawerQuery = "(max-width: 900px)";
function subscribe(update: () => void) {
  const mq = window.matchMedia(drawerQuery);
  mq.addEventListener("change", update);
  return () => mq.removeEventListener("change", update);
}

// Lets the workspace header reach the mounted queue, so "Incidents" (header
// tab, breadcrumb) shows and focuses the real sidebar: expands it when
// collapsed, opens the sheet on small screens. Create one per workspace.
export function createQueueReveal() {
  let current: (() => void) | null = null;
  return {
    reveal: () => current?.(),
    register(fn: () => void) {
      current = fn;
      return () => {
        if (current === fn) current = null;
      };
    },
  };
}
export type QueueReveal = ReturnType<typeof createQueueReveal>;
export const QueueRevealContext = createContext<QueueReveal | null>(null);
export function useQueueReveal() {
  const slot = useContext(QueueRevealContext);
  return useCallback(() => slot?.reveal(), [slot]);
}

// Incident queue as a persistent left sidebar (desktop) or a Radix sheet
// (small screens). The detail is rendered once, in the same slot in every
// mode, so collapsing the sidebar or opening the sheet never remounts it.
// The queue's filters live in the parent (see QueueControls), so the sheet
// can mount on open; the scroll position is kept here.
export default function QueueLayout({
  label,
  count,
  sidebar,
  children,
}: {
  label: string;
  count: number;
  // `pick` closes the sheet after a selection on small screens.
  sidebar: (pick: () => void) => ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  const titleId = id + "-title";
  const narrow = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(drawerQuery).matches,
    () => false,
  );
  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState(false);
  // Widening the window while the sheet is open shows the full sidebar.
  if (open && !narrow) {
    setOpen(false);
    setCollapsed(false);
  }
  const panel = useRef<HTMLElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const rail = useRef<HTMLButtonElement>(null);
  const collapser = useRef<HTMLButtonElement>(null);
  const scrollTop = useRef(0);
  // Element that revealed the sheet from outside it (header tab or
  // breadcrumb), so focus returns there instead of the in-page trigger.
  const opener = useRef<HTMLElement | null>(null);
  // Control to focus after the next commit, when the one that had focus is
  // about to disappear (collapse, expand, resize into the sheet layout).
  const refocus = useRef<"trigger" | "rail" | "collapse" | "queue" | null>(
    null,
  );
  useEffect(() => {
    const target = refocus.current;
    if (!target) return;
    refocus.current = null;
    if (target === "queue") return focusQueue(panel.current);
    const el = { trigger, rail, collapse: collapser }[target].current;
    el?.focus();
  });
  // Register with the workspace header while this queue is mounted.
  const slot = useContext(QueueRevealContext);
  useEffect(() => {
    if (!slot) return;
    const reveal = () => {
      if (window.matchMedia(drawerQuery).matches) {
        const from = document.activeElement;
        opener.current = from instanceof HTMLElement ? from : null;
        setOpen(true);
      } else if (collapsed) {
        refocus.current = "queue";
        setCollapsed(false);
      } else focusQueue(panel.current);
    };
    return slot.register(reveal);
  }, [slot, collapsed]);
  // Runs before React re-renders for the new width, so it can still see
  // whether focus was inside the sidebar that is about to go away.
  useEffect(() => {
    const mq = window.matchMedia(drawerQuery);
    const change = () => {
      if (mq.matches && panel.current?.contains(document.activeElement))
        refocus.current = "trigger";
    };
    mq.addEventListener("change", change);
    return () => mq.removeEventListener("change", change);
  }, []);
  // Radix returns focus to the trigger when the sheet closes (Escape,
  // overlay, Close or a selection).
  const close = useCallback(() => setOpen(false), []);
  const pick = useCallback(() => {
    if (window.matchMedia(drawerQuery).matches) close();
  }, [close]);
  const body = (
    <div
      className="ql-scroll"
      ref={(el) => {
        if (el) el.scrollTop = scrollTop.current;
      }}
      onScroll={(e) => {
        scrollTop.current = e.currentTarget.scrollTop;
      }}
    >
      {sidebar(pick)}
    </div>
  );
  return (
    <TooltipProvider delayDuration={300}>
      <div className={"ql" + (collapsed && !narrow ? " ql-collapsed" : "")}>
        {!narrow && (
          <aside
            id={id}
            ref={panel}
            className="ql-side"
            aria-labelledby={titleId}
            inert={collapsed || undefined}
          >
            <div className="ql-head">
              <h2 id={titleId} className="ql-title">
                {label}
              </h2>
              <Badge variant="muted" className="font-mono">
                {count}
              </Badge>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    ref={collapser}
                    variant="ghost"
                    size="icon-sm"
                    className="ml-auto text-muted-foreground"
                    aria-label={"Collapse " + label}
                    aria-controls={id}
                    aria-expanded
                    onClick={() => {
                      refocus.current = "rail";
                      setCollapsed(true);
                    }}
                  >
                    <PanelLeftClose aria-hidden />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="right">Collapse {label}</TooltipContent>
              </Tooltip>
            </div>
            {body}
          </aside>
        )}
        {!narrow && collapsed && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                ref={rail}
                variant="outline"
                className="ql-rail"
                aria-controls={id}
                aria-expanded={false}
                aria-label={"Show " + label + " (" + count + ")"}
                onClick={() => {
                  refocus.current = "collapse";
                  setCollapsed(false);
                }}
              >
                <PanelLeftOpen aria-hidden />
                <span aria-hidden className="ql-rail-label">
                  {label}
                </span>
                <Badge aria-hidden variant="brand" className="px-1.5 font-mono">
                  {count}
                </Badge>
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">Show {label}</TooltipContent>
          </Tooltip>
        )}
        <div className="ql-main">
          {narrow && (
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger asChild>
                <Button
                  ref={trigger}
                  variant="outline"
                  className="ql-trigger"
                  onClick={() => {
                    opener.current = null;
                  }}
                >
                  <ListFilter data-icon="inline-start" aria-hidden /> {label}
                  <Badge variant="brand" className="px-1.5 font-mono">
                    {count}
                  </Badge>
                </Button>
              </SheetTrigger>
              <SheetContent
                ref={sheet}
                side="left"
                closeLabel={"Close " + label}
                className="flex w-[min(340px,88vw)] flex-col gap-0 rounded-r-xl p-0 pb-[env(safe-area-inset-bottom)] sm:max-w-none"
                onCloseAutoFocus={(e) => {
                  // Opened by reveal: return focus to the tab or breadcrumb.
                  const back = opener.current;
                  opener.current = null;
                  if (!back?.isConnected) return;
                  e.preventDefault();
                  back.focus();
                }}
                onOpenAutoFocus={(e) => {
                  // Start on the open incident, else the first control.
                  const selected = sheet.current?.querySelector<HTMLElement>(
                    '[aria-selected="true"]',
                  );
                  if (!selected) return;
                  e.preventDefault();
                  selected.focus();
                }}
              >
                <SheetHeader className="ql-head flex-row items-center gap-2 space-y-0 pr-12 pt-[max(8px,env(safe-area-inset-top))] text-left">
                  <SheetTitle className="ql-title">{label}</SheetTitle>
                  <Badge variant="muted" className="font-mono">
                    {count}
                  </Badge>
                  <SheetDescription className="sr-only">
                    Choose an incident to open it.
                  </SheetDescription>
                </SheetHeader>
                {body}
              </SheetContent>
            </Sheet>
          )}
          {children}
        </div>
      </div>
    </TooltipProvider>
  );
}

// Focus the open incident in the sidebar, else its first control.
function focusQueue(panel: HTMLElement | null) {
  const el =
    panel?.querySelector<HTMLElement>('[aria-selected="true"]') ??
    panel?.querySelector<HTMLElement>(
      "button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex='-1'])",
    );
  el?.focus();
}
