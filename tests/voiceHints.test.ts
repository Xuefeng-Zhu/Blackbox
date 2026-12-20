import { describe, expect, test } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import VoiceHints from "../components/VoiceHints";
import { personas } from "../lib/demoTriage";

const roster = personas.map((p) => ({ id: p.id, name: p.name }));
const render = (open?: boolean) =>
  renderToStaticMarkup(
    createElement(VoiceHints, {
      roster,
      issue: "BB-CLOCK",
      ...(open === undefined ? {} : { open }),
    }),
  );
const source = (path: string) => readFileSync(path, "utf8");

describe("Voice commands disclosure", () => {
  test("is collapsed by default with no visible command list", () => {
    const html = render();
    expect(html).toContain("Voice commands");
    expect(html).toMatch(/aria-expanded="false"/);
    expect(html).not.toMatch(/aria-expanded="true"/);
    expect(html).not.toContain("<ul");
    expect(html).not.toContain("Assign this incident to me");
  });

  test("still shows the existing commands and roster when opened", () => {
    const html = render(true);
    expect(html).toMatch(/aria-expanded="true"/);
    expect(html).toContain("<ul");
    expect(html).toContain("Assign this incident to me");
    expect(html).toContain("BB-CLOCK");
    for (const p of personas) expect(html).toContain(p.name);
  });

  test.each(["components/DemoMode.tsx", "components/TeamMode.tsx"])(
    "%s no longer renders it outside the call UI",
    (path) => {
      expect(source(path)).not.toMatch(/VoiceHints/);
    },
  );

  test.each(["app/demo/OnCall.tsx", "app/demo/LiveAgent.tsx"])(
    "%s keeps exactly one collapsed-by-default instance",
    (path) => {
      const uses = source(path).match(/<VoiceHints\b[^>]*>/g) ?? [];
      expect(uses).toHaveLength(1);
      expect(uses[0]).toContain("roster={triage.roster}");
      expect(uses[0]).toContain("issue={triage.issue}");
      expect(uses[0]).not.toMatch(/\bopen\b/);
    },
  );
});
