"use client";
import {
  useCallback,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import {
  ConvexReactClient,
  ConvexProvider,
  ConvexProviderWithAuth,
  useConvexAuth,
} from "convex/react";
import { AuthKitProvider, useAuth } from "@workos-inc/authkit-react";
import Workspace from "@/components/Workspace";
import Landing from "@/components/landing/Landing";
import { gateScript, navigateEvent, workspaceIntent } from "@/lib/route";
import { HostedWorkspace, hostedSignIn, useHostedAuth } from "./hosted";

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
// Signed-in WorkOS users always reach the workspace (Team Mode). Guests see
// the landing page unless the URL targets a case, room or auth callback.
function Connected({ intent }: { intent: boolean }) {
  const { user, signIn, signOut } = useAuth();
  // Landing "Sign in" starts the same AuthKit redirect as the workspace.
  if (!user && !intent)
    return (
      <Landing
        signIn={() =>
          signIn().catch(() =>
            window.alert("WorkOS is unavailable. Please try again."),
          )
        }
      />
    );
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
function HostedHome({ intent }: { intent: boolean }) {
  const { isAuthenticated } = useConvexAuth();
  return isAuthenticated || intent ? (
    <HostedWorkspace />
  ) : (
    <Landing signIn={hostedSignIn} />
  );
}
function App({ intent }: { intent: boolean }) {
  // The landing page needs no services, so it renders before any connection.
  // Without WorkOS it has no Sign in button, so nothing can fail.
  const landing = <Landing />;
  if (!client)
    return intent ? (
      <main>
        Start the Convex backend with npm run dev and reload Blackbox.
      </main>
    ) : (
      landing
    );
  if (!id)
    return intent ? (
      <ConvexProvider client={client}>
        <Workspace />
      </ConvexProvider>
    ) : (
      landing
    );
  if (process.env.NEXT_PUBLIC_HOSTED_AUTH === "true")
    return (
      <ConvexProviderWithAuth client={client} useAuth={useHostedAuth}>
        <HostedHome intent={intent} />
      </ConvexProviderWithAuth>
    );
  return (
    <AuthKitProvider
      clientId={id}
      redirectUri={process.env.NEXT_PUBLIC_WORKOS_REDIRECT_URI}
      devMode={process.env.NODE_ENV === "development"}
    >
      <ConvexProviderWithAuth client={client} useAuth={useWorkOS}>
        <Connected intent={intent} />
      </ConvexProviderWithAuth>
    </AuthKitProvider>
  );
}
function subscribe(update: () => void) {
  const events = ["hashchange", "popstate", navigateEvent];
  events.forEach((e) => window.addEventListener(e, update));
  return () => events.forEach((e) => window.removeEventListener(e, update));
}
export default function Home() {
  // Fragment changes switch views in place: no reload, back/forward work.
  const intent = useSyncExternalStore(
    subscribe,
    () => workspaceIntent(location.hash, location.search),
    () => false,
  );
  // Entering the workspace from the landing page starts at the top, so the
  // queue is visible. Only that transition scrolls; in-workspace edits,
  // landing anchors and Back keep the browser's own behaviour.
  const previous = useRef(intent);
  useLayoutEffect(() => {
    if (intent && !previous.current)
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    previous.current = intent;
  }, [intent]);
  return (
    <div
      className="bb-view"
      data-view={intent ? "workspace" : "landing"}
      suppressHydrationWarning
    >
      {/* Hard loads of /#case=… hide the server-rendered landing before
          first paint. The script is inert on client renders. */}
      <script
        type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: gateScript }}
      />
      <App intent={intent} />
    </div>
  );
}
