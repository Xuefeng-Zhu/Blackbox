import { supportsReplay, replayPhrase } from "./voiceReplay";
import { scrub } from "./investigation";
import type { Incident } from "./incident";

export const callSeconds = 300;
export const turnLimit = 3;
export function phoneConfig() {
  const {
    TWILIO_ACCOUNT_SID: account = "",
    TWILIO_AUTH_TOKEN: token = "",
    TWILIO_FROM_NUMBER: from = "",
    ONCALL_TO_NUMBER: to = "",
    ONCALL_PIN: pin = "",
    CONVEX_SITE_URL: site = "",
  } = process.env;
  const valid = (n: string) => /^\+[1-9]\d{7,14}$/.test(n);
  if (
    process.env.ONCALL_ENABLED !== "enabled" ||
    !/^AC[0-9a-f]{32}$/i.test(account) ||
    !token ||
    !valid(from) ||
    !valid(to) ||
    to === from ||
    !/^\d{6}$/.test(pin) ||
    !/^https:\/\/[a-z0-9.-]+$/i.test(site) ||
    !process.env.ASSEMBLYAI_API_KEY ||
    !process.env.OPENAI_API_KEY
  )
    return null;
  return { account, token, from, to, pin, base: site + "/oncall/" };
}
export const response = (body: string) => "<Response>" + body + "</Response>";
export const end = response("<Hangup/>");
function say(value: string) {
  const safe = scrub(value)
    .replace(/[\u0000-\u001f]/g, " ")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  return /[\u3400-\u9fff]/.test(value)
    ? '<Say voice="Polly.Zhiyu">' + safe + "</Say>"
    : "<Say>" + safe + "</Say>";
}
export function invite(base: string) {
  return response(
    '<Gather input="dtmf" numDigits="6" timeout="8" method="POST" action="' +
      base +
      'consent/0">' +
      say(
        "Blackbox automated on-call assistant. Twilio records each question. Assembly AI transcribes it and OpenAI processes the text. To agree and hear the incident, enter your six digit on-call PIN now. Otherwise hang up.",
      ) +
      "</Gather><Hangup/>",
  );
}
export function listen(base: string, turn: number, text: string) {
  return response(
    say(text) +
      (turn > turnLimit
        ? say("This ends the investigation. Goodbye.") + "<Hangup/>"
        : say("Ask your question after the beep. Press pound to finish.") +
          '<Record maxLength="20" timeout="5" finishOnKey="#" trim="do-not-trim" action="' +
          base +
          "wait/" +
          turn +
          '" method="POST" recordingStatusCallback="' +
          base +
          "media/" +
          turn +
          '" recordingStatusCallbackMethod="POST" recordingStatusCallbackEvent="completed absent"/>'),
  );
}
export function briefing(data: Incident) {
  return (
    "Incident " +
    data.id +
    " in " +
    data.environment +
    ". " +
    data.error.slice(0, 200) +
    ". " +
    (data.evidence
      ? "The linked checkpoint lists " + data.evidence.files.length + " files."
      : "No checkpoint is linked.") +
    (supportsReplay(data)
      ? " For a Daytona sandbox check, say, " + replayPhrase + "."
      : "")
  );
}
export function waiting(base: string, turn: number) {
  return response(
    '<Pause length="3"/><Redirect method="POST">' +
      base +
      "wait/" +
      turn +
      "</Redirect>",
  );
}
