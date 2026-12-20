"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import { Check, LogIn, LogOut, Play, Settings2, X } from "lucide-react";
import { api } from "@/convex/_generated/api";
import DemoMode from "./DemoMode";
import TeamMode from "./TeamMode";

type Account = { signedIn: boolean; toggle: () => void };
// One workspace at /. Anonymous visitors get Demo Mode with the two public
// incidents. A WorkOS session switches to Team Mode, which never renders demo
// cases. The parent keys this component by account, so state never carries over.
export default function Workspace({ account }: { account?: Account }) {
  const settings = useQuery(api.incidents.settings);
  const team = !!account?.signedIn;
  const dialog = useRef<HTMLDialogElement>(null);
  const [notice, setNotice] = useState("");
  const canSignIn = !!account && !!settings?.workos;
  const statuses: [string, string][] = [
    ["Convex", settings ? "Connected" : "Connecting"],
    [
      "WorkOS",
      canSignIn ? (team ? "Signed in · Team Mode" : "Configured") : "Setup required",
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
        <nav>
          <Link href="/" className="brand" prefetch={false}>
            <svg viewBox="0 0 36 38" width="34" height="36" aria-hidden>
              <path
                fill="#111"
                d="M18 0 35 9 18 18 1 9ZM1 10l16.5 9v19L1 29Zm34 0-16.5 9v19L35 29Z"
              />
              <path d="m7 26 11-6 17-9v5l-17 9-11 6z" fill="#ff6714" />
            </svg>
            BLACKBOX
          </Link>
          <span className={"ws-mode " + (team ? "team" : "demo")}>
            {team ? "Team Mode" : "Demo Mode"}
          </span>
          <Link className="public-replay" href="/demo" prefetch={false}>
            <Play size={14} fill="currentColor" />
            Guided demo
          </Link>
          <button
            className="btn ws-settings"
            onClick={() => dialog.current?.showModal()}
          >
            <Settings2 />
            <span>Integrations</span>
          </button>
          {canSignIn && (
            <button
              className={"btn ws-account" + (team ? "" : " primary")}
              onClick={account.toggle}
            >
              {team ? <LogOut /> : <LogIn />}
              <span>{team ? "Sign out" : "Team sign in"}</span>
            </button>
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
          <DemoMode notify={setNotice} />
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
            : "Demo Mode uses two reviewed Sentry test events with public Entire checkpoints. No credentials are needed."}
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
