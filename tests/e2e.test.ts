import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { seedCandidates, applySeed } from "../src/core/seed.js";
import { loadCatalog, saveCatalog, upsertEntry } from "../src/core/store.js";
import { readProjectState, readManifest } from "../src/core/project.js";
import { computePlan } from "../src/core/plan.js";
import { applyPlan } from "../src/core/apply.js";
import { projectSettingsFile } from "../src/core/paths.js";
import { makeTmpPaths, writeJson, readJson, type TmpContext } from "./helpers/tmp.js";
import { makeFakePi, type FakePi } from "./helpers/fake-pi.js";

let ctx: TmpContext;
let fake: FakePi;

beforeEach(() => {
  ctx = makeTmpPaths();
  fake = makeFakePi(path.join(ctx.root, "bin"));
  // A realistic global pi config (mirrors the user's real ~/.pi/agent).
  writeJson(ctx.paths.globalSettingsFile, {
    packages: [
      "npm:pi-subagents",
      "npm:@ayulab/pi-rewind",
      "npm:@vigolium/piolium",
      "npm:pi-mcp-adapter",
    ],
    defaultProvider: "openai-codex",
    defaultModel: "gpt-5.6-sol",
  });
  writeJson(ctx.paths.globalMcpFile, {
    mcpServers: { wigolo: { command: "npx", args: ["-y", "wigolo"], directTools: true } },
  });
});
afterEach(() => ctx.cleanup());

describe("e2e: seed → new project → idempotent re-run", () => {
  it("configures a fresh project end to end", async () => {
    // 1. First-run seeding from global config
    let catalog = applySeed(ctx.paths, { entries: [] }, seedCandidates(ctx.paths, { entries: [] }));
    expect(catalog.entries).toHaveLength(5);

    // 2. A harvested asset already in the library
    const libDir = path.join(ctx.paths.libraryDir, "review-skill", "skills", "review");
    fs.mkdirSync(libDir, { recursive: true });
    fs.writeFileSync(path.join(libDir, "SKILL.md"), "# review skill\n");
    catalog = upsertEntry(catalog, {
      id: "review-skill",
      type: "asset",
      name: "Review skill",
      description: "harvested",
      categories: ["skills"],
      favourite: true,
      assetDir: "library/review-skill",
    });
    saveCatalog(ctx.paths, catalog);

    // 3. New project: subagents + wigolo + the skill, with model defaults
    const projectDir = path.join(ctx.root, "new-app");
    const selection = {
      entryIds: ["pi-subagents", "wigolo", "review-skill"],
      settings: {
        defaultProvider: "openai-codex",
        defaultModel: "gpt-5.6-sol",
        defaultThinkingLevel: "high" as const,
      },
    };
    const plan = computePlan(
      loadCatalog(ctx.paths),
      readProjectState(projectDir),
      selection,
      ctx.paths,
    );
    expect(plan).toHaveLength(4); // install, add-mcp, copy-asset, merge-settings
    const reports = await applyPlan({
      projectDir,
      plan,
      paths: ctx.paths,
      pi: { binPath: fake.binPath, version: "0.80.10" },
      env: fake.env,
    });
    expect(reports.every((r) => r.status === "done")).toBe(true);

    // 4. Assert the resulting .pi/
    const settings = readJson(projectSettingsFile(projectDir));
    expect(settings.packages).toEqual(["npm:pi-subagents"]);
    expect(settings.defaultProvider).toBe("openai-codex");
    expect(settings.defaultModel).toBe("gpt-5.6-sol");
    expect(settings.defaultThinkingLevel).toBe("high");
    const mcp = readJson(path.join(projectDir, ".pi", "mcp.json"));
    expect(mcp.mcpServers.wigolo.directTools).toBe(true);
    expect(
      fs.readFileSync(
        path.join(projectDir, ".pi", "skills", "review", "SKILL.md"),
        "utf8",
      ),
    ).toBe("# review skill\n");
    const manifest = readManifest(projectDir);
    expect(manifest.assets["review-skill"]).toEqual(["skills/review/SKILL.md"]);
    expect(manifest.mcpKeys).toEqual(["wigolo"]);

    // 5. Idempotency: same selection again → empty plan
    const again = computePlan(
      loadCatalog(ctx.paths),
      readProjectState(projectDir),
      selection,
      ctx.paths,
    );
    expect(again).toEqual([]);
  });
});
