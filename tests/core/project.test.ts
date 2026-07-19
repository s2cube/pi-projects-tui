import { describe, it, expect, beforeEach, afterEach } from "vitest";
import path from "node:path";
import {
  readProjectState,
  readManifest,
  writeManifest,
} from "../../src/core/project.js";
import { projectSettingsFile, projectMcpFile } from "../../src/core/paths.js";
import { makeTmpPaths, writeJson, type TmpContext } from "../helpers/tmp.js";

let ctx: TmpContext;
beforeEach(() => (ctx = makeTmpPaths()));
afterEach(() => ctx.cleanup());

describe("readProjectState", () => {
  it("returns empty state when .pi does not exist", () => {
    const s = readProjectState(ctx.projectDir);
    expect(s.exists).toBe(false);
    expect(s.packages).toEqual([]);
    expect(s.mcpServers).toEqual({});
    expect(s.settings).toEqual({});
    expect(s.manifest).toEqual({ assets: {}, mcpKeys: [] });
    expect(s.piDir).toBe(path.join(ctx.projectDir, ".pi"));
  });

  it("normalizes packages from string and object forms", () => {
    writeJson(projectSettingsFile(ctx.projectDir), {
      packages: ["npm:a", { source: "npm:b", skills: ["only-this"] }],
      defaultModel: "gpt-x",
      defaultProvider: "openai",
      defaultThinkingLevel: "high",
      unknownKey: 42,
    });
    const s = readProjectState(ctx.projectDir);
    expect(s.exists).toBe(true);
    expect(s.packages).toEqual(["npm:a", "npm:b"]);
    expect(s.settings).toEqual({
      defaultModel: "gpt-x",
      defaultProvider: "openai",
      defaultThinkingLevel: "high",
    });
    expect((s.settingsRaw as any).unknownKey).toBe(42);
  });

  it("reads mcp servers", () => {
    writeJson(projectMcpFile(ctx.projectDir), {
      mcpServers: { wigolo: { command: "npx", args: ["-y", "wigolo"] } },
    });
    const s = readProjectState(ctx.projectDir);
    expect(Object.keys(s.mcpServers)).toEqual(["wigolo"]);
  });

  it("roundtrips manifest", () => {
    writeManifest(ctx.projectDir, {
      assets: { foo: ["extensions/foo.ts"] },
      mcpKeys: ["wigolo"],
    });
    expect(readManifest(ctx.projectDir)).toEqual({
      assets: { foo: ["extensions/foo.ts"] },
      mcpKeys: ["wigolo"],
    });
    const s = readProjectState(ctx.projectDir);
    expect(s.manifest.assets.foo).toEqual(["extensions/foo.ts"]);
  });
});
