// Read only the selected session's metadata. Never read the transcript or prompt.
import { execFileSync } from "node:child_process";
import { parseEntire, validCheckpoint } from "../lib/incident.ts";
const [repo, revision = "HEAD", session = "0"] = process.argv.slice(2);
if (
  !repo ||
  !/^(HEAD|[a-f0-9]{7,64})$/i.test(revision) ||
  !/^\d+$/.test(session)
) {
  console.error(
    "Usage: node --experimental-strip-types scripts/checkpoint.mjs REPO [SHA] [SESSION_INDEX]",
  );
  process.exit(1);
}
function git(...args) {
  return execFileSync("git", ["-C", repo, ...args], {
    encoding: "utf8",
    maxBuffer: 2000000,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}
try {
  const [sha, ...ids] = git(
    "show",
    "-s",
    "--format=%H%n%(trailers:key=Entire-Checkpoint,valueonly)",
    revision,
  ).split("\n");
  const id = ids.find(validCheckpoint);
  if (!id) throw Error("No Entire-Checkpoint trailer on this commit.");
  const ref = git(
    "for-each-ref",
    "--format=%(refname)",
    "refs/entire/checkpoints/*/" + id,
  );
  const path = ref
    ? ref + ":"
    : "refs/heads/entire/checkpoints/v1:" +
      id.slice(0, 2) +
      "/" +
      id.slice(2) +
      "/";
  const source = JSON.parse(git("show", path + session + "/metadata.json"));
  if (
    source.checkpoint_id !== id ||
    (source.commit_sha && source.commit_sha !== sha)
  )
    throw Error("Entire metadata does not match this commit.");
  const m = parseEntire({ ...source, commit_sha: sha });
  console.log(
    JSON.stringify(
      {
        checkpoint_id: m.checkpoint,
        commit_sha: m.commit,
        created_at: m.created,
        agent: m.agent,
        files_touched: m.files,
        summary: { intent: m.intent },
      },
      null,
      2,
    ),
  );
} catch (e) {
  console.error(
    e.status
      ? "Cannot read this commit or its local Entire checkpoint. Check the repository and session index."
      : e.message,
  );
  process.exitCode = 1;
}
