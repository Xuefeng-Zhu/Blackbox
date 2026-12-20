# Voice and guided investigations

[Blackbox](../README.md) · [Sponsor guide](sponsors.md) · [Service configuration](operations.md)

## AssemblyAI live agent

In Demo and Team Mode, choose **Try on-call → Answer** and expand **Voice commands** to see examples for the selected incident and its teammates. The microphone button opens the same help in single-question mode. The list starts collapsed each time you open either interface. Viewing it does not turn on your microphone.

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

## Guided demo with Sentry, Entire and Daytona

[Try the public investigation](https://blackbox-buildbreak.vercel.app/demo) without signing in. Inspect the captured coupon exception, compare the Sentry release with the [public commit](https://github.com/ffelten/orbit-billing/commit/29fe61172dd583f5adb0220c26563328f964ab38), play the original synthesized question, and inspect the recorded AssemblyAI transcript and GPT-6 Luna answers. Select an evidence citation to revisit its source. Compare three inputs and download the Markdown report.

Choose **Try on-call → Answer** to hear a browser briefing. Select **Start recording**, ask a question and stop. Review or edit the AssemblyAI transcript and choose **Ask Luna** to hear the answer. Ask a follow-up or hang up to explore the cited evidence. The microphone next to the text field opens voice input directly. **Transcribe sample** runs the original clip through the same browser recorder and live services without microphone access.

During a browser call, say **“Reproduce the incident and verify the fix”** or **“请帮我复现故障，并验证修复方案”** and stop recording. AssemblyAI transcribes your audio. A recognized command starts verification for the selected incident automatically. The assistant reads the result, including whether it came from a new run or a recent shared one. It never deploys a patch. Other questions remain editable before sending to Luna. Choose **Try Daytona voice sample** or **中文示例** to test either path with synthetic speech and no microphone. After the call, choose the Daytona citation to inspect and export the results.

Choose **Compare inputs → Run in Daytona** or open the [subscription incident](https://blackbox-buildbreak.vercel.app/demo/period) to try the same flow on a different Sentry error and Entire commit. Expand **Candidate validation** and **Generated Python test** to inspect the code, ask Luna about the evidence, or export the Markdown report. Both incidents were deliberately triggered in a test project. The public examples retain the controlled input and the coupon comparison also preserves its two earlier controls.

Choose **AI decisions** to replay four Claude Code actions from the public [orbit-billing repository](https://github.com/ffelten/orbit-billing). The test expects an exception for an unknown coupon. Ask GPT-6 Luna “Why did the tests pass if Sentry caught an error?” from any step. The report includes the reviewed actions and recorded answers and excludes your conversation.

The replay uses session 0 of Entire checkpoint `d6c619d8c184`. Its four records are numbered by line in `transcript.jsonl`. To verify the summaries locally, run `node --experimental-strip-types scripts/verify-replay.mjs /path/to/orbit-billing` with the source commit and the full `entire/checkpoints/v1` history available locally. Only summaries are included in the demo and its model context. This reads an existing public checkpoint and does not create a session in your Entire account.

The replay uses reviewed test fields in `lib/publicRun.ts` and a PCM copy of the test clip in `public/demo/question.wav`. The English follow-up was recorded separately against the same incident. Two valid coupons were checked locally against the same revision. Only the rejected coupon generated a Sentry event. The public action cannot query team incidents. A live question or a fresh Daytona test can trigger paid inference.
