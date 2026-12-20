"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import {
  Check,
  ChevronDown,
  LogIn,
  LogOut,
  Play,
  Plug,
  RotateCcw,
  X,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { api } from "@/convex/_generated/api";
import { demoCases, readCase, type CaseId } from "@/lib/demoCases";
import DemoMode from "./DemoMode";
import { navigateEvent } from "@/lib/route";
import { DemoResetDialog, type DemoMenu, type ResetResult } from "./DemoTriage";
import { QueueRevealContext, createQueueReveal } from "./QueueLayout";
import TeamMode from "./TeamMode";

type Account = { signedIn: boolean; toggle: () => void };
// One workspace at /. Anonymous visitors get Demo Mode with the three public
// incidents. A WorkOS session switches to Team Mode, which never renders demo
// cases. The parent keys this component by account, so state never carries over.
export default function Workspace({ account }: { account?: Account }) {
  const settings = useQuery(api.incidents.settings);
  const team = !!account?.signedIn;
  const [menu, setMenu] = useState(false);
  const [current, setCurrent] = useState<CaseId>("coupon");
  const [notice, setNotice] = useState<{
    text: string;
    tone: "success" | "destructive";
  } | null>(null);
  const canSignIn = !!account && !!settings?.workos;
  // Filled by the mounted incident queue; "Incidents" reveals it.
  const [queue] = useState(createQueueReveal);
  const menuButton = useRef<HTMLButtonElement>(null);
  // Demo Mode reports its room and reset state for the menu.
  const [demo, setDemo] = useState<DemoMenu | null>(null);
  // Room the reset confirmation was opened for. A room switch cancels it.
  const [confirmRoom, setConfirmRoom] = useState<string | null>(null);
  if (confirmRoom && confirmRoom !== demo?.room) setConfirmRoom(null);
  const resetChosen = useRef(false);
  // Integrations: a header tab, or a menu item on phones (<= 650 px).
  const [integrations, setIntegrations] = useState(false);
  const integrationsChosen = useRef(false);
  const integrationsTab = useRef<HTMLButtonElement>(null);
  const canReset = !!demo?.room && demo.ready && !demo.busy;
  useEffect(() => {
    const sync = () => setCurrent(readCase(location.hash));
    const frame = requestAnimationFrame(sync);
    window.addEventListener("hashchange", sync);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", sync);
    };
  }, []);
  function resetDone(result: ResetResult) {
    setNotice(
      result === "done"
        ? {
            text: "Demo triage reset for all three cases. Verification results and chat stay.",
            tone: "success",
          }
        : result === "stale"
          ? {
              text: "The demo room changed, so nothing was reset.",
              tone: "destructive",
            }
          : {
              text: "Could not reset demo triage. Try Reset demo again from the workspace menu.",
              tone: "destructive",
            },
    );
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
      <header className="border-b bg-background">
        <nav aria-label="Workspace" className="ws-bar">
          <Link
            href="/"
            prefetch={false}
            className="ws-brand"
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
          {/* Shows and focuses the incident sidebar (or opens its sheet). */}
          <Button
            variant="ghost"
            className={cn(tab, "ws-tab-active ws-tab-incidents")}
            aria-current="page"
            onClick={queue.reveal}
          >
            Incidents
          </Button>
          <Dialog open={integrations} onOpenChange={setIntegrations}>
            <DialogTrigger asChild>
              <Button
                ref={integrationsTab}
                variant="ghost"
                className={cn(tab, "ws-tab-integrations")}
              >
                Integrations
              </Button>
            </DialogTrigger>
            <DialogContent
              onCloseAutoFocus={(e) => {
                // Opened from the menu on phones, where the tab is hidden.
                if (integrationsTab.current?.getClientRects().length) return;
                e.preventDefault();
                menuButton.current?.focus();
              }}
            >
              <DialogHeader className="pr-8">
                <DialogTitle>Integrations</DialogTitle>
                <DialogDescription className="leading-normal">
                  {team
                    ? "Team Mode reads only your organization's imported incidents. Admins import from Sentry, attach Entire metadata and start Daytona runs."
                    : "Demo Mode uses three controlled test issues, including their later controlled repeat events. Two link public Entire checkpoints. BB-CLOCK uses a reviewed Git extract kept on the server. No credentials are needed."}
                </DialogDescription>
              </DialogHeader>
              <Table className="text-sm">
                <TableBody className="border-t">
                  {statuses.map(([name, status]) => (
                    <TableRow key={name}>
                      <TableHead
                        scope="row"
                        className="h-auto py-2.5 pl-0 font-semibold text-foreground"
                      >
                        {name}
                      </TableHead>
                      <TableCell className="py-2.5 pr-0 text-right text-[13px] text-muted-foreground">
                        {status}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {canSignIn ? (
                <Button
                  variant="outline"
                  className="w-fit"
                  onClick={account.toggle}
                >
                  {team ? "Sign out" : "Sign in with WorkOS"}
                </Button>
              ) : (
                <p className="text-sm text-muted-foreground">
                  To enable Team Mode, follow the WorkOS setup in README.md. No
                  credentials are needed for Demo Mode.
                </p>
              )}
              <DialogFooter className="items-center gap-1.5 border-t pt-4 text-[13px] text-muted-foreground sm:justify-start">
                <Check size={15} aria-hidden />{" "}
                {team ? "Team Mode · isolated" : "Demo Mode"}
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <DropdownMenu open={menu} onOpenChange={setMenu}>
            <DropdownMenuTrigger asChild>
              <Button
                ref={menuButton}
                variant="outline"
                className="ws-workspace"
                aria-label={(team ? "Team" : "Demo") + " workspace menu"}
              >
                <span className="ws-workspace-label">
                  {team ? "Team" : "Demo"} workspace
                </span>
                <ChevronDown data-icon="inline-end" aria-hidden />
                <Avatar className="ws-avatar" aria-hidden>
                  <AvatarFallback>{team ? "T" : "D"}</AvatarFallback>
                </Avatar>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="w-[min(300px,calc(100vw-20px))]"
              onCloseAutoFocus={(e) => {
                // Open Integrations or the reset confirmation once the menu
                // has closed.
                if (integrationsChosen.current) {
                  integrationsChosen.current = false;
                  e.preventDefault();
                  setIntegrations(true);
                  return;
                }
                if (!resetChosen.current) return;
                resetChosen.current = false;
                if (!demo?.room) return;
                e.preventDefault();
                setConfirmRoom(demo.room);
              }}
            >
              {team ? (
                <>
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="flex items-center gap-2">
                      <Check className="size-4 text-brand" aria-hidden />
                      Team workspace · isolated
                    </DropdownMenuLabel>
                    <p className="px-2.5 pb-1.5 text-[13px] text-foreground/80">
                      Only your organization&apos;s imported incidents are
                      shown.
                    </p>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuItem onSelect={() => account!.toggle()}>
                      <LogOut aria-hidden /> Sign out
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </>
              ) : (
                <>
                  <DropdownMenuLabel className="flex items-center gap-2">
                    <Check className="size-4 text-brand" aria-hidden />
                    Demo workspace
                    <span className="sr-only"> (current)</span>
                  </DropdownMenuLabel>
                  {canSignIn && (
                    <DropdownMenuItem onSelect={() => account.toggle()}>
                      <LogIn aria-hidden /> Sign in to Team workspace
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    {/* BB-CLOCK has no guide: say where the link goes. */}
                    <DropdownMenuItem asChild>
                      <Link
                        href={demoCases[current].guide ?? "/demo"}
                        prefetch={false}
                      >
                        <Play aria-hidden />{" "}
                        {demoCases[current].guide
                          ? "Guided walkthrough"
                          : "Coupon walkthrough"}
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={!canReset}
                      onSelect={() => {
                        resetChosen.current = true;
                      }}
                    >
                      <RotateCcw aria-hidden /> Reset demo
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </>
              )}
              {/* Phones: the Integrations tab is hidden, so it lives here. */}
              <DropdownMenuGroup className="hidden [@media(max-width:650px)]:block">
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={() => {
                    integrationsChosen.current = true;
                  }}
                >
                  <Plug aria-hidden /> Integrations
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </nav>
      </header>
      <main className="ws-content">
        {notice && (
          <Alert
            variant={notice.tone}
            role="status"
            className="mt-4 flex items-center justify-between gap-3 py-2.5"
          >
            <AlertDescription>{notice.text}</AlertDescription>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Dismiss"
              className={
                notice.tone === "success"
                  ? "hover:bg-success/10"
                  : "hover:bg-destructive/10"
              }
              onClick={() => setNotice(null)}
            >
              <X aria-hidden />
            </Button>
          </Alert>
        )}
        <QueueRevealContext value={queue}>
          {team ? (
            <TeamMode settings={settings} signOut={account!.toggle} />
          ) : (
            <DemoMode onMenu={setDemo} />
          )}
        </QueueRevealContext>
        {!team && (
          <DemoResetDialog
            room={confirmRoom}
            menu={demo}
            onClose={() => setConfirmRoom(null)}
            onResult={resetDone}
            returnFocus={() => menuButton.current?.focus()}
          />
        )}
      </main>
    </div>
  );
}

// Header tabs: underlined in orange when active.
const tab =
  "ws-tab h-full rounded-none px-1 text-[15px] font-medium hover:bg-transparent hover:text-foreground";
