# Blackbox at Build Break

[Open the demo](https://blackbox-buildbreak.vercel.app/#case=coupon) · [README](../README.md) · [Build log](../hackathon.md) · [Official partner list](https://github.com/waynesutton/buildbreak/blob/main/skills/buildbreak/references/partners.md)

**Why did the tests pass when checkout still raised an exception?** Follow the coupon incident from the captured error to the test that expected it. Then check the candidate fix and hand the incident to another engineer.

The first three stops use saved evidence. They require no sign-in, microphone or new sandbox. Live questions, audio and fresh runs use shared quotas. Only the final stop requires a team account.

## Sentry

**Find the failing line.** Open [Unknown coupon at checkout](https://blackbox-buildbreak.vercel.app/#case=coupon) and select **Error** under **Evidence and verification**. The original exception is `UnknownCouponError` at `coupons.py:23`. Compare it with the **Error volume** chart.

Each case has one original Sentry event and 100 controlled repeats. The public chart reads a reviewed snapshot of the counts in 10-second intervals. Those repeats measure test activity. Customer impact cannot be inferred from them. In Team Mode an admin uses **Sync issue** to import or refresh a Sentry issue.

[Import code](../convex/incidents.ts) · [Published counts](../lib/demoVolume.json) · [Volume tests](../tests/demoVolume.test.ts)

## Entire

**Trace the rule back to the coding session.** In **Changes**, compare the [release commit](https://github.com/ffelten/orbit-billing/commit/29fe61172dd583f5adb0220c26563328f964ab38) with checkpoint `d6c619d8c184`. Blackbox matches the full commit SHA. The match identifies the revision, but cannot establish causation.

Choose **Next action** to review four recorded actions. Their numbers refer to lines in the original session transcript.

| Record | What happened |
| --- | --- |
| #20 · Rule | The lookup raised an exception for an unknown code. |
| #22 · Test | The test explicitly expected that exception for `NOPE`. |
| #23 · Edit | A syntax correction preserved the assertion. |
| #25 · Run | The suite passed. It had checked the exception, leaving the caller’s response untested. |

The replay shows reviewed summaries. The [clock case](https://blackbox-buildbreak.vercel.app/#case=clock) has a reviewed Git extract and no Entire checkpoint.

[Checkpoint reader](../scripts/checkpoint.mjs) · [Recorded actions](../lib/publicRun.ts) · [Replay verification](../scripts/verify-replay.mjs)

## Daytona

**Check what changed.** Open **Inputs** and compare the invalid coupon with the two valid coupons. Choose **Full receipt** in Investigation to jump to **Verification**. The original throws. The candidate handles the invalid input and keeps the valid totals at $10.80 and $9.60. Under **Method and generated code**, expand either the candidate or the test.

| Case | What a successful sandbox run checks |
| --- | --- |
| [Coupon](https://blackbox-buildbreak.vercel.app/#case=coupon) | Six Python checks across the original and candidate. Both discounts are preserved. |
| [Billing period](https://blackbox-buildbreak.vercel.app/#case=period) | Six Python checks. Equal start and end dates are rejected before billing. Control amounts are in cents. |
| [Clock](https://blackbox-buildbreak.vercel.app/#case=clock) | Six Node.js checks and six through a temporary Next.js route. The invalid timestamp displays an em dash and HTTP 500 becomes 200. Both valid times are unchanged. |

GPT-6 Luna proposes the inputs and guard subject to the known case data. Blackbox builds the test and runs it in an isolated Daytona sandbox. **Run again** can reuse a result less than ten minutes old. Check the timestamp before reporting a fresh run. The result applies only to the tested inputs. No production patch is deployed.

[Runner](../convex/daytona.ts) · [Stored results](../convex/replays.ts) · [Python tests](../tests/daytona.test.ts) · [Clock tests](../tests/clock.test.ts)

## AssemblyAI

**Try a spoken handoff.** In **Investigation**, choose **Try on-call → Answer → Try live sample**. Use a claim or handoff sample. Wait for the preview, then confirm in a separate turn. The sample audio is synthetic and goes through the live connection. For your own voice, choose **Start live agent** instead.

AssemblyAI detects turns, transcribes speech and synthesizes replies. Blackbox routes evidence questions to GPT-6 Luna and asks for confirmation before changing ownership or status. Use only test data. This call takes place in the browser.

[Voice guide](voice.md) · [Browser agent](../app/demo/LiveAgent.tsx) · [Speech backend](../convex/liveVoice.ts) · [Voice tests](../tests/liveAgent.test.ts)

## Convex

**Watch the handoff arrive.** Open the same demo case in two tabs in one browser profile. In one tab assign it to Casey, then check the other tab’s sidebar and **History**. Change **Acting as** to Casey and filter by **Mine**. Export the incident to inspect the handoff report.

Convex syncs the room, checks for conflicting edits and stores verification results separately. **Copy link** shares the public case. **Invite teammate** grants access to the editable demo room. Demo identities are fictional.

[Room mutations and queries](../convex/demoTriage.ts) · [Schema](../convex/schema.ts) · [Room tests](../tests/demoTriage.test.ts)

## WorkOS

**Check the team boundary.** Authorized testers can choose **Sign in** on the [homepage](https://blackbox-buildbreak.vercel.app/). WorkOS AuthKit signs them in. Convex verifies the organization and role before allowing team operations. Members can manage assignments and status. Admins can import issues and attach checkpoint metadata.

Guests can review the implementation and tests below without an account. The demo role picker never grants WorkOS membership.

[Hosted session](../app/api/session/route.ts) · [Authorization checks](../convex/permissions.ts) · [Session tests](../tests/session.test.ts) · [Cross-organization tests](../tests/services.test.ts)
