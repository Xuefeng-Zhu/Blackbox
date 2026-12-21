# Blackbox

**From a Sentry alert to a verified candidate fix and a handoff.** Blackbox gives on-call engineers one workspace to claim an incident, trace the release, reproduce the failure and compare a proposed fix against the original behavior.

[Open demo](https://blackbox-buildbreak.vercel.app/#case=coupon) · [Watch the 90-second demo on YouTube](https://youtu.be/tygcOcfcDoo) · [Judge walkthrough](docs/sponsors.md) · [Run locally](#run-locally) · [Build log](hackathon.md)

## Build Break sponsors

Blackbox uses six [Build Break partners](https://github.com/waynesutton/buildbreak/blob/main/skills/buildbreak/references/partners.md). Each one supports a step in the incident workflow.

| Sponsor | What Blackbox uses it for | Where to see it |
| --- | --- | --- |
| **[Sentry](https://sentry.io/)** | Captures the exception, release and failing line. | [Error volume and original event](docs/sponsors.md#sentry) |
| **[Entire](https://entire.io/)** | Connects the release commit to the coding session that produced it. | [Four recorded coding actions](docs/sponsors.md#entire) |
| **[Daytona](https://daytona.io/)** | Runs the original and candidate on the same three inputs in an isolated sandbox. | [Python and Next.js results](docs/sponsors.md#daytona) |
| **[AssemblyAI](https://www.assemblyai.com/)** | Detects spoken turns, transcribes questions and voices the replies. | [Browser call and voice handoff](docs/sponsors.md#assemblyai) |
| **[Convex](https://www.convex.dev/)** | Syncs incident ownership and status, runs backend actions and stores verification results. | [Two-tab handoff](docs/sponsors.md#convex) |
| **[WorkOS](https://workos.com/)** | Signs in team members with AuthKit and supplies organization and role claims for access checks. | [Team Mode](docs/sponsors.md#workos) |

## Try an incident

No account is required for Demo Mode. Start with the coupon case to see why a passing test can still leave checkout unable to handle an exception. For a before-and-after HTTP result, open the clock case.

| Incident | Evidence | What the sandbox checks |
| --- | --- | --- |
| [Unknown coupon](https://blackbox-buildbreak.vercel.app/#case=coupon) | Sentry and an Entire checkpoint | Reject an unknown code and preserve the two known discounts |
| [Subscription period](https://blackbox-buildbreak.vercel.app/#case=period) | Sentry and an Entire checkpoint | Handle an invalid date range and preserve valid billing results |
| [Blackbox clock](https://blackbox-buildbreak.vercel.app/#case=clock) | Sentry and a reviewed Git extract | Render an em dash for an invalid timestamp in Node.js and a temporary Next.js route |

Use the left sidebar to search, filter and switch incidents. Collapse it for more room to investigate. On a phone, open the incident list above the detail view and select a case to close the drawer.

Use **Replay incident** to step through the timeline. Use **Generate and test** for the first Daytona verification. Afterward, **Run again** requests another check. A run from the last 10 minutes can be reused. Ask a follow-up in the investigation panel. **Export** downloads Markdown for the selected incident, including live questions. Review it before sharing.

Choose **Sign in** on the homepage or **Sign in to Team workspace** in the workspace menu to open a shared incident queue for the configured WorkOS organization. An admin can import Sentry issues. Members can claim incidents, hand them off and update their status. Signing out returns to the public homepage.

## Work an incident from alert to handoff

1. Open the [clock incident](https://blackbox-buildbreak.vercel.app/#case=clock). In a new demo room, Avery is on call and this incident has no owner. Choose **Assign to me**, then **Investigating**.
2. **Trace the failure.** Under **Evidence and verification**, open **Error** to locate the exception. **Changes** shows the reviewed Git extract for the clock case or the coding session linked to a Python release. Open **Inputs** to see the timestamp that triggered the exception and the two valid timestamps.
3. **Check the fix.** Choose **Full receipt** to open the **Verification** tab or **Generate and test** to start the first run. Compare **Original** and **Candidate** for the invalid timestamp. Check that both valid timestamps still show the same times. The receipt lists how many checks ran in Node.js and through a Next.js route. **Method and generated code** opens by default. Expand the candidate and its test separately to inspect them. Passing these checks does not deploy a change or establish production recovery.
4. **Hand off the investigation.** Reassign the incident to **Casey**. Switch **Acting as** to Casey in a second tab, then filter by **Mine**. Use **Export** to save the incident evidence, verification results and recent changes. Review the report before sharing it.
5. **Track the outcome.** In the demo, try **Mitigated**, then **Resolved**. The selected incident stays on screen when it drops out of the active queue. Open **History** to review the changes. **Reopen** puts it back.

**Demo workspace → Reset demo** asks for confirmation before it restores the starting assignments and statuses of all three cases for everyone in the room. It leaves the sandbox receipts and questions alone.

By default, tabs in one browser profile share a demo room. **Invite teammate** copies a link that lets anyone with it edit the room using fictional roles. Share it only with people you want to collaborate with. **Copy link** next to **Export** shares only the selected case without granting access to the room. **Leave room** returns a guest to their own queue. Room data contains the three cases' triage state and up to 20 recent changes per case. Questions, voice recordings and WorkOS team data are excluded. Demo roles are simulated, and status changes do not update Sentry or deploy a fix.

A room returns to its starting state after three days without updates. Convex stores at most 500 demo rooms and permits up to 30 changes per room in a rolling minute. The browser stores a random room ID locally. Opening an invite does not replace it. With local storage disabled, the personal room lasts only until the next page load.

## Voice and guided investigations

Choose **Try on-call → Answer → Try live sample** to try AssemblyAI in the browser without a microphone. For your own audio, choose **Start live agent**. Ask why the tests passed, then try a handoff. Review and confirm the proposed change before it takes effect.

[English and Mandarin voice commands](docs/voice.md#run-the-handoff-by-voice) · [Guided replay](docs/voice.md#guided-demo-with-sentry-entire-and-daytona) · [Optional phone setup](docs/operations.md#optional-real-phone-calls)

## How to read the event chart

The three demo issues have 101 events each. The striped bar marks the original event. The orange bars show another 100 exceptions from a controlled test run at varying rates. Each bar covers 10 seconds from the start of the repeat run. The gap between the original and the repeats is outside this scale. Focus a bar and use the arrow keys to read the rate.

The published snapshot in `lib/demoVolume.json` contains only dates, bucket sizes and counts checked against Sentry. The chart, live Q&A and Markdown exports read the same data. The recorded walkthroughs describe the original incident. Team Mode continues to use the organization’s own imported issue statistics.

## Hosted demo

See [hosting and service configuration](docs/operations.md) for deployment, quotas, data handling, supported modules and [TypeScript and Next.js verification](docs/operations.md#typescript-and-nextjs-verification). The browser demo uses shared results. Requesting a new sandbox, live voice or live Q&A can consume provider quota.

## Run locally

Use Node 24 and npm. In a fresh checkout, run the following commands.

```sh
npm ci
CONVEX_AGENT_MODE=anonymous npm run dev
```

The first run downloads the Convex local backend, writes local configuration to the ignored .env.local file and starts Next.js on [127.0.0.1:3000](http://127.0.0.1:3000). Use a fresh checkout without a previously configured Convex deployment for local-only development. Keep the process running while testing.

Open the homepage and select **Open demo**. Live questions, voice and sandbox verification require their respective Convex settings. Use **Export** to save the current case.

### Interface components

The landing page, workspace and guided demos share shadcn/ui components in `components/ui`. Radix handles tabs, menus, selections, keyboard navigation and the mobile incident drawer. Extend the shared variants for new controls. The black, white and orange palette lives in `app/globals.css`, with matching Tailwind utilities in `tailwind.config.ts`. Demo and Team use the same `QueueControls` and `TriageControls` with separate data sources.

## Optional team workspace

Each imported Sentry issue has a separate record in Convex. The queue is restricted to one configured WorkOS organization. Guest investigations and team records are separate.

1. As an admin, open **Imports and on-call**, enter the numeric Sentry issue ID and choose **Sync issue**. Repeat for another issue. Syncing an existing issue refreshes its evidence and preserves ownership and status. An attached Entire checkpoint is retained only while the release SHA matches.
2. Select an incident and choose **Assign to me**, **Unassign** or **Reassign**. The picker lists teammates who have opened this workspace. It uses a teammate alias when the identity lacks a suitable display name.
3. Set **Open**, **Investigating**, **Mitigated** or **Resolved**. The active queue excludes resolved incidents. Select **Resolved** in the status filter to review or reopen them. These are Blackbox workflow changes. They do not change the Sentry issue or deploy a fix.
4. Search by issue ID, title, environment, error or owner. Filter by **Mine** or **Unassigned**. Other clients receive updates through Convex. If another member updates the same incident first, review the latest state before retrying.
5. Open **History** to review the last 12 changes to ownership and status. Blackbox retains up to 50 changes per incident. Verify the selected incident's evidence and latest matching Daytona result before exporting a handoff.

### Local setup and live test

1. Copy `.env.blackbox.example` to `.env.blackbox.local`, set mode 600 and fill in the private file once. Keep the file out of Git and chat. Use the same WorkOS staging organization and Sentry project throughout. See the sections below for the fields. The local helper replaces the manual copying steps.
2. With local Convex running, use `npm run check:local` for a presence check, then `npm run connect:local`. Only completed groups are piped to local Convex. The script skips empty fields and refuses conflicting backend values. For WorkOS it installs the JWT template and writes the public frontend settings to .env.development.local. Restart Next.js if needed.
3. Supply a numeric `SENTRY_ISSUE_ID` and a local path in `ENTIRE_REPO`. The latest Sentry event must have a release with a full commit SHA. The optional `ENTIRE_COMMIT` restricts matching to that SHA. Run `npm run prepare:live` to check the release against a local Entire checkpoint. Review the resulting file in the Git-ignored .blackbox directory.
4. Use **Sign in** on the homepage to enter as a WorkOS admin and sync that issue. Import the reviewed metadata file. Recheck the displayed release and checkpoint. Check that the imported incident appears on a second signed-in client.
5. Record a question such as “Which files changed and what evidence is still missing?” Check the AssemblyAI transcript, then send. Confirm the returned model ID and compare the citations with Sentry and Entire. A rule-based response or a simulated test does not pass this live check.

### OpenAI

Set `OPENAI_API_KEY` on the Convex backend, with permission to create Responses. The default model is GPT-6 Luna (`gpt-6-luna`), configurable via `OPENAI_MODEL`. The action sends the question and selected evidence (issue, error title, project, environment, timestamps, volume, release and optional checkpoint details) to OpenAI with `store: false`. Common sensitive patterns are masked, but review what you import and use only approved test data. Authentication and organization checks precede provider calls. Model failures surface as errors. A checkpoint link is evidence of a change, not a root cause determination.

### WorkOS and Convex

1. Configure an AuthKit browser client with the application origin allowed for CORS, a redirect to the application root, and a sign-out redirect. Use the same hostname everywhere. The local default is `http://127.0.0.1:3000/`.
2. Set `WORKOS_CLIENT_ID` and `WORKOS_ORG_ID` in the Convex backend environment. Enable the standard organization ID and role claims. The role slug for writes is `admin`.
3. The checked-in [Convex auth configuration](convex/auth.config.ts) enables WorkOS JWT verification when the client ID is set. Leave the ID unset for local guest-only use.
4. Add `NEXT_PUBLIC_WORKOS_CLIENT_ID` and `NEXT_PUBLIC_WORKOS_REDIRECT_URI` to the frontend environment and restart the development command. Only the public client ID and redirect URI belong in these variables. Choose **Sign in** on the homepage.

### Sentry

Set backend variables `SENTRY_ORG` and `SENTRY_PROJECT` to the allowed slugs and `SENTRY_AUTH_TOKEN` to a read-only token for the issue and event APIs. Choose **Imports and on-call → Sync issue** with a numeric Sentry issue ID. The backend requests [issue details](https://docs.sentry.io/api/events/retrieve-an-issue/) and the [latest event](https://docs.sentry.io/api/events/retrieve-an-issue-event/), then stores selected fields and available hourly counts. Sync again to refresh. This is manual import, with no background monitoring. Titles and file paths can still contain sensitive content.

### Entire

Use a checkout with a local [Entire checkpoint](https://github.com/entireio/cli) for the deployed commit. To export the first session of its HEAD commit, run from Blackbox:

```sh
node --experimental-strip-types scripts/checkpoint.mjs /path/to/checkout HEAD 0 > /tmp/blackbox-metadata.json
```

Alternatively supply an explicit commit SHA and session index. The script reads the commit trailer and local checkpoint metadata from the Git refs or v1 branch layout. It never reads the prompt or transcript. Inspect the exported JSON before selecting it in **Imports and on-call**. You can also import session metadata.json directly if it contains the commit SHA. Blackbox retains the checkpoint ID, agent, full commit, timestamp, up to 40 paths and an optional intent excerpt. A link requires a complete SHA in the Sentry release string. The uploaded file is an admin assertion, not proof of origin or causation.

### AssemblyAI

Set `ASSEMBLYAI_API_KEY` in the Convex backend. Signed-in organization members can tap the microphone to record a question, then tap again to stop. Recording stops automatically after 20 seconds. The clip goes to AssemblyAI for transcription. Review the text before sending a question. Blackbox does not save the clip or transcript in its database.

## Verification

```sh
npm test
npm run test:services
npm run lint
npm run build
# With local Convex running on port 3210
node --test tests/local.mjs
```

The integration tests use a disposable demo room and a separate realtime subscriber. The service tests use an in-memory Convex backend, simulated identities and mocked HTTP responses. Set BLACKBOX_TEST_METADATA to a reviewed Entire session metadata file to exercise the same flow with real metadata. The automated suite does not use external partner accounts. The synthetic INC-042 simulation remains an offline test fixture. The workspace reports verification only when a matching receipt is available.
