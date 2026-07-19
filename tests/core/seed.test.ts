import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { guessCategories, seedCandidates, applySeed } from "../../src/core/seed.js";
import { loadCatalog } from "../../src/core/store.js";
import { makeTmpPaths, writeJson, type TmpContext } from "../helpers/tmp.js";

let ctx: TmpContext;
beforeEach(() => {
  ctx = makeTmpPaths();
  writeJson(ctx.paths.globalSettingsFile, {
    packages: [
      "npm:pi-subagents",
      "npm:@ayulab/pi-rewind",
      { source: "npm:@vigolium/piolium" },
      "npm:pi-mcp-adapter",
    ],
    defaultProvider: "openai-codex",
  });
  writeJson(ctx.paths.globalMcpFile, {
    mcpServers: { wigolo: { command: "npx", args: ["-y", "wigolo"], directTools: true } },
  });
});
afterEach(() => ctx.cleanup());

describe("guessCategories", () => {
  it("maps known keywords", () => {
    expect(guessCategories("pi-subagents")).toEqual(["agents", "orchestration"]);
    expect(guessCategories("pi-rewind")).toEqual(["session-tools"]);
    expect(guessCategories("pi-mcp-adapter")).toEqual(["mcp"]);
    expect(guessCategories("piolium")).toEqual(["ui"]);
    expect(guessCategories("wigolo")).toEqual(["web", "search"]);
    expect(guessCategories("my-skills-pack")).toEqual(["skills"]);
    expect(guessCategories("whatever")).toEqual(["misc"]);
  });
});

describe("seedCandidates", () => {
  it("builds entries from global settings and mcp.json with slugged ids", () => {
    const entries = seedCandidates(ctx.paths, { entries: [] });
    const ids = entries.map((e) => e.id).sort();
    expect(ids).toEqual([
      "pi-mcp-adapter",
      "pi-rewind",
      "pi-subagents",
      "piolium",
      "wigolo",
    ]);
    const sub = entries.find((e) => e.id === "pi-subagents")!;
    expect(sub.type).toBe("package");
    expect(sub.source).toBe("npm:pi-subagents");
    expect(sub.categories).toEqual(["agents", "orchestration"]);
    const wig = entries.find((e) => e.id === "wigolo")!;
    expect(wig.type).toBe("mcp");
    expect(wig.mcp).toEqual({ command: "npx", args: ["-y", "wigolo"], directTools: true });
  });

  it("skips ids already in the catalog", () => {
    const existing = {
      entries: [
        {
          id: "wigolo",
          type: "mcp" as const,
          name: "Wigolo",
          description: "",
          categories: [],
          favourite: false,
          mcp: { command: "npx", args: [] },
        },
      ],
    };
    const entries = seedCandidates(ctx.paths, existing);
    expect(entries.map((e) => e.id)).not.toContain("wigolo");
    expect(entries).toHaveLength(4);
  });

  it("returns empty when no global config exists", () => {
    const empty = makeTmpPaths();
    expect(seedCandidates(empty.paths, { entries: [] })).toEqual([]);
    empty.cleanup();
  });
});

describe("applySeed", () => {
  it("persists seeded entries", () => {
    const entries = seedCandidates(ctx.paths, { entries: [] });
    applySeed(ctx.paths, { entries: [] }, entries);
    expect(loadCatalog(ctx.paths).entries).toHaveLength(5);
  });
});
