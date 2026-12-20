# Blackbox

Investigate a production error alongside the AI-assisted change that may have caused it. Blackbox separates release evidence from the results of a controlled test.

[Try the public investigation](https://blackbox-buildbreak.vercel.app/demo) without signing in. Inspect the captured coupon exception, compare the Sentry release with the [public commit](https://github.com/ffelten/orbit-billing/commit/29fe61172dd583f5adb0220c26563328f964ab38), play the original synthesized question, and inspect the recorded AssemblyAI transcript and GPT-6 Luna answers. Select an evidence citation to revisit its source. Compare three inputs and download the Markdown report.

Choose **AI decisions** to replay four Claude Code actions from the public [orbit-billing repository](https://github.com/ffelten/orbit-billing). The test expects an exception for an unknown coupon. Ask GPT-6 Luna “Why did the tests pass if Sentry caught an error?” from any step. The report includes the reviewed actions and recorded answers and excludes your conversation.

The replay uses session 0 of Entire checkpoint `d6c619d8c184`. Its four records are numbered by line in `transcript.jsonl`. To verify the summaries locally, run `node --experimental-strip-types scripts/verify-replay.mjs /path/to/orbit-billing` with the source commit and the full `entire/checkpoints/v1` history available locally. Only summaries are included in the demo and its model context. This reads an existing public checkpoint and does not create a session in your Entire account.

The replay uses reviewed test fields in `lib/publicRun.ts` and a PCM copy of the test clip in `public/demo/question.wav`. The English follow-up was recorded separately against the same incident. Two valid coupons were checked locally against the same revision. Only the rejected coupon generated a Sentry event. The public action cannot query team incidents. Only an explicit live question triggers paid inference.

[Open the workspace](https://blackbox-buildbreak.vercel.app/) for the separate synthetic checkout simulation. Live imports and questions about private incidents require membership in the WorkOS test organization.

## Hosted demo

Vercel builds the frontend from `main`. Only the production build for this project's verified Vercel domain gets the public browser settings in `next.config.ts`. The team workspace uses WorkOS PKCE and a same-origin Next.js route. Secure, HttpOnly session cookies keep the refresh token out of JavaScript. Convex validates the access token and checks team roles. Use only test data with this staging organization.

To enable live questions on `/demo`, set `PUBLIC_DEMO_QA=enabled` and `OPENAI_API_KEY` on the Convex deployment. Remove the flag to disable public inference while keeping recorded answers available. The action sends the reviewed evidence, the question (up to 500 characters) and the previous question to OpenAI with `store: false`. Avoid entering private details. The page keeps up to eight exchanges in memory until cleared or reloaded.

Convex counts attempts, including provider failures. The rolling limits are 5 per minute per tab ID and 12 per minute, 120 per day and 1,000 per 30 days across the deployment. The quota table contains timestamps and recent random tab IDs. Set provider spending limits separately.

Deploy Convex functions separately from the frontend. Keep provider secrets in the Convex deployment settings. Configure the exact application origin for CORS and the root URL for both sign-in and sign-out redirects in WorkOS.

## Run locally

Use Node 24 and npm. In a fresh checkout, run the following commands.

```sh
npm ci
CONVEX_AGENT_MODE=anonymous npm run dev
```

The first run downloads the Convex local backend, writes local configuration to the ignored .env.local file and starts Next.js on [127.0.0.1:3000](http://127.0.0.1:3000). Use a fresh checkout without a previously configured Convex deployment for local-only development. Keep the process running while testing.

1. Open **Replay incident**. Expand timeline events to inspect the simulated checkpoint, release and error.
2. Ask **What changed?** or **How many errors?**. Guests use deterministic lookup. Signed-in team members with OpenAI enabled use the model identified under each answer.
3. Open **Demo workspace → Copy room link** in a second tab. Choose **Verify fix** to compare the same simulated requests against three policies. Anyone with the room link can reset this result.
4. Choose **Export** for a Markdown incident report. It contains the displayed incident and evidence. Review team reports before sharing them.

All INC-042 records, including its abbreviated commit and checkpoint, are synthetic. The post-deploy fixture generates 40 requests per 30-second bucket for 18 minutes, with latencies chosen to reproduce the displayed distribution. The script counts 416 failures on the 300 ms policy, 149 with a one-second timeout and six with an additional retry. This is a controlled illustration, not a measurement of a production service. No code from a connected repository executes. No payments are made.

## Optional team workspace

The demo runs without accounts. Team mode keeps one current issue snapshot for one configured WorkOS organization. Importing another issue replaces it. Only an organization admin can sync an issue or attach a checkpoint. Members can inspect the shared snapshot and use voice input.

### Local setup and live test

1. Copy `.env.blackbox.example` to `.env.blackbox.local`, set mode 600 and fill in the private file once. Keep the file out of Git and chat. Use the same WorkOS staging organization and Sentry project throughout. See the sections below for the fields. The local helper replaces the manual copying steps.
2. With local Convex running, use `npm run check:local` for a presence check, then `npm run connect:local`. Only completed groups are piped to local Convex. The script skips empty fields and refuses conflicting backend values. For WorkOS it installs the JWT template and writes the public frontend settings to .env.development.local. Restart Next.js if needed.
3. Supply a numeric `SENTRY_ISSUE_ID` and a local path in `ENTIRE_REPO`. The latest Sentry event must have a release with a full commit SHA. The optional `ENTIRE_COMMIT` restricts matching to that SHA. Run `npm run prepare:live` to check the release against a local Entire checkpoint. Review the resulting file in the Git-ignored .blackbox directory.
4. In Integrations sign in as a WorkOS admin and sync that issue. Import the reviewed metadata file. Recheck the displayed release and checkpoint. On another signed-in client, select the team incident under Incidents.
5. Record or upload a question such as “Which files changed and what evidence is still missing?” Check the AssemblyAI transcript, then send. Confirm the returned model ID and compare the citations with Sentry and Entire. A rule-based response or a simulated test does not pass this live check.

### OpenAI

Set `OPENAI_API_KEY` on the Convex backend, with permission to create Responses. The default model is GPT-6 Luna (`gpt-6-luna`), configurable via `OPENAI_MODEL`. The action sends the question and selected evidence (issue, error title, project, environment, timestamps, volume, release and optional checkpoint details) to OpenAI with `store: false`. Common sensitive patterns are masked, but review what you import and use only approved test data. Authentication and organization checks precede provider calls. Model failures surface as errors. A checkpoint link is evidence of a change, not a root cause determination.

### WorkOS and Convex

1. Configure an AuthKit browser client with the application origin allowed for CORS, a redirect to the application root, and a sign-out redirect. Use the same hostname everywhere. The local default is `http://127.0.0.1:3000/`.
2. Set `WORKOS_CLIENT_ID` and `WORKOS_ORG_ID` in the Convex backend environment. Enable the standard organization ID and role claims. The role slug for writes is `admin`.
3. Copy `config/auth.config.ts.example` to `convex/auth.config.ts` after setting the client ID. Convex requires the variable as soon as it loads that file. The template configures WorkOS JWT verification for Convex.
4. Add `NEXT_PUBLIC_WORKOS_CLIENT_ID` and `NEXT_PUBLIC_WORKOS_REDIRECT_URI` to the frontend environment and restart the development command. Only the public client ID and redirect URI belong in these variables. Use **Integrations** to sign in.

### Sentry

Set backend variables `SENTRY_ORG` and `SENTRY_PROJECT` to the allowed slugs and `SENTRY_AUTH_TOKEN` to a read-only token for the issue and event APIs. Choose **Integrations → Sync issue** with a numeric Sentry issue ID. The backend requests [issue details](https://docs.sentry.io/api/events/retrieve-an-issue/) and the [latest event](https://docs.sentry.io/api/events/retrieve-an-issue-event/), then stores selected fields and available hourly counts. Sync again to refresh. This is manual import, with no background monitoring. Titles and file paths can still contain sensitive content.

### Entire

Use a checkout with a local [Entire checkpoint](https://github.com/entireio/cli) for the deployed commit. To export the first session of its HEAD commit, run from Blackbox:

```sh
node --experimental-strip-types scripts/checkpoint.mjs /path/to/checkout HEAD 0 > /tmp/blackbox-metadata.json
```

Alternatively supply an explicit commit SHA and session index. The script reads the commit trailer and local checkpoint metadata from the Git refs or v1 branch layout. It never reads the prompt or transcript. Inspect the exported JSON before selecting it in **Integrations**. You can also import session metadata.json directly if it contains the commit SHA. Blackbox retains the checkpoint ID, agent, full commit, timestamp, up to 40 paths and an optional intent excerpt. A link requires a complete SHA in the Sentry release string. The uploaded file is an admin assertion, not proof of origin or causation.

### AssemblyAI

Set `ASSEMBLYAI_API_KEY` in the Convex backend. Signed-in organization members can tap the microphone to record a question, then tap again to stop. Recording stops automatically after 20 seconds. The clip goes to AssemblyAI for transcription. Alternatively attach a short audio file under 1.5 MB. Review the text before sending a question. Blackbox does not save the clip or transcript in its database.

## Verification

```sh
npm test
npm run test:services
npm run lint
npm run build
# With local Convex running on port 3210
node --test tests/local.mjs
```

The integration tests use a disposable demo room and a separate realtime subscriber. The service tests use an in-memory Convex backend, simulated identities and mocked HTTP responses. Set BLACKBOX_TEST_METADATA to a reviewed Entire session metadata file to exercise the same flow with real metadata. The automated suite does not use external partner accounts. The patch simulator is only enabled on INC-042. For team incidents the report explicitly leaves reproduction open.
