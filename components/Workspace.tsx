"use client";
import { useEffect, useState } from "react";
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
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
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
          <Button
            variant="ghost"
            className={cn(tab, "ws-tab-active")}
            aria-current="page"
            aria-haspopup="menu"
            aria-expanded={menu}
            onClick={() => setMenu(true)}
          >
            Incidents
          </Button>
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="ghost" className={tab}>
                Integrations
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader className="pr-8">
                <DialogTitle>Integrations</DialogTitle>
                <DialogDescription className="leading-normal">
                  {team
                    ? "Team Mode reads only your organization's imported incident. Admins import from Sentry, attach Entire metadata and start Daytona runs."
                    : "Demo Mode uses three controlled test events. Two link public Entire checkpoints. BB-CLOCK uses a reviewed Git extract kept on the server. No credentials are needed."}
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
              className="w-[min(360px,calc(100vw-20px))]"
            >
              {team ? (
                <DropdownMenuGroup>
                  <DropdownMenuLabel>
                    Team workspace · isolated
                  </DropdownMenuLabel>
                  <p className="px-2.5 pb-1.5 text-[13px] text-foreground/80">
                    Only your organization&apos;s imported incident is shown.
                  </p>
                </DropdownMenuGroup>
              ) : (
                <>
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Demo incidents</DropdownMenuLabel>
                    <DropdownMenuRadioGroup
                      value={current}
                      onValueChange={(v) => {
                        const id = caseIds.find((c) => c === v);
                        if (id) choose(id);
                      }}
                    >
                      {caseIds.map((id) => (
                        <DropdownMenuRadioItem key={id} value={id}>
                          <span className="grid min-w-0 gap-px">
                            <b className="font-semibold">
                              {demoCases[id].title}
                            </b>
                            <em className="font-mono text-[11.5px] not-italic text-muted-foreground">
                              {demoCases[id].issue} · {demoCases[id].error} ·{" "}
                              {demoCases[id].language}
                            </em>
                          </span>
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuItem onSelect={share}>
                      <Link2 aria-hidden /> Copy link to this case
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link
                        href={demoCases[current].guide ?? "/demo"}
                        prefetch={false}
                      >
                        <Play aria-hidden /> Guided walkthrough
                      </Link>
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </>
              )}
              {canSignIn && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuItem onSelect={() => account.toggle()}>
                      {team ? <LogOut aria-hidden /> : <LogIn aria-hidden />}
                      {team ? "Sign out" : "Team sign in with WorkOS"}
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </nav>
      </header>
      <main className="ws-content">
        {notice && (
          <Alert
            variant="success"
            role="status"
            className="mt-4 flex items-center justify-between gap-3 py-2.5"
          >
            <AlertDescription>{notice}</AlertDescription>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Dismiss"
              className="hover:bg-success/10"
              onClick={() => setNotice("")}
            >
              <X aria-hidden />
            </Button>
          </Alert>
        )}
        {team ? (
          <TeamMode settings={settings} signOut={account!.toggle} />
        ) : (
          <DemoMode openCases={() => setMenu(true)} />
        )}
      </main>
    </div>
  );
}

// Header tabs: underlined in orange when active.
const tab =
  "ws-tab h-full rounded-none px-1 text-[15px] font-medium hover:bg-transparent hover:text-foreground";
