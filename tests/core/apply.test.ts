import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { applyPlan } from "../../src/core/apply.js";
import { computePlan } from "../../src/core/plan.js";
import { readProjectState, readManifest } from "../../src/core/project.js";
import { projectSettingsFile } from "../../src/core/paths.js";
import { makeTmpPaths, writeJson, readJson, type TmpContext } from "../helpers/tmp.js";
import { fixtureCatalog } from "../helpers/fixtures.js";
import { makeFakePi, type FakePi } from "../helpers/fake-pi.js";
import type { Catalog } from "../../src/core/schemas.js";
import type { PiInfo } from "../../src/core/pi-cli.js";

let ctx: TmpContext;
let catalog: Catalog;
let fake: FakePi;
let pi: PiInfo;

beforeEach(() => {
  ctx = makeTmpPaths();
  catalog = fixtureCatalog(ctx.paths);
  fake = makeFakePi(path.join(ctx.root, "bin"));
  pi = { binPath: fake.binPath, version: "0.80.10" };
});
afterEach(() => ctx.cleanup());

const fullSelection = {
  entryIds: ["alpha", "beta", "wigolo", "my-ext"],
  settings: { defaultModel: "gpt-x" as const },
};

async function applyFull(env: Record<string, string> = {}) {
  const state = readProjectState(ctx.projectDir);
  const plan = computePlan(catalog, state, fullSelection, ctx.paths);
  return applyPlan({
    projectDir: ctx.projectDir,
    plan,
    paths: ctx.paths,
    pi,
    env: { ...fake.env, ...env },
  });
}

describe("applyPlan", () => {
  it("applies a full plan to a fresh project", async () => {
    const newDir = path.join(ctx.root, "brand-new");
    const plan = computePlan(
      catalog,
      readProjectState(newDir),
      fullSelection,
      ctx.paths,
    );
    const reports = await applyPlan({
      projectDir: newDir,
      plan,
      paths: ctx.paths,
      pi,
      env: fake.env,
    });
    expect(reports.every((r) => r.status === "done")).toBe(true);
    const settings = readJson(projectSettingsFile(newDir));
    expect(settings.packages).toEqual(["npm:alpha", "npm:beta"]);
    expect(settings.defaultModel).toBe("gpt-x");
    const mcp = readJson(path.join(newDir, ".pi", "mcp.json"));
    expect(mcp.mcpServers.wigolo.command).toBe("npx");
    expect(fs.existsSync(path.join(newDir, ".pi", "extensions", "my-ext.ts"))).toBe(true);
    const manifest = readManifest(newDir);
    expect(manifest.assets["my-ext"]).toEqual(["extensions/my-ext.ts"]);
    expect(manifest.mcpKeys).toEqual(["wigolo"]);
  });

  it("preserves unknown keys when merging settings and mcp", async () => {
    writeJson(projectSettingsFile(ctx.projectDir), { weird: true });
    writeJson(path.join(ctx.projectDir, ".pi", "mcp.json"), {
      mcpServers: { strange: { command: "s" } },
      topLevelExtra: 1,
    });
    await applyFull();
    const settings = readJson(projectSettingsFile(ctx.projectDir));
    expect(settings.weird).toBe(true);
    const mcp = readJson(path.join(ctx.projectDir, ".pi", "mcp.json"));
    expect(mcp.topLevelExtra).toBe(1);
    expect(mcp.mcpServers.strange.command).toBe("s");
    expect(mcp.mcpServers.wigolo).toBeDefined();
  });

  it("continues after a failed install and reports it", async () => {
    const reports = await applyFull({ FAKE_PI_FAIL_ON: "npm:alpha" });
    const failed = reports.find(
      (r) => r.action.kind === "install-package" && (r.action as any).source === "npm:alpha",
    );
    expect(failed?.status).toBe("failed");
    expect(failed?.message).toMatch(/simulated failure/);
    const others = reports.filter((r) => r !== failed);
    expect(others.every((r) => r.status === "done")).toBe(true);
  });

  it("is idempotent: re-running yields an empty plan", async () => {
    await applyFull();
    const state = readProjectState(ctx.projectDir);
    expect(computePlan(catalog, state, fullSelection, ctx.paths)).toEqual([]);
  });

  it("reverses everything on deselection", async () => {
    await applyFull();
    const state = readProjectState(ctx.projectDir);
    const plan = computePlan(catalog, state, { entryIds: [], settings: {} }, ctx.paths);
    const reports = await applyPlan({
      projectDir: ctx.projectDir,
      plan,
      paths: ctx.paths,
      pi,
      env: fake.env,
    });
    expect(reports.every((r) => r.status === "done")).toBe(true);
    const settings = readJson(projectSettingsFile(ctx.projectDir));
    expect(settings.packages).toEqual([]);
    const mcp = readJson(path.join(ctx.projectDir, ".pi", "mcp.json"));
    expect(mcp.mcpServers).toEqual({});
    expect(fs.existsSync(path.join(ctx.projectDir, ".pi", "extensions", "my-ext.ts"))).toBe(false);
    expect(fs.existsSync(path.join(ctx.projectDir, ".pi", "extensions"))).toBe(false);
    const manifest = readManifest(ctx.projectDir);
    expect(manifest.assets).toEqual({});
    expect(manifest.mcpKeys).toEqual([]);
  });
});
