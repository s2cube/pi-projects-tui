import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  listGlobalItems,
  previewMigration,
  applyMigration,
  undoMigration,
} from "../../src/core/migrate.js";
import { loadCatalog, loadTemplates } from "../../src/core/store.js";
import { makeTmpPaths, writeJson, readJson, type TmpContext } from "../helpers/tmp.js";
import { makeFakePi, type FakePi } from "../helpers/fake-pi.js";
import type { MigratePlan } from "../../src/core/migrate.js";

let ctx: TmpContext;
let fake: FakePi;

beforeEach(() => {
  ctx = makeTmpPaths();
  writeJson(ctx.paths.globalSettingsFile, {
    packages: ["npm:pi-subagents", "npm:@ayulab/pi-rewind", "npm:pi-mcp-adapter"],
    theme: "coffeehouse",
  });
  writeJson(ctx.paths.globalMcpFile, {
    mcpServers: { wigolo: { command: "npx", args: ["-y", "wigolo"] } },
    extraKey: true,
  });
  fake = makeFakePi(path.join(ctx.root, "bin"), ctx.paths.globalSettingsFile);
});
afterEach(() => ctx.cleanup());

function standardPlan(): MigratePlan {
  const items = listGlobalItems(ctx.paths);
  return {
    templateName: "My defaults",
    items: items.map((item) => {
      if (item.id === "pi-subagents") return { ...item, choice: "local" as const };
      if (item.id === "wigolo") return { ...item, choice: "local" as const };
      if (item.id === "pi-rewind") return { ...item, choice: "drop" as const };
      return { ...item, choice: "keep" as const };
    }),
  };
}

describe("listGlobalItems", () => {
  it("lists packages and mcp servers", () => {
    const items = listGlobalItems(ctx.paths);
    expect(items.map((i) => `${i.kind}:${i.id}`).sort()).toEqual([
      "mcp:wigolo",
      "package:pi-mcp-adapter",
      "package:pi-rewind",
      "package:pi-subagents",
    ]);
  });
});

describe("previewMigration", () => {
  it("computes removals, template, and new catalog entries", () => {
    const preview = previewMigration(standardPlan(), ctx.paths, { entries: [] });
    expect(preview.removedSources.sort()).toEqual([
      "npm:@ayulab/pi-rewind",
      "npm:pi-subagents",
    ]);
    expect(preview.keptMcpKeys).toEqual([]);
    expect(preview.template.name).toBe("My defaults");
    expect(preview.template.entries.sort()).toEqual(["pi-subagents", "wigolo"]);
    // new entries: only items going local join the catalog
    expect(preview.newEntries.map((e) => e.id).sort()).toEqual([
      "pi-subagents",
      "wigolo",
    ]);
  });
});

describe("applyMigration + undoMigration", () => {
  it("backs up, removes via pi, rewrites mcp.json, saves catalog+template", async () => {
    const before = fs.readFileSync(ctx.paths.globalSettingsFile, "utf8");
    const result = await applyMigration({
      plan: standardPlan(),
      paths: ctx.paths,
      catalog: { entries: [] },
      templates: { templates: [] },
      pi: { binPath: fake.binPath, version: "0.80.10" },
      env: fake.env,
    });
    // backup is byte-identical
    expect(fs.readFileSync(path.join(result.backupDir, "settings.json"), "utf8")).toBe(before);
    expect(fs.existsSync(path.join(result.backupDir, "mcp.json"))).toBe(true);
    // fake pi got global removes for local+drop packages
    const removed = fake
      .invocations()
      .filter((a) => a[0] === "remove")
      .map((a) => a.slice(1).find((x) => !x.startsWith("-")));
    expect(removed?.sort()).toEqual(["npm:@ayulab/pi-rewind", "npm:pi-subagents"]);
    // global settings no longer have removed packages
    const settings = readJson(ctx.paths.globalSettingsFile);
    expect(settings.packages).toEqual(["npm:pi-mcp-adapter"]);
    // mcp.json keeps only kept keys, preserves extra top-level keys
    const mcp = readJson(ctx.paths.globalMcpFile);
    expect(mcp.mcpServers).toEqual({});
    expect(mcp.extraKey).toBe(true);
    // catalog + template persisted
    expect(loadCatalog(ctx.paths).entries.map((e) => e.id).sort()).toEqual([
      "pi-subagents",
      "wigolo",
    ]);
    const templates = loadTemplates(ctx.paths).templates;
    expect(templates).toHaveLength(1);
    expect(templates[0].entries.sort()).toEqual(["pi-subagents", "wigolo"]);
  });

  it("undoMigration restores the latest backup", async () => {
    const beforeSettings = fs.readFileSync(ctx.paths.globalSettingsFile, "utf8");
    const beforeMcp = fs.readFileSync(ctx.paths.globalMcpFile, "utf8");
    await applyMigration({
      plan: standardPlan(),
      paths: ctx.paths,
      catalog: { entries: [] },
      templates: { templates: [] },
      pi: { binPath: fake.binPath, version: "0.80.10" },
      env: fake.env,
    });
    expect(fs.readFileSync(ctx.paths.globalSettingsFile, "utf8")).not.toBe(beforeSettings);
    const { restored } = undoMigration(ctx.paths);
    expect(restored.length).toBe(2);
    expect(fs.readFileSync(ctx.paths.globalSettingsFile, "utf8")).toBe(beforeSettings);
    expect(fs.readFileSync(ctx.paths.globalMcpFile, "utf8")).toBe(beforeMcp);
  });

  it("undoMigration throws when there is no backup", () => {
    expect(() => undoMigration(ctx.paths)).toThrow(/no.*backup/i);
  });
});
