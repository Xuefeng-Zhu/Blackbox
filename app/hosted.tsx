"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useConvexAuth } from "convex/react";
import Workspace from "@/components/Workspace";

async function session(action: string, params: Record<string, string> = {}) {
  const res = await fetch("/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...params }),
    cache: "no-store",
  });
  if (!res.ok)
    throw Error("WorkOS sign-in could not be completed. Please sign in again.");
  return res.json() as Promise<{ url?: string; accessToken?: string }>;
}

export function useHostedAuth() {
  const [status, setStatus] = useState<"loading" | "guest" | "member">(
    "loading",
  );
  const first = useRef<string | null>(null);
  const pending = useRef<Promise<string | null> | null>(null);
  const fetchAccessToken = useCallback(
    async ({ forceRefreshToken }: { forceRefreshToken: boolean }) => {
      if (!forceRefreshToken && first.current) {
        const token = first.current;
        first.current = null;
        return token;
      }
      first.current = null;
      pending.current ??= session("refresh")
        .then((r) => r.accessToken ?? null)
        .catch(() => null)
        .finally(() => {
          pending.current = null;
        });
      const token = await pending.current;
      if (!token) setStatus("guest");
      return token;
    },
    [],
  );
  useEffect(() => {
    const url = new URL(window.location.href);
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    if (code) {
      url.searchParams.delete("code");
      url.searchParams.delete("state");
      window.history.replaceState(null, "", url);
    }
    let active = true;
    const init =
      code && state ? session("exchange", { code, state }) : session("refresh");
    init
      .then(({ accessToken }) => {
        if (!active) return;
        first.current = accessToken ?? null;
        setStatus(accessToken ? "member" : "guest");
      })
      .catch(() => {
        if (!active) return;
        setStatus("guest");
        if (code) window.alert("WorkOS sign-in failed. Please try again.");
      });
    return () => {
      active = false;
    };
  }, []);
  return {
    isLoading: status === "loading",
    isAuthenticated: status === "member",
    fetchAccessToken,
  };
}

// Asks /api/session for the WorkOS URL, then leaves the page. Login returns
// to "/?code=…", which opens the Team workspace.
async function redirect(action: "login" | "logout") {
  try {
    const { url } = await session(action);
    if (url) window.location.assign(url);
  } catch {
    window.alert("WorkOS is unavailable. Please try again.");
  }
}
// Landing "Sign in": the same hosted login the workspace uses.
export const hostedSignIn = () => redirect("login");
export function HostedWorkspace() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  async function toggle() {
    if (isLoading) return;
    await redirect(isAuthenticated ? "logout" : "login");
  }
  return (
    <Workspace
      key={isAuthenticated ? "team" : "public"}
      account={{ signedIn: isAuthenticated, toggle }}
    />
  );
}
