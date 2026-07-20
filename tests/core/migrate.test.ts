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

describe("resource migration (loose global files)", () => {
  function seedResources() {
    const agent = ctx.paths.piAgentDir;
    fs.mkdirSync(path.join(agent, "extensions"), { recursive: true });
    fs.writeFileSync(path.join(agent, "extensions", "orca-prefill.ts"), "export {}\n");
    fs.mkdirSync(path.join(agent, "themes"), { recursive: true });
    fs.writeFileSync(path.join(agent, "themes", "coffeehouse.json"), "{}\n");
    fs.mkdirSync(path.join(agent, "skills", "openshell"), { recursive: true });
    fs.writeFileSync(path.join(agent, "skills", "openshell", "SKILL.md"), "# openshell\n");
    fs.writeFileSync(path.join(agent, "extensions", ".DS_Store"), "");
  }

  function resourcePlan(): MigratePlan {
    const items = listGlobalItems(ctx.paths);
    return {
      templateName: "My defaults",
      items: items.map((item) => {
        if (item.kind !== "resource") return { ...item, choice: "keep" as const };
        if (item.id === "coffeehouse") return { ...item, choice: "drop" as const };
        return { ...item, choice: "local" as const };
      }),
    };
  }

  it("lists loose resources from all resource dirs, skipping hidden files", () => {
    seedResources();
    const items = listGlobalItems(ctx.paths).filter((i) => i.kind === "resource");
    expect(items.map((i) => i.label).sort()).toEqual([
      "extensions/orca-prefill.ts",
      "skills/openshell",
      "themes/coffeehouse.json",
    ]);
    expect(items.find((i) => i.label === "extensions/orca-prefill.ts")?.id).toBe("orca-prefill");
    expect(items.find((i) => i.label === "themes/coffeehouse.json")?.id).toBe("coffeehouse");
  });

  it("preview turns local resources into asset entries and template members", () => {
    seedResources();
    const preview = previewMigration(resourcePlan(), ctx.paths, { entries: [] });
    const asset = preview.newEntries.find((e) => e.id === "orca-prefill");
    expect(asset?.type).toBe("asset");
    expect(asset?.assetDir).toBe("library/orca-prefill");
    expect(preview.template.entries).toContain("orca-prefill");
    expect(preview.template.entries).toContain("openshell");
    expect(preview.template.entries).not.toContain("coffeehouse");
  });

  it("apply moves local resources into the library, deletes dropped, backs up all", async () => {
    seedResources();
    const result = await applyMigration({
      plan: resourcePlan(),
      paths: ctx.paths,
      catalog: { entries: [] },
      templates: { templates: [] },
      pi: { binPath: fake.binPath, version: "0.80.10" },
      env: fake.env,
    });
    expect(result.failures).toEqual([]);
    const agent = ctx.paths.piAgentDir;
    // moved out of global
    expect(fs.existsSync(path.join(agent, "extensions", "orca-prefill.ts"))).toBe(false);
    expect(fs.existsSync(path.join(agent, "skills", "openshell"))).toBe(false);
    // dropped
    expect(fs.existsSync(path.join(agent, "themes", "coffeehouse.json"))).toBe(false);
    // in library, preserving relative path
    expect(
      fs.readFileSync(
        path.join(ctx.paths.libraryDir, "orca-prefill", "extensions", "orca-prefill.ts"),
        "utf8",
      ),
    ).toBe("export {}\n");
    expect(
      fs.existsSync(
        path.join(ctx.paths.libraryDir, "openshell", "skills", "openshell", "SKILL.md"),
      ),
    ).toBe(true);
    // backed up (including the dropped one)
    expect(
      fs.existsSync(path.join(result.backupDir, "extensions", "orca-prefill.ts")),
    ).toBe(true);
    expect(fs.existsSync(path.join(result.backupDir, "themes", "coffeehouse.json"))).toBe(true);
    expect(
      fs.existsSync(path.join(result.backupDir, "skills", "openshell", "SKILL.md")),
    ).toBe(true);
    // catalog + template
    const catalog = loadCatalog(ctx.paths);
    expect(catalog.entries.find((e) => e.id === "openshell")?.type).toBe("asset");
    const template = loadTemplates(ctx.paths).templates[0];
    expect(template.entries).toEqual(expect.arrayContaining(["orca-prefill", "openshell"]));
  });

  it("undo restores moved and dropped resources", async () => {
    seedResources();
    await applyMigration({
      plan: resourcePlan(),
      paths: ctx.paths,
      catalog: { entries: [] },
      templates: { templates: [] },
      pi: { binPath: fake.binPath, version: "0.80.10" },
      env: fake.env,
    });
    const { restored } = undoMigration(ctx.paths);
    const agent = ctx.paths.piAgentDir;
    expect(fs.readFileSync(path.join(agent, "extensions", "orca-prefill.ts"), "utf8")).toBe(
      "export {}\n",
    );
    expect(fs.existsSync(path.join(agent, "themes", "coffeehouse.json"))).toBe(true);
    expect(fs.existsSync(path.join(agent, "skills", "openshell", "SKILL.md"))).toBe(true);
    expect(restored.some((r) => r.includes("extensions"))).toBe(true);
  });

  it("re-running migrate with the same preset name merges entries", async () => {
    seedResources();
    // first run: only the extension goes local
    const items1 = listGlobalItems(ctx.paths);
    await applyMigration({
      plan: {
        templateName: "My defaults",
        items: items1.map((i) => ({
          ...i,
          choice: i.id === "orca-prefill" ? ("local" as const) : ("keep" as const),
        })),
      },
      paths: ctx.paths,
      catalog: { entries: [] },
      templates: { templates: [] },
      pi: { binPath: fake.binPath, version: "0.80.10" },
      env: fake.env,
    });
    // second run: the skill goes local
    const items2 = listGlobalItems(ctx.paths);
    const result2 = await applyMigration({
      plan: {
        templateName: "My defaults",
        items: items2.map((i) => ({
          ...i,
          choice: i.id === "openshell" ? ("local" as const) : ("keep" as const),
        })),
      },
      paths: ctx.paths,
      catalog: loadCatalog(ctx.paths),
      templates: loadTemplates(ctx.paths),
      pi: { binPath: fake.binPath, version: "0.80.10" },
      env: fake.env,
    });
    const template = result2.templates.templates.find((t) => t.id === "my-defaults");
    expect(template?.entries).toEqual(expect.arrayContaining(["orca-prefill", "openshell"]));
  });
});

describe("shared ~/.agents/skills migration + theme reference fix", () => {
  function seedShared() {
    const agentsSkills = ctx.paths.agentsSkillsDir;
    fs.mkdirSync(path.join(agentsSkills, "openshell"), { recursive: true });
    fs.writeFileSync(path.join(agentsSkills, "openshell", "SKILL.md"), "# openshell\n");
    fs.mkdirSync(path.join(agentsSkills, "hallmark"), { recursive: true });
    fs.writeFileSync(path.join(agentsSkills, "hallmark", "SKILL.md"), "# hallmark\n");
    const agent = ctx.paths.piAgentDir;
    fs.mkdirSync(path.join(agent, "themes"), { recursive: true });
    fs.writeFileSync(path.join(agent, "themes", "coffeehouse.json"), "{}\n");
  }

  it("lists shared agents skills with a distinct label", () => {
    seedShared();
    const items = listGlobalItems(ctx.paths).filter((i) => i.kind === "resource");
    const labels = items.map((i) => i.label);
    expect(labels).toContain("~/.agents/skills/openshell");
    expect(labels).toContain("~/.agents/skills/hallmark");
  });

  it("moves a shared skill into the library and restores it on undo", async () => {
    seedShared();
    const items = listGlobalItems(ctx.paths);
    await applyMigration({
      plan: {
        templateName: "My defaults",
        items: items.map((i) => ({
          ...i,
          choice: i.id === "openshell" ? ("local" as const) : ("keep" as const),
        })),
      },
      paths: ctx.paths,
      catalog: { entries: [] },
      templates: { templates: [] },
      pi: { binPath: fake.binPath, version: "0.80.10" },
      env: fake.env,
    });
    expect(fs.existsSync(path.join(ctx.paths.agentsSkillsDir, "openshell"))).toBe(false);
    expect(fs.existsSync(path.join(ctx.paths.agentsSkillsDir, "hallmark"))).toBe(true);
    expect(
      fs.existsSync(
        path.join(ctx.paths.libraryDir, "openshell", "skills", "openshell", "SKILL.md"),
      ),
    ).toBe(true);
    const { restored } = undoMigration(ctx.paths);
    expect(fs.existsSync(path.join(ctx.paths.agentsSkillsDir, "openshell", "SKILL.md"))).toBe(
      true,
    );
    expect(restored.some((r) => r.includes(".agents"))).toBe(true);
  });

  it("resets global theme setting when the referenced theme is migrated away", async () => {
    seedShared();
    const items = listGlobalItems(ctx.paths);
    await applyMigration({
      plan: {
        templateName: "My defaults",
        items: items.map((i) => ({
          ...i,
          choice: i.id === "coffeehouse" ? ("local" as const) : ("keep" as const),
        })),
      },
      paths: ctx.paths,
      catalog: { entries: [] },
      templates: { templates: [] },
      pi: { binPath: fake.binPath, version: "0.80.10" },
      env: fake.env,
    });
    const settings = readJson(ctx.paths.globalSettingsFile);
    expect(settings.theme).toBeUndefined();
    expect(settings.packages).toBeDefined(); // untouched otherwise
  });
});

describe("no empty presets", () => {
  it("does not create a preset when nothing is marked local", async () => {
    const items = listGlobalItems(ctx.paths);
    const result = await applyMigration({
      plan: {
        templateName: "pointless",
        items: items.map((i) => ({ ...i, choice: "drop" as const })),
      },
      paths: ctx.paths,
      catalog: { entries: [] },
      templates: { templates: [] },
      pi: { binPath: fake.binPath, version: "0.80.10" },
      env: fake.env,
    });
    expect(result.templates.templates).toEqual([]);
    expect(loadTemplates(ctx.paths).templates).toEqual([]);
  });
});
