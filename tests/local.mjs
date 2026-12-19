import { ConvexClient, ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api.js";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import test from "node:test";

// Only exercise a disposable room on a local backend.
const url = "http://127.0.0.1:3210";
const client = new ConvexHttpClient(url);
test("a second Convex client observes verification and reset", async () => {
  const observer = new ConvexClient(url);
  const room = randomUUID();
  const seen = [];
  let finish;

  const stop = observer.onUpdate(api.incidents.trial, { room }, (result) => {
    seen.push(result?.fixed ?? null);
    finish();
  });
  const wait = () =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(Error("Subscription timed out")),
        5000,
      );
      finish = () => {
        clearTimeout(timer);
        resolve();
      };
    });
  try {
    await wait();
    const verified = wait();
    await client.mutation(api.incidents.verify, { room, reset: false });
    await verified;
    assert.equal(
      await client.query(api.incidents.trial, { room: randomUUID() }),
      null,
    );
    const reset = wait();
    await client.mutation(api.incidents.verify, { room, reset: true });
    await reset;
    assert.deepEqual(seen, [null, 6, null]);
  } finally {
    stop();
    await observer.close();
  }
});
test("anonymous viewers see no team data", async () => {
  assert.equal(await client.query(api.incidents.team, {}), null);
});
