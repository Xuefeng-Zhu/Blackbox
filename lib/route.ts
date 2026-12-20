import { caseHash, demoCaseIds } from "./demoTriage";
import { demoCases } from "./demoCases";

// Guest "/" shows the landing page. A case or room fragment, or an auth
// callback code, always opens the workspace directly.
const workspaceFragment = /(?:^#|&)(?:case|room)=/;
const authCallback = /[?&]code=/;
export function workspaceIntent(hash: string, search = "") {
  return workspaceFragment.test(hash) || authCallback.test(search);
}
export const demoEntry = "/" + caseHash("coupon");
// Fired after the workspace logo pushes "/" so the view updates without a
// reload. pushState itself emits no event.
export const navigateEvent = "blackbox:navigate";
// Runs during HTML parsing, before first paint, on hard loads: hides the
// server-rendered landing page when the URL targets the workspace.
export const gateScript =
  "(function(s){var p=s&&s.parentElement;if(p&&(" +
  workspaceFragment +
  ".test(location.hash)||" +
  authCallback +
  '.test(location.search)))p.setAttribute("data-view","workspace")})(document.currentScript)';
// Landing rows for the three public cases. Plain case links, never a room.
export function landingCases() {
  return demoCaseIds.map((id) => ({
    id,
    href: "/" + caseHash(id),
    issue: demoCases[id].issue,
    title: demoCases[id].title,
    error: demoCases[id].error,
    language: demoCases[id].language,
  }));
}
