import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { findHarvestCandidates, harvestCandidate } from "../../src/core/harvest.js";
import { writeManifest } from "../../src/core/project.js";
import { makeTmpPaths, writeJson, type TmpContext } from "../helpers/tmp.js";

let ctx: TmpContext;
beforeEach(() => (ctx = makeTmpPaths()));
afterEach(() => ctx.cleanup());

function seedProjectPi() {
  const pi = path.join(ctx.projectDir, ".pi");
  fs.mkdirSync(path.join(pi, "extensions"), { recursive: true });
  fs.writeFileSync(path.join(pi, "extensions", "mine.ts"), "export {}\n");
  fs.mkdirSync(path.join(pi, "skills", "review"), { recursive: true });
  fs.writeFileSync(path.join(pi, "skills", "review", "SKILL.md"), "# review\n");
  fs.mkdirSync(path.join(pi, "npm"), { recursive: true });
  fs.writeFileSync(path.join(pi, "npm", "package.json"), "{}");
  fs.writeFileSync(path.join(pi, ".DS_Store"), "");
  writeJson(path.join(pi, "settings.json"), { packages: [] });
  writeJson(path.join(pi, "mcp.json"), { mcpServers: {} });
  return pi;
}

describe("findHarvestCandidates", () => {
  it("finds top-level files and dirs in resource dirs only", () => {
    seedProjectPi();
    const candidates = findHarvestCandidates(ctx.projectDir);
    expect(candidates).toEqual([
      { relPath: "extensions/mine.ts", resourceDir: "extensions", isDir: false },
      { relPath: "skills/review", resourceDir: "skills", isDir: true },
    ]);
  });

  it("excludes manifest-owned asset files", () => {
    seedProjectPi();
    writeManifest(ctx.projectDir, {
      assets: { mine: ["extensions/mine.ts"] },
      mcpKeys: [],
    });
    const candidates = findHarvestCandidates(ctx.projectDir);
    expect(candidates).toEqual([
      { relPath: "skills/review", resourceDir: "skills", isDir: true },
    ]);
  });

  it("returns empty when no .pi", () => {
    expect(findHarvestCandidates(ctx.projectDir)).toEqual([]);
  });
});

describe("harvestCandidate", () => {
  const meta = {
    id: "mine",
    name: "Mine",
    description: "my extension",
    categories: ["extensions"],
    favourite: false,
  };

  it("copies files to the library and creates an asset entry", () => {
    seedProjectPi();
    const [candidate] = findHarvestCandidates(ctx.projectDir);
    const result = harvestCandidate(
      ctx.projectDir,
      candidate,
      meta,
      ctx.paths,
      { entries: [] },
    );
    expect(result.changed).toBe(true);
    expect(result.entry.type).toBe("asset");
    expect(result.entry.assetDir).toBe("library/mine");
    expect(result.catalog.entries).toHaveLength(1);
    const copied = path.join(ctx.paths.libraryDir, "mine", "extensions", "mine.ts");
    expect(fs.readFileSync(copied, "utf8")).toBe("export {}\n");
  });

  it("harvests a directory candidate recursively", () => {
    seedProjectPi();
    const dirCandidate = findHarvestCandidates(ctx.projectDir).find((c) => c.isDir)!;
    const result = harvestCandidate(
      ctx.projectDir,
      dirCandidate,
      { ...meta, id: "review-skill", name: "Review skill" },
      ctx.paths,
      { entries: [] },
    );
    const copied = path.join(
      ctx.paths.libraryDir,
      "review-skill",
      "skills",
      "review",
      "SKILL.md",
    );
    expect(fs.existsSync(copied)).toBe(true);
    expect(result.entry.assetDir).toBe("library/review-skill");
  });

  it("detects changed vs unchanged on re-harvest", () => {
    seedProjectPi();
    const [candidate] = findHarvestCandidates(ctx.projectDir);
    let { catalog } = harvestCandidate(ctx.projectDir, candidate, meta, ctx.paths, {
      entries: [],
    });
    const again = harvestCandidate(ctx.projectDir, candidate, meta, ctx.paths, catalog);
    expect(again.changed).toBe(false);
    fs.writeFileSync(
      path.join(ctx.projectDir, ".pi", "extensions", "mine.ts"),
      "export const x = 1\n",
    );
    const third = harvestCandidate(ctx.projectDir, candidate, meta, ctx.paths, again.catalog);
    expect(third.changed).toBe(true);
    const copied = path.join(ctx.paths.libraryDir, "mine", "extensions", "mine.ts");
    expect(fs.readFileSync(copied, "utf8")).toBe("export const x = 1\n");
  });
});

describe("harvest covers every resource type", () => {
  it("finds candidates in extensions, skills, prompts, agents, and themes", () => {
    const pi = path.join(ctx.projectDir, ".pi");
    fs.mkdirSync(path.join(pi, "extensions"), { recursive: true });
    fs.writeFileSync(path.join(pi, "extensions", "e.ts"), "");
    fs.mkdirSync(path.join(pi, "skills", "s"), { recursive: true });
    fs.writeFileSync(path.join(pi, "skills", "s", "SKILL.md"), "# s");
    fs.mkdirSync(path.join(pi, "prompts"), { recursive: true });
    fs.writeFileSync(path.join(pi, "prompts", "p.md"), "");
    fs.mkdirSync(path.join(pi, "agents"), { recursive: true });
    fs.writeFileSync(path.join(pi, "agents", "a.md"), "");
    fs.mkdirSync(path.join(pi, "themes"), { recursive: true });
    fs.writeFileSync(path.join(pi, "themes", "t.json"), "{}");
    const dirs = findHarvestCandidates(ctx.projectDir).map((c) => c.resourceDir).sort();
    expect(dirs).toEqual(["agents", "extensions", "prompts", "skills", "themes"]);
  });
});
