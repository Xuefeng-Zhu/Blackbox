"use client";
import { useCallback } from "react";
import {
  ConvexReactClient,
  ConvexProvider,
  ConvexProviderWithAuth,
} from "convex/react";
import { AuthKitProvider, useAuth } from "@workos-inc/authkit-react";
import Workspace from "@/components/Workspace";

import { HostedWorkspace, useHostedAuth } from "./hosted";
// Luna, on-call and evidence styles are shared with the guided demo pages.
import "./demo/demo.css";

const url = process.env.NEXT_PUBLIC_CONVEX_URL;
const client = url ? new ConvexReactClient(url) : null;
const id = process.env.NEXT_PUBLIC_WORKOS_CLIENT_ID;
function useWorkOS() {
  const { user, getAccessToken, isLoading } = useAuth();
  const fetchAccessToken = useCallback(
    async ({ forceRefreshToken }: { forceRefreshToken: boolean }) => {
      try {
        return await getAccessToken({ forceRefresh: forceRefreshToken });
      } catch {
        return null;
      }
    },
    [getAccessToken],
  );
  return { isLoading, isAuthenticated: !!user, fetchAccessToken };
}
function Connected() {
  const { user, signIn, signOut } = useAuth();
  return (
    <Workspace
      key={user?.id ?? "public"}
      account={{
        signedIn: !!user,
        toggle: () =>
          user
            ? signOut({ returnTo: process.env.NEXT_PUBLIC_WORKOS_REDIRECT_URI })
            : void signIn(),
      }}
    />
  );
}
export default function Page() {
  if (!client)
    return (
      <main>
        Start the Convex backend with npm run dev and reload Blackbox.
      </main>
    );
  if (!id)
    return (
      <ConvexProvider client={client}>
        <Workspace />
      </ConvexProvider>
    );
  if (process.env.NEXT_PUBLIC_HOSTED_AUTH === "true")
    return (
      <ConvexProviderWithAuth client={client} useAuth={useHostedAuth}>
        <HostedWorkspace />
      </ConvexProviderWithAuth>
    );
  return (
    <AuthKitProvider
      clientId={id}
      redirectUri={process.env.NEXT_PUBLIC_WORKOS_REDIRECT_URI}
      devMode={process.env.NODE_ENV === "development"}
    >
      <ConvexProviderWithAuth client={client} useAuth={useWorkOS}>
        <Connected />
      </ConvexProviderWithAuth>
    </AuthKitProvider>
  );
}
