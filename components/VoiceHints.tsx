import { rosterChoices, type RosterEntry } from "@/lib/voiceTriage";

// Discoverable voice command help, visible without a microphone.
export default function VoiceHints({
  roster,
  issue,
  open = false,
}: {
  roster: RosterEntry[];
  issue: string;
  open?: boolean;
}) {
  const choices = rosterChoices(roster);
  return (
    <details className="vc-hints" open={open}>
      <summary>Voice commands</summary>
      <p>
        Changes apply to <b>{issue}</b> only and always ask you to confirm.
      </p>
      <ul>
        <li>“Assign this incident to me” · “Claim this incident”</li>
        <li>
          “Assign this incident to{" "}
          {choices[0]?.entry.name.split(" ")[0] ?? "Casey"}” · “Hand off to …”
        </li>
        <li>“Unassign this incident”</li>
        <li>“Mark this incident as investigating / mitigated / resolved”</li>
        <li>“Reopen this incident”</li>
        <li lang="zh">
          我来认领这个事件 · 把这个事件转派给 … · 标记为已解决 ·
          重新打开这个事件
        </li>
        <li>Then say “Confirm” or “Cancel” (确认 / 取消).</li>
      </ul>
      {choices.length > 0 && (
        <p className="vc-roster">
          Teammates:{" "}
          {choices.map((c) => (
            <span key={c.entry.id}>
              {c.n} {c.entry.name}
            </span>
          ))}
          <small>Say a unique first name, full name or “teammate 2”.</small>
        </p>
      )}
    </details>
  );
}
