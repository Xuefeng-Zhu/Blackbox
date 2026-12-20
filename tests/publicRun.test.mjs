import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { matches } from "../lib/incident.ts";
import {
  event,
  checkpoint,
  decisionReplay,
  controls,
  voice,
  findings,
  publicReport,
} from "../lib/publicRun.ts";

test("public evidence matches the Sentry release and recorded file count", () => {
  assert.ok(matches(event.release, checkpoint.commit));
  assert.equal(new Set(checkpoint.files).size, 7);
  assert.ok(checkpoint.files.includes(event.frame));
  assert.match(voice.answer, /7 changed files/);
  assert.equal(controls[0].code, event.coupon);
  assert.deepEqual(
    controls.map((c) => c.cents),
    [null, 1080, 960],
  );
});
test("the replay uses four ordered, reviewed actions from the coding session", () => {
  assert.equal(checkpoint.decisionReplay, decisionReplay);
  assert.deepEqual(
    decisionReplay.frames.map((f) => f.record),
    [20, 22, 23, 25],
  );
  let previous = 0;
  for (const frame of decisionReplay.frames) {
    const at = Date.parse(frame.at);
    assert.ok(previous < at && at < Date.parse(checkpoint.created));
    if (frame.file) assert.ok(checkpoint.files.includes(frame.file));
    previous = at;
  }
  assert.doesNotMatch(
    JSON.stringify(decisionReplay),
    /session_id|prompt|file_path|tool_use|\/Users\/|@example/i,
  );
});
test("the public question is a 16 kHz mono clip without attached metadata", () => {
  const buf = readFileSync(
    new URL("../public/demo/question.wav", import.meta.url),
  );
  assert.equal(buf.toString("ascii", 0, 4), "RIFF");
  assert.equal(buf.toString("ascii", 8, 16), "WAVEfmt ");
  assert.equal(buf.readUInt16LE(22), 1);
  assert.equal(buf.readUInt32LE(24), 16000);
  assert.equal(buf.toString("ascii", 36, 40), "data");
  assert.equal(buf.readUInt32LE(40), buf.length - 44);
  assert.equal((buf.length - 44) / 32000, 2.46975);
});
test("both exports contain evidence and recorded answers, with no private links", () => {
  for (const lang of ["en", "zh"]) {
    const text = publicReport(lang);
    for (const term of [
      event.issue,
      checkpoint.id,
      checkpoint.commit,
      voice.transcript,
      findings[lang].answer,
      "[Sentry]",
      "[Entire]",
      "gpt-6-luna",
      "AI Decision Replay",
      decisionReplay.revision,
      ...decisionReplay.frames.map((frame) => frame.detail),
    ])
      assert.ok(text.includes(term));
    assert.doesNotMatch(
      text,
      /sentry\.io|convex\.cloud|workos\.com|@gmail|\/Users\/|sk-proj-|sntry[us]_/i,
    );
  }
});
