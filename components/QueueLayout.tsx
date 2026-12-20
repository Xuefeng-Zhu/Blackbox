"use client";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { ListFilter, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";

// Must match the drawer breakpoint in app/globals.css.
export const drawerQuery = "(max-width: 900px)";
function subscribe(update: () => void) {
  const mq = window.matchMedia(drawerQuery);
  mq.addEventListener("change", update);
  return () => mq.removeEventListener("change", update);
}
// Candidates for the drawer's focus trap. Explicit tabindex="-1" opts out.
export const focusable = [
  "a[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  "summary",
  "[tabindex]",
  '[contenteditable="true"]',
]
  .map((s) => s + ':not([tabindex="-1"])')
  .join(",");

// A control the keyboard can actually reach: not inert or hidden, rendered
// (closed <details> content and display:none have no boxes) and visible.
export function reachable(el: HTMLElement) {
  if (el.closest("[inert],[hidden]")) return false;
  if (typeof el.checkVisibility === "function")
    return el.checkVisibility({ visibilityProperty: true });
  return el.getClientRects().length > 0;
}

// Where Tab should move inside the open drawer, or null to let the browser
// move normally. Focus outside the list re-enters at the near end.
export function trapTarget<T>(items: T[], active: unknown, back: boolean) {
  if (!items.length) return null;
  const first = items[0];
  const last = items[items.length - 1];
  const at = items.indexOf(active as T);
  if (at === -1) return back ? last : first;
  if (back && at === 0) return last;
  if (!back && at === items.length - 1) return first;
  return null;
}

// Locks page scroll behind the drawer; the returned function restores the
// previous inline values exactly.
export function lockScroll(targets: { style: { overflow: string } }[]) {
  const previous = targets.map((t) => t.style.overflow);
  for (const t of targets) t.style.overflow = "hidden";
  return () => {
    targets.forEach((t, i) => {
      t.style.overflow = previous[i];
    });
  };
}

// Incident queue as a persistent left sidebar (desktop) or an accessible
// slide-in drawer (small screens). The detail is always rendered in the same
// place, so collapsing or opening the drawer never remounts it, and the
// sidebar stays mounted too, so its filters survive both.
export default function QueueLayout({
  label,
  count,
  sidebar,
  children,
}: {
  label: string;
  count: number;
  // `pick` closes the drawer after a selection on small screens.
  sidebar: (pick: () => void) => ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  const titleId = id + "-title";
  const triggerId = id + "-trigger";
  const narrow = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(drawerQuery).matches,
    () => false,
  );
  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState(false);
  // Widening the window while the drawer is open shows the full sidebar.
  if (open && !narrow) {
    setOpen(false);
    setCollapsed(false);
  }
  const drawer = narrow && open;
  const hidden = narrow ? !open : collapsed;
  const panel = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const rail = useRef<HTMLButtonElement>(null);
  const collapser = useRef<HTMLButtonElement>(null);
  // Control to focus after the next commit, when the one that had focus is
  // about to disappear (collapse, expand, drawer close, resize).
  const refocus = useRef<"trigger" | "rail" | "collapse" | null>(null);
  useEffect(() => {
    const target = refocus.current;
    if (!target) return;
    refocus.current = null;
    const el = { trigger, rail, collapse: collapser }[target].current;
    el?.focus();
  });
  // Runs before React re-renders for the new width, so it can still see
  // whether focus was inside the sidebar that is about to become inert.
  useEffect(() => {
    const mq = window.matchMedia(drawerQuery);
    const change = () => {
      if (mq.matches && panel.current?.contains(document.activeElement))
        refocus.current = "trigger";
    };
    mq.addEventListener("change", change);
    return () => mq.removeEventListener("change", change);
  }, []);
  // Focus returns to the trigger in the drawer effect's cleanup, once the
  // page behind it is no longer inert.
  const close = useCallback(() => setOpen(false), []);
  const pick = useCallback(() => {
    if (window.matchMedia(drawerQuery).matches) close();
  }, [close]);
  useEffect(() => {
    if (!drawer) return;
    const el = panel.current;
    if (!el) return;
    const items = () =>
      [...el.querySelectorAll<HTMLElement>(focusable)].filter(reachable);
    // Start on the open incident, else the first control.
    const selected = el.querySelector<HTMLElement>('[aria-selected="true"]');
    (selected && reachable(selected) ? selected : items()[0])?.focus();
    const unlock = lockScroll([document.documentElement, document.body]);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Also stops a search box from clearing, so filters are kept.
        e.preventDefault();
        close();
      } else if (e.key === "Tab") {
        const list = items();
        const target = trapTarget(list, document.activeElement, e.shiftKey);
        if (target || !list.length) e.preventDefault();
        target?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      unlock();
      // Escape, scrim, Close or a selection: back to the trigger, unless the
      // drawer went away because the window widened (no trigger then).
      const active = document.activeElement;
      if (!active || active === document.body || el.contains(active))
        document.getElementById(triggerId)?.focus();
    };
  }, [drawer, close, triggerId]);
  return (
    <div
      className={
        "ql" +
        (collapsed && !narrow ? " ql-collapsed" : "") +
        (drawer ? " ql-open" : "")
      }
    >
      <aside
        id={id}
        ref={panel}
        className="ql-side"
        aria-labelledby={titleId}
        role={drawer ? "dialog" : undefined}
        aria-modal={drawer || undefined}
        inert={hidden || undefined}
      >
        <div className="ql-head">
          <h2 id={titleId}>{label}</h2>
          <span className="dq-count">{count}</span>
          {narrow ? (
            <button
              type="button"
              className="ql-icon"
              aria-label={"Close " + label}
              onClick={close}
            >
              <X size={18} aria-hidden />
            </button>
          ) : (
            <button
              ref={collapser}
              type="button"
              className="ql-icon"
              aria-label={"Collapse " + label}
              aria-controls={id}
              aria-expanded
              title={"Collapse " + label}
              onClick={() => {
                refocus.current = "rail";
                setCollapsed(true);
              }}
            >
              <PanelLeftClose size={18} aria-hidden />
            </button>
          )}
        </div>
        <div className="ql-scroll">{sidebar(pick)}</div>
      </aside>
      {!narrow && collapsed && (
        <button
          ref={rail}
          type="button"
          className="ql-rail"
          aria-controls={id}
          aria-expanded={false}
          aria-label={"Show " + label + " (" + count + ")"}
          title={"Show " + label}
          onClick={() => {
            refocus.current = "collapse";
            setCollapsed(false);
          }}
        >
          <PanelLeftOpen size={18} aria-hidden />
          <span aria-hidden>{label}</span>
          <b aria-hidden>{count}</b>
        </button>
      )}
      {/* Pointer-only backdrop; the Close button is the accessible control. */}
      {drawer && <div className="ql-scrim" aria-hidden onClick={close} />}
      {/* The page behind the open drawer is inert as well as covered. */}
      <div className="ql-main" inert={drawer || undefined}>
        {narrow && (
          <button
            ref={trigger}
            id={triggerId}
            type="button"
            className="btn ql-trigger"
            aria-controls={id}
            aria-expanded={open}
            aria-haspopup="dialog"
            onClick={() => setOpen(true)}
          >
            <ListFilter size={16} aria-hidden /> {label} <b>{count}</b>
          </button>
        )}
        {children}
      </div>
    </div>
  );
}
