# Blackbox

Blackbox is an incident response workspace for on-call engineers. Pick up a Sentry issue, trace the release to a code change, reproduce the failure and test a candidate fix in isolation. Hand the next engineer the evidence, the checks that ran and the current owner in one report.

Visit [Blackbox](https://blackbox-buildbreak.vercel.app/) and choose **Open demo** to try the workspace without signing in. Each demo issue contains one original Sentry event and 100 controlled repeats. The chart separates the original from the repeat run and groups the repeats in 10-second intervals from the first repeat. These counts describe a scheduled test run. They do not measure production traffic or customer impact. The timeline shows the available evidence and any verified run.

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
2. **Trace the failure.** Follow the timeline to the Sentry frame. The clock formatter tried to display an invalid timestamp. This case includes a reviewed Git extract. The two Python cases also include the AI coding session linked to the release.
3. **Check the fix.** Choose **Full receipt** to inspect a previous Daytona run or **Generate and test** to start the first run. In **Evidence and verification**, compare **Original** and **Candidate** for the invalid timestamp. Check that both valid timestamps still show the same times. The receipt lists how many checks ran in Node.js and through a Next.js route. Expand **Method, model and generated code** to inspect the candidate and its test. Passing these checks does not deploy a change or establish production recovery.
4. **Hand off the investigation.** Reassign the incident to **Casey**. Switch **Acting as** to Casey in a second tab, then filter by **Mine**. Use **Export** to save the incident evidence, verification results and recent changes. Review the report before sharing it.
5. **Track the outcome.** In the demo, try **Mitigated**, then **Resolved**. The selected incident stays on screen when it drops out of the active queue. Open **History** to review the changes. **Reopen** puts it back.

**Demo workspace → Reset demo** asks for confirmation before it restores the starting assignments and statuses of all three cases for everyone in the room. It leaves the sandbox receipts and questions alone.

By default, tabs in one browser profile share a demo room. **Invite teammate** copies a link that lets anyone with it edit the room using fictional roles. Share it only with people you want to collaborate with. **Copy link** next to **Export** shares only the selected case without granting access to the room. **Leave room** returns a guest to their own queue. Room data contains the three cases' triage state and up to 20 recent changes per case. Questions, voice recordings and WorkOS team data are excluded. Demo roles are simulated, and status changes do not update Sentry or deploy a fix.

A room returns to its starting state after three days without updates. Convex stores at most 500 demo rooms and permits up to 30 changes per room in a rolling minute. The browser stores a random room ID locally. Opening an invite does not replace it. With local storage disabled, the personal room lasts only until the next page load.

## Talk to the on-call agent

In the Investigation panel, choose **Try on-call → Answer → Start live agent**. Allow microphone access, ask a question, then pause. AssemblyAI detects the end of your turn. Blackbox routes incident questions to GPT-6 Luna and speaks the response through AssemblyAI. Keep talking in the same session. To run a check, say “Reproduce the incident and verify the fix” or “请帮我复现故障，并验证修复方案”. A replay can use paid inference and a Daytona sandbox.

The microphone streams to AssemblyAI during the call. Questions go to OpenAI automatically and spoken replies go to AssemblyAI for synthesis. Avoid sensitive details. Use **Mute** to pause microphone input or **End call** to disconnect. A session lasts up to two minutes. Use the separate recording option if you want to review the text of a question before submitting it.

### Run the handoff by voice

Open the [clock incident](https://blackbox-buildbreak.vercel.app/#case=clock) and choose **Try on-call → Answer → Try live sample**. Select the sample that assigns the incident to you. Check the preview, wait for the agent to finish speaking, then play the confirmation sample. Try a handoff to Casey in the same call. These synthetic recordings use the live audio connection without accessing your microphone.

| Action | English | 中文 |
| --- | --- | --- |
| Claim | Assign this incident to me | 我来认领这个事件 |
| Hand off | Assign this incident to Casey | 把这个事件转派给 Casey |
| Investigate | Mark this incident as investigating | 标记为调查中 |
| Mitigate | Mark this incident as mitigated | 标记为已缓解 |
| Resolve | Mark this incident as resolved | 标记为已解决 |
| Reopen | Reopen this incident | 重新打开这个事件 |

Check the incident, actor and proposed change. In a live microphone session, wait for the preview to finish, then say **Confirm** or **确认** in a separate turn to apply the change, or **Cancel** or **取消** to discard it. You can also use the buttons. The single-recording option offers **Edit transcript**, **Type a command** and **Record confirmation**.

Check **History** in another tab to see the saved change. If someone else has updated the incident, dismiss the old preview and review the new assignment. The four English triage samples in `public/demo` use locally synthesized Kokoro speech.

Casey is a fictional demo teammate. In Team Mode, use a name from your organization's roster. The browser assistant uses the same permissions and history as the manual controls. Only the confirmed change goes into the timeline. A status update does not run Daytona, modify a Sentry issue or deploy code.

## Guided demo

[Try the public investigation](https://blackbox-buildbreak.vercel.app/demo) without signing in. Inspect the captured coupon exception, compare the Sentry release with the [public commit](https://github.com/ffelten/orbit-billing/commit/29fe61172dd583f5adb0220c26563328f964ab38), play the original synthesized question, and inspect the recorded AssemblyAI transcript and GPT-6 Luna answers. Select an evidence citation to revisit its source. Compare three inputs and download the Markdown report.

Choose **Try on-call → Answer** to hear a browser briefing. Select **Start recording**, ask a question and stop. Review or edit the AssemblyAI transcript and choose **Ask Luna** to hear the answer. Ask a follow-up or hang up to explore the cited evidence. The microphone next to the text field opens voice input directly. **Transcribe sample** runs the original clip through the same browser recorder and live services without microphone access.

During a browser call, say **“Reproduce the incident and verify the fix”** or **“请帮我复现故障，并验证修复方案”** and stop recording. AssemblyAI transcribes your audio. A recognized command starts verification for the selected incident automatically. The assistant reads the result, including whether it came from a new run or a recent shared one. It never deploys a patch. Other questions remain editable before sending to Luna. Choose **Try Daytona voice sample** or **中文示例** to test either path with synthetic speech and no microphone. After the call, choose the Daytona citation to inspect and export the results.

Choose **Compare inputs → Run in Daytona** or open the [subscription incident](https://blackbox-buildbreak.vercel.app/demo/period) to try the same flow on a different Sentry error and Entire commit. Expand **Candidate validation** and **Generated Python test** to inspect the code, ask Luna about the evidence, or export the Markdown report. Both incidents were deliberately triggered in a test project. The public examples retain the controlled input and the coupon comparison also preserves its two earlier controls.

Choose **AI decisions** to replay four Claude Code actions from the public [orbit-billing repository](https://github.com/ffelten/orbit-billing). The test expects an exception for an unknown coupon. Ask GPT-6 Luna “Why did the tests pass if Sentry caught an error?” from any step. The report includes the reviewed actions and recorded answers and excludes your conversation.

The replay uses session 0 of Entire checkpoint `d6c619d8c184`. Its four records are numbered by line in `transcript.jsonl`. To verify the summaries locally, run `node --experimental-strip-types scripts/verify-replay.mjs /path/to/orbit-billing` with the source commit and the full `entire/checkpoints/v1` history available locally. Only summaries are included in the demo and its model context. This reads an existing public checkpoint and does not create a session in your Entire account.

The replay uses reviewed test fields in `lib/publicRun.ts` and a PCM copy of the test clip in `public/demo/question.wav`. The English follow-up was recorded separately against the same incident. Two valid coupons were checked locally against the same revision. Only the rejected coupon generated a Sentry event. The public action cannot query team incidents. A live question or a fresh Daytona test can trigger paid inference.

## How to read the event chart

The three demo issues have 101 events each. The striped bar marks the original event. The orange bars show another 100 exceptions from a controlled test run at varying rates. Each bar covers 10 seconds from the start of the repeat run. The gap between the original and the repeats is outside this scale. Focus a bar and use the arrow keys to read the rate.

The published snapshot in `lib/demoVolume.json` contains only dates, bucket sizes and counts checked against Sentry. The chart, live Q&A and Markdown exports read the same data. The recorded walkthroughs describe the original incident. Team Mode continues to use the organization’s own imported issue statistics.

## Hosted demo

Vercel builds the frontend from `main`. Only the production build for this project's verified Vercel domain gets the public browser settings in `next.config.ts`. The team workspace uses WorkOS PKCE and a same-origin Next.js route. Secure, HttpOnly session cookies keep the refresh token out of JavaScript. Convex validates the access token and checks team roles. Use only test data with this staging organization.

For sandbox replay, configure `DAYTONA_API_KEY` only on Convex using a dedicated Daytona project with `read:sandboxes`, `write:sandboxes` and `delete:sandboxes`. Remove the key to disable launches. The sandbox receives one reviewed module or the approved two-line clock extract and a generated test harness. It receives no provider credentials, audio, raw telemetry or visitor-selected code. Blackbox deletes it after execution and sets a 120-second deletion fallback. Each deployment shares successful results for 10 minutes, serializes launches and limits attempts to 24 per rolling day and 300 per rolling 30 days. The latest verified result remains available with its timestamp for viewing, export and Luna citations.

To enable live questions in Demo Mode and the guided demos, set `PUBLIC_DEMO_QA=enabled` and `OPENAI_API_KEY` on the Convex deployment. Remove the flag to disable public inference while keeping recorded answers available. The action sends the reviewed evidence, the question (up to 500 characters) and the previous question to OpenAI with `store: false`. Avoid entering private details. The page keeps up to eight exchanges in memory until cleared or reloaded.

Convex counts attempts, including provider failures. The rolling limits are 5 per minute per tab ID and 12 per minute, 120 per day and 1,000 per 30 days across the deployment. The quota table contains timestamps and recent random tab IDs. Set provider spending limits separately.

Public voice also requires `PUBLIC_DEMO_VOICE=enabled` and `ASSEMBLYAI_API_KEY` in Convex. Use HTTPS or localhost. The live agent follows [AssemblyAI’s voice agent architecture](https://www.assemblyai.com/solutions/voice-agents). Convex issues a streaming-only token valid for eight seconds to connect. The browser streams 16 kHz mono PCM over WebSocket to `assemblyai-stt-3-7-realtime-agent`. Convex requests spoken replies from `assemblyai-tts-1-1`. Only final turns can invoke tools. The browser never receives the AssemblyAI account key.

Demo and Team use separate quotas. Each allows up to 60 session token requests and 400 speech requests per day, with rolling 30-day limits of 360 and 2,400 respectively. These limits count requests to Blackbox. [Temporary tokens](https://www.assemblyai.com/blog/voice-to-text-javascript) can open multiple streams during their brief lifetime.

The separate recording path normalizes each 1–20 second clip to mono 16 kHz PCM. The server builds a WAV header and requests deletion of the temporary AssemblyAI job after processing. Public clip transcription allows 3 attempts per tab ID per minute and 6 per minute, 60 per day and 360 per 30 days globally. Recorded mode uses Kokoro clips in `public/demo/` for exact narration matches in `app/demo/spoken.json` and device speech synthesis for other responses.

Deploy Convex functions separately from the frontend. Keep provider secrets in the Convex deployment settings. Configure the exact application origin for CORS and the root URL for both sign-in and sign-out redirects in WorkOS.

### Generate a test for an imported incident

Set `REPLAY_GITHUB_REPO` on Convex to a trusted public GitHub repository in `owner/name` form. The hosted deployment uses `ffelten/orbit-billing`. An admin imports a Sentry issue and attaches the matching Entire metadata in **Imports and on-call**. Open the team incident and select **Generate and test** or speak the replay command into the team microphone. Re-import older events if their saved snapshot lacks a frame. Team results are scoped to the configured organization and incident. Public visitors cannot select team records or supply a repository, command or program.

1. The import keeps the exception type and innermost Python or TypeScript frame, excluding locals and request data. A unique touched file, full release SHA and matching checkpoint are required. For new team incidents Blackbox checks the commit trailer on GitHub and session zero in `entire/checkpoints/v1`. Public examples additionally pin the reviewed module digest.
2. GPT-6 Luna receives the selected public source, a relevant test excerpt when available, changed source paths, commit, checkpoint ID, exception type, function and line. It supplies three argument sets, a validation condition and an error hint. Blackbox constructs the regression test and a caller-side guard. Inferred inputs are labeled explicitly. No raw traceback, audio or Entire transcript is used in generation.
3. Daytona runs a disposable sandbox with outbound traffic blocked. Python guards use a restricted expression grammar. TypeScript guards come from a list of supported predicates and an argument index. The original must raise the same exception in the same function at the same line. The candidate must handle that input and preserve both normal return values. These checks establish behavior on three inputs only. A successful comparison does not establish the cause, validate the whole repository, deploy code or authorize a production change.

Supported modules are self-contained and up to 32,000 characters. Python requires a synchronous top-level function and scalar keyword arguments, including ISO strings for annotated datetime parameters. Use Python 3 alongside Node for the offline tests in `npm run test:services`.

### TypeScript and Next.js verification

Build the test image once in the Daytona project used by Convex with `daytona image build blackbox-next-16-5-3 --context scripts/daytona-next`. The build context contains only the Dockerfile and ignore rules. Image builds and storage can incur charges.

Use a source-mapped Sentry frame in a `.ts` or `.tsx` module with a named export. The runner accepts positional scalar arguments and scalar success results. It transpiles the module with source maps and checks the original exception, function and line in Node. It then runs the same six calls over HTTP through a temporary Next.js App Router endpoint bound to loopback. A mismatch fails verification. The sandbox does not install project dependencies, render React components, access team secrets or start the original application.

The public Blackbox clock case uses a reviewed, digest-checked two-line Git extract. There was no Entire checkpoint for that revision. The server supplies the extract and three fixed inputs to GPT-6 Luna and Daytona. Visitors see the alias `display.ts`, the generated guard, test and outcomes. The timestamp 9,000,000,000,000,000 milliseconds triggered `RangeError` at line 205. The candidate displayed `—` and changed the test route response from HTTP 500 to 200. Both versions returned `00:00:00` and `14:32:11` for the two controls. Use **Generate and test** to repeat the comparison. The original module stays private.

### Optional real phone calls

The public demo stays in the browser. An administrator can manually call one prearranged, consenting engineer from **Team Mode → Imports and on-call → Call on-call engineer** after importing a team incident. Phone service is disabled by default. An incident import alone never places a call.

1. Use a voice-capable Twilio number and an eligible recipient. Confirm costs, recording consent and the handling of incident data with the team before enabling calls.
2. In the Convex deployment settings, configure `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` and `ONCALL_TO_NUMBER` (both numbers in E.164 format). Set a private six-digit `ONCALL_PIN` shared separately with the engineer. Keep all of these off the frontend. The integration uses the deployment's HTTPS `CONVEX_SITE_URL` for signed callbacks, plus the existing AssemblyAI and OpenAI keys.
3. Set `ONCALL_ENABLED=enabled` to enable dialing. Confirm the specific call in the team workspace. Twilio plays a recording notice and asks the recipient for the PIN before disclosing incident details. Hang up to decline. Ask a question after the beep and press # to finish. AssemblyAI transcribes the recording and Luna answers from a snapshot of that team's incident. Twilio reads the reply and prompts for the next question.
4. Each call allows three questions of up to 20 seconds each and lasts up to five minutes. A ten-minute cooldown applies to all call attempts. Convex schedules deletion of the temporary incident copy and turn state after ten minutes. Cleanup requests for Twilio recordings and AssemblyAI transcripts are best effort. Check the provider consoles if callbacks or deletion fail. Removing the enable flag stops new calls.

After PIN consent, a voice command runs the matching reviewed example or the verified team target. The command consumes one turn. Unsupported incidents receive a spoken explanation without launching a sandbox.

`tests/oncall.test.ts` exercises the phone flow using simulated providers. For a carrier test, verify PIN gating, a spoken reply and follow-up, and provider cleanup on a consenting test number.

## Run locally

Use Node 24 and npm. In a fresh checkout, run the following commands.

```sh
npm ci
CONVEX_AGENT_MODE=anonymous npm run dev
```

The first run downloads the Convex local backend, writes local configuration to the ignored .env.local file and starts Next.js on [127.0.0.1:3000](http://127.0.0.1:3000). Use a fresh checkout without a previously configured Convex deployment for local-only development. Keep the process running while testing.

Open the homepage and select **Open demo**. Live questions, voice and sandbox verification require their respective Convex settings. Use **Export** to save the current case.

### Interface components

The landing page, workspace and guided demos share shadcn/ui components in `components/ui`. Radix handles menus, selections, keyboard navigation and the mobile incident drawer. Extend the shared variants for new controls. The black, white and orange palette lives in `app/globals.css`, with matching Tailwind utilities in `tailwind.config.ts`. Demo and Team use the same `QueueControls` and `TriageControls` with separate data sources.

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
3. Copy `config/auth.config.ts.example` to `convex/auth.config.ts` after setting the client ID. Convex requires the variable as soon as it loads that file. The template configures WorkOS JWT verification for Convex.
4. Add `NEXT_PUBLIC_WORKOS_CLIENT_ID` and `NEXT_PUBLIC_WORKOS_REDIRECT_URI` to the frontend environment and restart the development command. Only the public client ID and redirect URI belong in these variables. Use **Team sign in**.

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
