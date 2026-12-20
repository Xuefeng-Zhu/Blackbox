import test from "node:test";
import assert from "node:assert/strict";
import {
  answer,
  after,
  checkout,
  clock,
  demo,
  deployed,
  patch,
  normalize,
  parseEntire,
  reproduce,
  timeline,
  total,
  matches,
} from "../lib/incident.ts";
const sha = "18ac".repeat(10);
const m = {
  checkpoint_id: "47b0594b1a0c",
  commit_sha: sha,
  summary: { intent: "Test" },
  files_touched: ["a.js"],
  prompt: "PRIVATE",
};
test("replay compares three policies on the same trace", () => {
  assert.deepEqual(reproduce(), {
    requests: 1440,
    broken: 416,
    timeoutOnly: 149,
    fixed: 6,
  });
  assert.equal(total(after), reproduce().broken);
});
test("checkout separates timeout, retry and permanent failures", () => {
  assert.equal(checkout([300], deployed), true);
  assert.equal(checkout([301, 100], deployed), false);
  assert.equal(checkout([560], patch), true);
  assert.equal(checkout([1200, 90], patch), true);
  assert.equal(checkout([1200, 1500, 1], patch), false);
});
test("Entire extraction keeps only the intended session fields", () => {
  const parsed = parseEntire(m);
  assert.equal(parsed.intent, "Test");
  assert.ok(!JSON.stringify(parsed).includes("PRIVATE"));
  assert.ok(parseEntire({ ...m, checkpoint_id: "01ARZ3NDEKTSV4RRFFQ69G5FAV" }));
  assert.throws(() => parseEntire({ ...m, checkpoint_id: "unknown" }));
  assert.throws(() => parseEntire({ ...m, commit_sha: "deadbee" }));
});
test("linking requires a full SHA token", () => {
  assert.ok(matches("shop@" + sha + "+02", sha));
  assert.ok(!matches(sha.slice(0, 7), sha));
  assert.ok(!matches("f" + sha, sha));
  assert.ok(!matches("v1", "v1"));
});
test("Sentry issue normalization isolates display fields and hourly counts", () => {
  const data = normalize(
    {
      shortId: "BUG-1",
      title: "Timeout",
      stats: { "24h": [[1700000000, 4], [0, -1], null] },
    },
    {
      dateCreated: demo.time,
      release: { version: sha },
      tags: [{ key: "environment", value: "preview" }],
      user: "PRIVATE",
    },
    "site",
  );
  assert.equal(data.environment, "preview");
  assert.deepEqual(data.counts, [4]);
  assert.equal(data.release, sha);
  assert.equal(timeline(data).length, 1);
  assert.ok(!JSON.stringify(data).includes("PRIVATE"));
  assert.match(answer("test", data, false), /No replay/);
  assert.throws(() => normalize({}, {}, "site"));
});
test("answers distinguish observations, hypotheses and test results", () => {
  assert.match(answer("How many errors?", demo, false), /416/);
  assert.match(answer("验证", demo, false), /Run Verify/);
  assert.match(answer("验证", demo, true), /410/);
  assert.match(
    answer("why did latency go up?", demo, true),
    /no provider telemetry/,
  );
  assert.equal(clock(demo.time), "14:32:00");
  assert.equal(clock(9000000000000000), "—");
});
