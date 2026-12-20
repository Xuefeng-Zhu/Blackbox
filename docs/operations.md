# Hosting and service configuration

[Blackbox](../README.md) · [Sponsor guide](sponsors.md) · [Team setup](../README.md#optional-team-workspace)

## Hosted demo

Vercel builds the frontend from `main`. Only the production build for this project's verified Vercel domain gets the public browser settings in `next.config.ts`. The team workspace uses WorkOS PKCE and a same-origin Next.js route. Secure, HttpOnly session cookies keep the refresh token out of JavaScript. Convex validates the access token and checks team roles. Use only test data with this staging organization.

### Daytona sandbox

For sandbox replay, configure `DAYTONA_API_KEY` only on Convex using a dedicated Daytona project with `read:sandboxes`, `write:sandboxes` and `delete:sandboxes`. Remove the key to disable launches. The sandbox receives one reviewed module or the approved two-line clock extract and a generated test harness. It receives no provider credentials, audio, raw telemetry or visitor-selected code. Blackbox deletes it after execution and sets a 120-second deletion fallback. Each deployment shares successful results for 10 minutes, serializes launches and limits attempts to 24 per rolling day and 300 per rolling 30 days. The latest verified result remains available with its timestamp for viewing, export and Luna citations.

### Convex actions and GPT-6 Luna

To enable live questions in Demo Mode and the guided demos, set `PUBLIC_DEMO_QA=enabled` and `OPENAI_API_KEY` on the Convex deployment. Remove the flag to disable public inference while keeping recorded answers available. The action sends the reviewed evidence, the question (up to 500 characters) and the previous question to OpenAI with `store: false`. Avoid entering private details. The page keeps up to eight exchanges in memory until cleared or reloaded.

Convex counts attempts, including provider failures. The rolling limits are 5 per minute per tab ID and 12 per minute, 120 per day and 1,000 per 30 days across the deployment. The quota table contains timestamps and recent random tab IDs. Set provider spending limits separately.

### AssemblyAI streaming and recorded audio

Public voice also requires `PUBLIC_DEMO_VOICE=enabled` and `ASSEMBLYAI_API_KEY` in Convex. Use HTTPS or localhost. The live agent follows [AssemblyAI’s voice agent architecture](https://www.assemblyai.com/solutions/voice-agents). Convex issues a streaming-only token valid for eight seconds to connect. The browser streams 16 kHz mono PCM over WebSocket to `assemblyai-stt-3-7-realtime-agent`. Convex requests spoken replies from `assemblyai-tts-1-1`. Only final turns can invoke tools. The browser never receives the AssemblyAI account key.

Demo and Team use separate quotas. Each allows up to 60 session token requests and 400 speech requests per day, with rolling 30-day limits of 360 and 2,400 respectively. These limits count requests to Blackbox. [Temporary tokens](https://www.assemblyai.com/blog/voice-to-text-javascript) can open multiple streams during their brief lifetime.

The separate recording path normalizes each 1–20 second clip to mono 16 kHz PCM. The server builds a WAV header and requests deletion of the temporary AssemblyAI job after processing. Public clip transcription allows 3 attempts per tab ID per minute and 6 per minute, 60 per day and 360 per 30 days globally. Recorded mode uses Kokoro clips in `public/demo/` for exact narration matches in `app/demo/spoken.json` and device speech synthesis for other responses.

Deploy Convex functions separately from the frontend. Keep provider secrets in the Convex deployment settings. Configure the exact application origin for CORS and the root URL for both sign-in and sign-out redirects in WorkOS.

## Daytona verification for imported incidents

Set `REPLAY_GITHUB_REPO` on Convex to a trusted public GitHub repository in `owner/name` form. The hosted deployment uses `ffelten/orbit-billing`. An admin imports a Sentry issue and attaches the matching Entire metadata in **Imports and on-call**. Open the team incident and select **Generate and test** or speak the replay command into the team microphone. Re-import older events if their saved snapshot lacks a frame. Team results are scoped to the configured organization and incident. Public visitors cannot select team records or supply a repository, command or program.

1. The import keeps the exception type and innermost Python or TypeScript frame, excluding locals and request data. A unique touched file, full release SHA and matching checkpoint are required. For new team incidents Blackbox checks the commit trailer on GitHub and session zero in `entire/checkpoints/v1`. Public examples additionally pin the reviewed module digest.
2. GPT-6 Luna receives the selected public source, a relevant test excerpt when available, changed source paths, commit, checkpoint ID, exception type, function and line. It supplies three argument sets, a validation condition and an error hint. Blackbox constructs the regression test and a caller-side guard. Inferred inputs are labeled explicitly. No raw traceback, audio or Entire transcript is used in generation.
3. Daytona runs a disposable sandbox with outbound traffic blocked. Python guards use a restricted expression grammar. TypeScript guards come from a list of supported predicates and an argument index. The original must raise the same exception in the same function at the same line. The candidate must handle that input and preserve both normal return values. These checks establish behavior on three inputs only. A successful comparison does not establish the cause, validate the whole repository, deploy code or authorize a production change.

Supported modules are self-contained and up to 32,000 characters. Python requires a synchronous top-level function and scalar keyword arguments, including ISO strings for annotated datetime parameters. Use Python 3 alongside Node for the offline tests in `npm run test:services`.

## TypeScript and Next.js verification

Build the test image once in the Daytona project used by Convex with `daytona image build blackbox-next-16-5-3 --context scripts/daytona-next`. The build context contains only the Dockerfile and ignore rules. Image builds and storage can incur charges.

Use a source-mapped Sentry frame in a `.ts` or `.tsx` module with a named export. The runner accepts positional scalar arguments and scalar success results. It transpiles the module with source maps and checks the original exception, function and line in Node. It then runs the same six calls over HTTP through a temporary Next.js App Router endpoint bound to loopback. A mismatch fails verification. The sandbox does not install project dependencies, render React components, access team secrets or start the original application.

The public Blackbox clock case uses a reviewed, digest-checked two-line Git extract. There was no Entire checkpoint for that revision. The server supplies the extract and three fixed inputs to GPT-6 Luna and Daytona. Visitors see the alias `display.ts`, the generated guard, test and outcomes. The timestamp 9,000,000,000,000,000 milliseconds triggered `RangeError` at line 205. The candidate displayed `—` and changed the test route response from HTTP 500 to 200. Both versions returned `00:00:00` and `14:32:11` for the two controls. Use **Generate and test** to repeat the comparison. The original module stays private.

## Optional real phone calls

The public demo stays in the browser. An administrator can manually call one prearranged, consenting engineer from **Team Mode → Imports and on-call → Call on-call engineer** after importing a team incident. Phone service is disabled by default. An incident import alone never places a call.

1. Use a voice-capable Twilio number and an eligible recipient. Confirm costs, recording consent and the handling of incident data with the team before enabling calls.
2. In the Convex deployment settings, configure `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` and `ONCALL_TO_NUMBER` (both numbers in E.164 format). Set a private six-digit `ONCALL_PIN` shared separately with the engineer. Keep all of these off the frontend. The integration uses the deployment's HTTPS `CONVEX_SITE_URL` for signed callbacks, plus the existing AssemblyAI and OpenAI keys.
3. Set `ONCALL_ENABLED=enabled` to enable dialing. Confirm the specific call in the team workspace. Twilio plays a recording notice and asks the recipient for the PIN before disclosing incident details. Hang up to decline. Ask a question after the beep and press # to finish. AssemblyAI transcribes the recording and Luna answers from a snapshot of that team's incident. Twilio reads the reply and prompts for the next question.
4. Each call allows three questions of up to 20 seconds each and lasts up to five minutes. A ten-minute cooldown applies to all call attempts. Convex schedules deletion of the temporary incident copy and turn state after ten minutes. Cleanup requests for Twilio recordings and AssemblyAI transcripts are best effort. Check the provider consoles if callbacks or deletion fail. Removing the enable flag stops new calls.

After PIN consent, a voice command runs the matching reviewed example or the verified team target. The command consumes one turn. Unsupported incidents receive a spoken explanation without launching a sandbox.

`tests/oncall.test.ts` exercises the phone flow using simulated providers. For a carrier test, verify PIN gating, a spoken reply and follow-up, and provider cleanup on a consenting test number.
