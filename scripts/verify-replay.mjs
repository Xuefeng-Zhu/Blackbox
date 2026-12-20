// Optional provenance check against a local orbit-billing clone with the
// public Entire checkpoints branch fetched. No session text is printed.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import {
  checkpoint,
  decisionReplay as replay,
  event,
} from "../lib/publicRun.ts";

function git(...args) {
  return execFileSync(
    "git",
    ["-C", process.argv[2] ?? ".blackbox/billing.git", ...args],
    { encoding: "utf8", env: { ...process.env, GIT_NO_LAZY_FETCH: "1" } },
  );
}
const id = checkpoint.id;
assert.equal(
  git(
    "show",
    "-s",
    "--format=%(trailers:key=Entire-Checkpoint,valueonly)",
    checkpoint.commit,
  ).trim(),
  id,
);
assert.equal(event.release.split("@")[1], checkpoint.commit);
const prefix =
  replay.revision +
  ":" +
  id.slice(0, 2) +
  "/" +
  id.slice(2) +
  "/" +
  replay.session +
  "/";
const metadata = JSON.parse(git("show", prefix + "metadata.json"));
assert.equal(metadata.checkpoint_id, id);
assert.equal(metadata.agent, checkpoint.agent);
assert.equal(Date.parse(metadata.created_at), Date.parse(checkpoint.created));
const rows = git("show", prefix + "transcript.jsonl").split("\n");
const [rule, test, edit, run] = replay.frames.map((frame) => {
  const row = JSON.parse(rows[frame.record - 1]);
  assert.equal(row.ts, frame.at);
  const call = row.content.find((item) => item.name === frame.tool);
  assert.ok(
    call?.result?.status === "success",
    "Missing successful action #" + frame.record,
  );
  if (frame.file) assert.ok(call.input.file_path.endsWith("/" + frame.file));
  return call;
});
const atCommit = (file) => git("show", checkpoint.commit + ":" + file);
assert.ok(rule.input.content === atCommit(event.frame));
assert.ok(
  rule.input.content
    .split("\n")
    [event.line - 1].includes("raise UnknownCouponError"),
);
assert.ok(
  test.input.content.includes("with pytest.raises(UnknownCouponError)"),
);
assert.equal(edit.input.old_string.trim(), 'apply_coupon(1000, "NOPE"):');
assert.equal(edit.input.new_string.trim(), 'apply_coupon(1000, "NOPE")');
assert.ok(
  test.input.content.replace(edit.input.old_string, edit.input.new_string) ===
    atCommit(replay.frames[1].file),
);
assert.ok(run.input.command.startsWith("uv run pytest -q"));
assert.ok(/^\.{71}\s+\[100%\]$/.test(run.result.output.trim()));
console.log(
  "Verified release, checkpoint, four actions, committed files and pytest output.",
);
