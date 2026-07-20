import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { loadPrefs, savePrefs, globalDefaults } from "../../src/core/prefs.js";
import { makeTmpPaths, writeJson, type TmpContext } from "../helpers/tmp.js";

let ctx: TmpContext;
beforeEach(() => (ctx = makeTmpPaths()));
afterEach(() => ctx.cleanup());

describe("prefs", () => {
  it("loadPrefs returns {} when file is missing", () => {
    const prefs = loadPrefs(ctx.paths);
    expect(prefs).toEqual({});
  });

  it("savePrefs and loadPrefs roundtrip", () => {
    const original = { migrateHintDismissed: true };
    savePrefs(ctx.paths, original);
    const loaded = loadPrefs(ctx.paths);
    expect(loaded).toEqual(original);
  });

  it("loadPrefs returns {} on invalid JSON", () => {
    const prefsFile = path.join(ctx.paths.piproDir, "settings.json");
    // Write invalid JSON directly
    fs.mkdirSync(path.dirname(prefsFile), { recursive: true });
    fs.writeFileSync(prefsFile, "{nope");
    const prefs = loadPrefs(ctx.paths);
    expect(prefs).toEqual({});
  });

  it("globalDefaults returns {} when file is missing", () => {
    const defaults = globalDefaults(ctx.paths);
    expect(defaults).toEqual({});
  });

  it("globalDefaults reads provider, model, and thinking level from global settings", () => {
    writeJson(ctx.paths.globalSettingsFile, {
      defaultProvider: "anthropic",
      defaultModel: "claude-3-sonnet-20250219",
      defaultThinkingLevel: "medium",
    });
    const defaults = globalDefaults(ctx.paths);
    expect(defaults).toEqual({
      defaultProvider: "anthropic",
      defaultModel: "claude-3-sonnet-20250219",
      defaultThinkingLevel: "medium",
    });
  });

  it("globalDefaults omits invalid thinking level but keeps other fields", () => {
    writeJson(ctx.paths.globalSettingsFile, {
      defaultProvider: "anthropic",
      defaultModel: "claude-3-sonnet-20250219",
      defaultThinkingLevel: "invalid-level",
    });
    const defaults = globalDefaults(ctx.paths);
    expect(defaults).toEqual({
      defaultProvider: "anthropic",
      defaultModel: "claude-3-sonnet-20250219",
    });
  });
});
