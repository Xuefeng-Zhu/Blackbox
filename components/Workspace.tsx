"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import {
  Check,
  ChevronDown,
  Link2,
  LogIn,
  LogOut,
  Play,
  X,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import { caseIds, demoCases, readCase, type CaseId } from "@/lib/demoCases";
import DemoMode from "./DemoMode";
import { navigateEvent } from "@/lib/route";
import { selectCase } from "./DemoTriage";
import TeamMode from "./TeamMode";

type Account = { signedIn: boolean; toggle: () => void };
// One workspace at /. Anonymous visitors get Demo Mode with the three public
// incidents. A WorkOS session switches to Team Mode, which never renders demo
// cases. The parent keys this component by account, so state never carries over.
export default function Workspace({ account }: { account?: Account }) {
  const settings = useQuery(api.incidents.settings);
  const team = !!account?.signedIn;
  const dialog = useRef<HTMLDialogElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const [menu, setMenu] = useState(false);
  const [current, setCurrent] = useState<CaseId>("coupon");
  const [notice, setNotice] = useState("");
  const canSignIn = !!account && !!settings?.workos;
  useEffect(() => {
    const sync = () => setCurrent(readCase(location.hash));
    const frame = requestAnimationFrame(sync);
    window.addEventListener("hashchange", sync);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", sync);
    };
  }, []);
  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => {
      if (
        e instanceof KeyboardEvent
          ? e.key === "Escape"
          : !navRef.current?.contains(e.target as Node)
      )
        setMenu(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menu]);
  function choose(id: CaseId) {
    // Keeps a joined demo room in the fragment.
    selectCase(id);
    setMenu(false);
    window.scrollTo(0, 0);
  }
  function share() {
    const link = new URL(demoCases[current].share, location.origin).href;
    setMenu(false);
    navigator.clipboard
      .writeText(link)
      .then(() => setNotice("Share link copied: " + link))
      .catch(() => setNotice("Copy this share link: " + link));
  }
  const statuses: [string, string][] = [
    ["Convex", settings ? "Connected" : "Connecting"],
    [
      "WorkOS",
      canSignIn
        ? team
          ? "Signed in · Team Mode"
          : "Configured"
        : "Setup required",
    ],
    ["OpenAI · GPT-6 Luna", settings?.openai ? "Configured" : "Setup required"],
    ["Sentry", settings?.sentry ? "Configured" : "Setup required"],
    ["Entire", "Checkpoint metadata"],
    ["AssemblyAI", settings?.assembly ? "Configured" : "Setup required"],
    ["Daytona", "Server-side sandbox"],
  ];
  return (
    <div className="ws">
      <header>
        <nav ref={navRef}>
          <Link
            href="/"
            prefetch={false}
            className="brand"
            onClick={(e) => {
              // Back to the landing page in place; Back returns to the case.
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
              e.preventDefault();
              history.pushState(null, "", "/");
              window.dispatchEvent(new Event(navigateEvent));
              window.scrollTo(0, 0);
            }}
          >
            <svg viewBox="0 0 36 38" width="34" height="36" aria-hidden>
              <path
                fill="#111"
                d="M18 0 35 9 18 18 1 9ZM1 10l16.5 9v19L1 29Zm34 0-16.5 9v19L35 29Z"
              />
              <path d="m7 26 11-6 17-9v5l-17 9-11 6z" fill="#ff6714" />
            </svg>
            BLACKBOX
          </Link>
          <button
            className="nav active"
            aria-haspopup="menu"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            Incidents
          </button>
          <button className="nav" onClick={() => dialog.current?.showModal()}>
            Integrations
          </button>
          <button
            className="btn workspace"
            aria-haspopup="menu"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            {team ? "Team" : "Demo"} workspace <ChevronDown size={16} />
          </button>
          <button
            className="avatar"
            aria-label="Workspace menu"
            onClick={() => setMenu(!menu)}
          >
            {team ? "T" : "D"}
          </button>
          {menu && (
            <div className="ws-menu" role="menu">
              {team ? (
                <>
                  <small>Team workspace · isolated</small>
                  <p>
                    Only your organization&apos;s imported incident is shown.
                  </p>
                </>
              ) : (
                <>
                  <small>Demo incidents</small>
                  {caseIds.map((id) => (
                    <button
                      key={id}
                      role="menuitemradio"
                      aria-checked={id === current}
                      onClick={() => choose(id)}
                    >
                      <span>
                        <b>{demoCases[id].title}</b>
                        <em>
                          {demoCases[id].issue} · {demoCases[id].error} ·{" "}
                          {demoCases[id].language}
                        </em>
                      </span>
                      {id === current && <Check size={16} />}
                    </button>
                  ))}
                  <hr />
                  <button role="menuitem" onClick={share}>
                    <Link2 size={16} /> Copy link to this case
                  </button>
                  <Link
                    role="menuitem"
                    href={demoCases[current].guide ?? "/demo"}
                    prefetch={false}
                  >
                    <Play size={15} /> Guided walkthrough
                  </Link>
                </>
              )}
              {canSignIn && (
                <>
                  <hr />
                  <button
                    role="menuitem"
                    onClick={() => {
                      setMenu(false);
                      account.toggle();
                    }}
                  >
                    {team ? <LogOut size={16} /> : <LogIn size={16} />}
                    {team ? "Sign out" : "Team sign in with WorkOS"}
                  </button>
                </>
              )}
            </div>
          )}
        </nav>
      </header>
      <main>
        {notice && (
          <p className="ws-notice" role="status">
            {notice}
            <button aria-label="Dismiss" onClick={() => setNotice("")}>
              <X size={15} />
            </button>
          </p>
        )}
        {team ? (
          <TeamMode settings={settings} signOut={account!.toggle} />
        ) : (
          <DemoMode openCases={() => setMenu(true)} />
        )}
      </main>
      <dialog ref={dialog}>
        <div className="row">
          <h2>Integrations</h2>
          <button
            aria-label="Close"
            className="icon"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
        </div>
        <p>
          {team
            ? "Team Mode reads only your organization's imported incident. Admins import from Sentry, attach Entire metadata and start Daytona runs."
            : "Demo Mode uses three controlled test events. Two link public Entire checkpoints. BB-CLOCK uses a reviewed Git extract kept on the server. No credentials are needed."}
        </p>
        {statuses.map(([name, status]) => (
          <div className="integration" key={name}>
            <b>{name}</b>
            <span>{status}</span>
          </div>
        ))}
        {canSignIn ? (
          <button className="btn" onClick={account.toggle}>
            {team ? "Sign out" : "Sign in with WorkOS"}
          </button>
        ) : (
          <p>
            To enable Team Mode, follow the WorkOS setup in README.md. No
            credentials are needed for Demo Mode.
          </p>
        )}
        <div className="dialogFooter">
          <Check size={15} /> {team ? "Team Mode · isolated" : "Demo Mode"}
        </div>
      </dialog>
    </div>
  );
}
