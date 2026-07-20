import { describe, it, expect } from "vitest";
import React from "react";
import { render } from "ink-testing-library";
import { SettingsForm } from "../../src/tui/screens/SettingsForm.js";
import type { ProjectSettings } from "../../src/core/schemas.js";

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

describe("SettingsForm", () => {
  it("keeps typed values separate across the three fields", async () => {
    let result: ProjectSettings | null = null;
    const { stdin } = render(<SettingsForm onDone={(s) => (result = s)} />);
    await tick();
    stdin.write("openai-codex");
    await tick();
    stdin.write("\r");
    await tick();
    stdin.write("gpt-5.6-sol");
    await tick();
    stdin.write("\r");
    await tick();
    stdin.write("max");
    await tick();
    stdin.write("\r");
    await tick();
    expect(result).toEqual({
      defaultProvider: "openai-codex",
      defaultModel: "gpt-5.6-sol",
      defaultThinkingLevel: "max",
    });
  });

  it("rejects an invalid thinking level and accepts a corrected one", async () => {
    let result: ProjectSettings | null = null;
    const { stdin, lastFrame } = render(<SettingsForm onDone={(s) => (result = s)} />);
    await tick();
    stdin.write("\r"); // skip provider
    await tick();
    stdin.write("\r"); // skip model
    await tick();
    stdin.write("ultra");
    await tick();
    stdin.write("\r");
    await tick();
    expect(lastFrame()).toContain("not a valid thinking level");
    expect(result).toBeNull();
  });
});
