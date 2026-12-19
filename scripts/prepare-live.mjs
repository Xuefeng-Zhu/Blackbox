// Read-only preflight. No secrets or metadata are printed to the terminal.
import { parseEnv } from "node:util";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { normalize, matches, parseEntire } from "../lib/incident.ts";
const cfg = parseEnv(readFileSync(".env.blackbox.local", "utf8"));
function stop(message) {
  console.error(message);
  process.exit(1);
}
const {
  SENTRY_ORG: org,
  SENTRY_PROJECT: project,
  SENTRY_AUTH_TOKEN: token,
  SENTRY_ISSUE_ID: id,
  ENTIRE_REPO: repo,
} = cfg;
if (!org || !project || !token || !repo || !/^\d+$/.test(id || ""))
  stop("Fill in Sentry settings, SENTRY_ISSUE_ID and ENTIRE_REPO.");
const get = async (path) => {
  const url =
    "https://sentry.io/api/0/organizations/" +
    encodeURIComponent(org) +
    "/issues/" +
    id +
    "/" +
    path;
  const response = await fetch(url, {
    headers: { Authorization: "Bearer " + token },
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) stop("Sentry returned HTTP " + response.status);
  return response.json();
};
const issue = await get("?statsPeriod=24h");
if (issue.project?.slug !== project)
  stop("Issue outside the configured Sentry project.");
const incident = normalize(issue, await get("events/latest/"), project);
const sha =
  cfg.ENTIRE_COMMIT ||
  incident.release
    .split(/[^a-f0-9]/i)
    .find((part) => matches(incident.release, part));
if (!sha || !matches(incident.release, sha))
  stop("Sentry needs a release containing the corresponding full commit SHA.");
const result = spawnSync(
  process.execPath,
  ["--experimental-strip-types", "scripts/checkpoint.mjs", repo, sha],
  { encoding: "utf8" },
);
if (result.status !== 0)
  stop(
    "The checkout needs local Entire checkpoint metadata for the Sentry commit.",
  );
const metadata = parseEntire(JSON.parse(result.stdout));
if (metadata.commit !== sha.toLowerCase()) stop("Wrong commit.");
mkdirSync(".blackbox", { mode: 0o700, recursive: true });
const file = ".blackbox/" + metadata.checkpoint + ".json";
writeFileSync(file, result.stdout, { mode: 0o600 });
console.log(
  "Latest Sentry event and Entire checkpoint match. Review " +
    file +
    " before team import.",
);
