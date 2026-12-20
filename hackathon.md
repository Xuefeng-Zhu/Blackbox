# Hackathon log

- **Project:** Blackbox
- **Event:** Build Break
- **What it does:** Helps SRE teams take ownership of Sentry incidents, trace release changes, reproduce failures, verify candidate fixes in Daytona and hand off the evidence.
- **Live app:** https://blackbox-buildbreak.vercel.app/
- **Repo:** https://github.com/Xuefeng-Zhu/Blackbox
- **Frontend:** Vercel
- **Convex deployment:** https://terrific-fennec-195.convex.cloud
- **Components:** none
- **Partner stack:** convex, workos, assemblyai, entire, sentry, daytona
- **Convex features:** schema, tables, indexes, realtime queries, mutations, actions
- **Auth:** WorkOS (team mode only)
- **AI models:** assemblyai-stt-3-7-realtime-agent, assemblyai-tts-1-1, gpt-6-luna, universal-3-pro and universal-2 (recorded audio)
- **Started:** 2026-12-19T22:33:32Z
- **Last updated:** 2026-12-20T09:34:16Z

## Partner evidence

- **Convex:** Syncs ownership and status changes in both the WorkOS team queue and separate guest rooms. Keeps verification results separate by incident (`convex/schema.ts`, `convex/incidents.ts`, `convex/demoTriage.ts`, `convex/replays.ts`).
- **WorkOS:** Optional team login with organization and admin checks, disabled in the public demo (`app/home.tsx`, `app/api/session/route.ts`, `convex/permissions.ts`, `convex/auth.config.ts`).
- **AssemblyAI:** Detects spoken turns and synthesizes replies for live investigations and handoffs. The browser also supports reviewing a recorded question before sending it (`app/demo/LiveAgent.tsx`, `lib/liveAgent.ts`, `convex/liveVoice.ts`, `convex/demoVoice.ts`, `convex/voice.ts`).
- **Entire:** Reads local checkpoint metadata and links an imported session to a release by full commit SHA (`scripts/checkpoint.mjs`, `lib/incident.ts`, `convex/incidents.ts`).
- **Sentry:** An admin can import and refresh multiple issues from a configured project (`convex/incidents.ts`, `lib/incident.ts`).
- **Daytona:** Tests a pinned Python or TypeScript module against a candidate input check from a voice command or button. Convex stores the checked results for the public report and Luna citations (`convex/daytona.ts`, `convex/replays.ts`, `app/demo/Daytona.tsx`).

## Log

### 2026-12-19 - working tree
Replaced the Next.js starter chat with an incident timeline, rule-based questions and Markdown export.
Replayed 1,440 synthetic checkouts. Restoring the timeout reduced failures from 416 to 149. One retry reduced them to six.
Verified that a second local Convex client sees the result and reset (`tests/local.mjs`).
Added optional team questions via the OpenAI Responses API and audio uploads (`convex/investigate.ts`, `components/Panels.tsx`).
Tested a real public Entire checkpoint with simulated identities and HTTP responses. Live provider calls were unverified at this stage (`tests/services.test.ts`).
The initial timeline uses local file timestamps from before the first commit.

### 2026-12-19 - live integration checks
Configured local Convex and verified the WorkOS Staging sign-in page opens from Blackbox.
Triggered one controlled coupon error on a public revision. Matched the Sentry event to its Entire checkpoint by full commit SHA (`scripts/prepare-live.mjs`).
AssemblyAI transcribed a synthetic voice question. GPT-5.4 mini correctly counted seven files from the public checkpoint. The original model was unavailable.
Signed in through WorkOS, imported the issue and checkpoint in the team UI, then verified they persisted across sign-out and sign-in. A second spoken question reached OpenAI unchanged. A Chinese follow-up cited both sources and distinguished the release match from proof of causation.

### 2026-12-19 - model update
Switched team questions to GPT-6 Luna (`lib/investigation.ts`). Verified the model against the public checkpoint.

### 2026-12-19 - bfe70fb
Deployed the frontend on Vercel and the backend on Convex Cloud. Verified realtime updates and guest isolation with two clients.
Tested WorkOS staging sign-in, reload, logout and re-entry with secure HttpOnly session cookies (`app/api/session/route.ts`, `tests/session.test.ts`).
Imported the controlled Sentry error on the hosted site and matched a real Entire checkpoint by full release SHA.
Sent a synthesized question through AssemblyAI and its unchanged transcript to GPT-6 Luna. The reply counted seven files. A Chinese follow-up cited both sources and declined to infer causation.

### 2026-12-20 - 1adfa79
Added a public replay of the hosted test with reviewed Sentry and Entire evidence, the original synthesized audio, the AssemblyAI transcript and recorded GPT-6 Luna answers (`app/demo/Replay.tsx`, `lib/publicRun.ts`).
Visitors can follow citations, compare three coupon inputs and export a Markdown report without signing in. The replay has no access to the live team workspace or provider credentials.

### 2026-12-20 - 379e528
Added live GPT-6 Luna questions to every step of the public replay (`app/demo/Luna.tsx`, `convex/demoAsk.ts`). A Convex mutation limits anonymous requests across all visitors (`convex/demoQuota.ts`).
Verified a signed-out Chinese question and follow-up locally. Luna calculated a 120-cent difference, cited the comparison inputs and explained why the two successful runs could not prove a fix.

### 2026-12-20 - 2037b2c
Linked four selected Claude Code actions to the incident in the Entire replay. The recorded test expected the exception for a different invalid coupon (`lib/publicRun.ts`, `app/demo/DecisionReplay.tsx`).

### 2026-12-20 - 78c7932
Added a public microphone and an on-call browser demo with an audible briefing, editable AssemblyAI transcripts and spoken GPT-6 Luna replies. Re-recorded the sample through a browser audio track and verified that Luna distinguished seven changed files from the two files shown in the selected actions.
Added an optional WorkOS admin call flow with a fixed destination, PIN and three questions per call. Verified Twilio callbacks with simulated providers only (`convex/phone.ts`, `tests/oncall.test.ts`).

### 2026-12-20 - 49cdda0
Verified six checks in a real Daytona sandbox using the public coupon module at commit `29fe6117`. The original raised UnknownCouponError on line 23 and the candidate asked for a different code. Both returned $10.80 and $9.60 for the valid coupons. The sandbox was deleted and no checkout change was deployed.
Added shared run limits, timestamped results and tests for rejected source changes, incorrect totals and cleanup failures (`tests/daytona.test.ts`).

### 2026-12-20 - 4eb8190
Connected English and Mandarin on-call commands to the same six Daytona checks (`lib/voiceReplay.ts`, `app/demo/OnCall.tsx`, `convex/phone.ts`). Verified AssemblyAI transcription with synthetic audio in both languages. A browser call triggered a real sandbox and a second call spoke the shared result. The signed phone callback was tested with simulated providers only. No phone call was placed.

### 2026-12-20 - 815d167
Captured a second controlled Sentry event from subscription proration at commit `8460b0c2`, linked to Entire checkpoint `ffbed540a910`. GPT-6 Luna generated a validation rule and test inputs, and Daytona reproduced ValueError at line 33 while preserving both normal results (`convex/daytona.ts`, `lib/replayPlan.ts`).
Repeated the test using only the imported location and public source, without supplied arguments. A wrong-branch reproduction failed the line check. Numbering the target source helped the next run match. Added a public subscription example and team-scoped results with inspectable code and explicit labels for inferred inputs (`app/demo/period/page.tsx`, `components/Verification.tsx`).

### 2026-12-20 - 1f065d4
Added a TypeScript runner that compares a direct Node call with a Next.js route in an isolated Daytona sandbox (`lib/typescriptReplay.ts`, `scripts/daytona-next/Dockerfile`).
Reproduced a controlled Sentry RangeError in Blackbox’s own time formatter. GPT-6 Luna selected a date check. Both runtimes displayed an em dash for the invalid time and preserved both valid results. Verified the application fix against 13 inputs.
The private self-test used two reviewed lines from Git revision `815d167` and a source digest. No Entire checkpoint was available for this revision. Team imports still require a matching checkpoint.
Unified the workspace around two reviewed test events. Verified guest case switching, per-case exports, WorkOS sign-in to Team Mode and sign-out back to Demo Mode in a local browser (`components/Workspace.tsx`, `components/DemoMode.tsx`, `components/TeamMode.tsx`).

### 2026-12-20 - d7de593
Added the redacted Blackbox clock failure as the third public investigation. Each case shows its one observed event, timeline, evidence and candidate change in the same workspace (`components/DemoMode.tsx`, `lib/demoCases.ts`).
Verified the clock guard with GPT-6 Luna and Daytona in six Node.js checks and six Next.js route checks. The Mandarin audio sample went through AssemblyAI and returned the matching shared result (`convex/daytona.ts`, `lib/voiceReplay.ts`).
Used WorkOS locally to put two Sentry issues in the same queue. Verified separate Entire checkpoints, assignment, live updates in two tabs, reopening and a repeat import that preserved the history (`components/TeamMode.tsx`, `convex/incidents.ts`).
Tested simultaneous claims with two simulated members. One succeeded and the stale write was rejected. Verified that outsiders could not read team records (`tests/triage.test.ts`).
Deployed the Convex functions. A fresh production clock run passed in 7.874 seconds. The two earlier public receipts were unchanged. Guest queries returned no team incidents or members.

### 2026-12-20 - 3e8c8c5
Added a public homepage with a playable incident briefing and direct links to three controlled Sentry cases (`app/home.tsx`, `components/landing/Landing.tsx`).
Guests can try the queue as three fictional teammates or invite another visitor to a shared Convex room. The handoff report records changes to the selected case without the room link (`components/DemoTriage.tsx`, `lib/demoTriage.ts`).
Verified claim, reassignment, mitigation, resolution and reopening in two anonymous browser tabs. A separate room kept its own owner. Resetting the demo left the Daytona receipt unchanged (`convex/demoTriage.ts`, `tests/demoTriage.test.ts`).
Deployed the guest room functions to Convex. Two production clients observed the same handoff. Simultaneous changes produced one successful update and one conflict. Verified that a returning visitor can edit an expired room using a simulated clock.

### 2026-12-20 - fa5fa66
Connected English and Mandarin voice commands to the same owner and status history as the manual controls. The browser shows a proposed change before accepting confirmation (`lib/voiceTriage.ts`, `app/demo/OnCall.tsx`).
Tested four synthetic clips through AssemblyAI. In two guest tabs, the clock incident stayed unassigned until spoken confirmation. A later status update prevented an older handoff from overwriting it (`components/DemoMode.tsx`, `public/demo/confirm.mp3`).
Used typed commands with a local WorkOS test account to claim, investigate, reopen and unassign a controlled incident. The team rejected a handoff to a fictional demo member (`components/TeamMode.tsx`, `tests/voiceTriage.test.ts`).
Verified the handoff and resolution samples in Chrome, checked transcript editing at 375 pixels and confirmed that all three confirmation controls became unavailable after a concurrent update (`app/demo/OnCall.tsx`, `app/demo/oncall.module.css`).

### 2026-12-20 - bfcd8f0
Moved both incident queues into a collapsible sidebar. Verified search and draft retention on desktop, the phone drawer at 375 pixels and switching between two WorkOS team incidents (`components/QueueLayout.tsx`, `components/DemoTriage.tsx`, `components/TeamMode.tsx`).
In one live browser session, AssemblyAI recognized a synthetic claim and confirmation as separate turns. The guest room recorded one assignment. A follow-up went to GPT-6 Luna, which reported that the clock case had no Entire checkpoint. The agent spoke the reply and resumed listening (`app/demo/LiveAgent.tsx`, `lib/liveAgent.ts`).
Deployed short-lived streaming token issuance and speech synthesis to Convex with separate quotas for anonymous and team use (`convex/liveVoice.ts`, `convex/demoQuota.ts`, `tests/liveAgent.test.ts`).

### 2026-12-20 - ce184d6
Reworked the homepage around the journey from a Sentry alert to an investigation report. The coupon example shows why a passing test expected the exception. Voice is an optional way to investigate (`components/landing/Landing.tsx`, `tests/route.test.ts`).
Shared shadcn/ui and Radix controls across the guest and team queues, investigation panels and guided demos (`components/ui`, `components/QueueControls.tsx`, `components/TriageControls.tsx`).
Verified assignment, mitigation, resolution and reopening across two guest tabs. Exported the handoff and checked the existing Node.js and Next.js verification results. The mobile drawer kept its filters and returned focus after selection (`components/QueueLayout.tsx`, `components/Verification.tsx`).
Signed in with WorkOS locally and switched between the two team incidents. Signing out returned to the public homepage. All 123 automated tests and the production build passed.
Fixed a desktop layout that squeezed the first incident title into 12 lines. Checked all three titles at 13 viewport widths from 320 to 1920 pixels and added a regression check (`components/landing/landing.module.css`, `tests/route.test.ts`).

### 2026-12-20 - 7e860cf
Added 100 controlled Sentry repeats to each of three incidents. Each issue now has 101 events. The chart separates the original from the repeat run and publishes only dates and aggregated counts for the repeats (`lib/demoVolume.json`, `components/DemoVolume.tsx`).
Deployed the updated Q&A action to Convex. Asked GPT-6 Luna about all three issues and verified the counts and peak rate against Sentry. The repeats measure test activity only (`convex/demoAsk.ts`, `tests/demoVolume.test.ts`).
Added WorkOS sign-in to the homepage, moved incident switching to the sidebar and kept room invitations separate from public case links. Verified sign-in, sign-out and sharing in Chrome (`app/home.tsx`, `components/CaseLink.tsx`).
Aligned the incident timeline and evidence panels. The Daytona receipt now compares the failure with the proposed result and shows whether both control inputs stayed unchanged. Checked all three receipts on desktop and mobile (`components/DemoMode.tsx`, `components/Verification.tsx`).

### 2026-12-20 - 679b646
Organized the demo evidence into Error, Changes, Inputs and Verification tabs. Removed vendor names from this section while keeping the source links and sandbox results (`components/DemoMode.tsx`, `components/Verification.tsx`).
Full receipt opens Verification with the method visible and separate controls for the candidate and its test. Question citations select the relevant tab, including separate destinations for inputs and sandbox results (`components/CaseKit.tsx`, `tests/evidenceTabs.test.ts`).
Checked arrow keys, Home and End in Chrome. Tested all four panels for three incidents at six viewport widths from 320 to 1440 pixels. The default coupon view at 375 pixels went from 2020 to 653 pixels tall.

### 2026-12-20 - working tree
Removed duplicate Voice commands help from the Demo and Team investigation panels. Both workspaces keep a single collapsed help section inside live calls or single-question voice input (`components/DemoMode.tsx`, `components/TeamMode.tsx`).
Verified both modes in Chrome, including keyboard toggling, switching between live and recorded modes and reopening voice input at 375 pixels. Added regression tests for the initial state and placement (`tests/voiceHints.test.ts`).
