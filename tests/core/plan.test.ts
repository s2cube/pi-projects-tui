import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  computePlan,
  matchProjectToCatalog,
  describeAction,
} from "../../src/core/plan.js";
import { readProjectState } from "../../src/core/project.js";
import { projectSettingsFile, projectMcpFile } from "../../src/core/paths.js";
import { writeManifest } from "../../src/core/project.js";
import { makeTmpPaths, writeJson, type TmpContext } from "../helpers/tmp.js";
import { fixtureCatalog } from "../helpers/fixtures.js";
import type { Catalog } from "../../src/core/schemas.js";

let ctx: TmpContext;
let catalog: Catalog;
beforeEach(() => {
  ctx = makeTmpPaths();
  catalog = fixtureCatalog(ctx.paths);
});
afterEach(() => ctx.cleanup());

const fullSelection = {
  entryIds: ["alpha", "beta", "wigolo", "my-ext"],
  settings: { defaultModel: "gpt-x" as const },
};

describe("computePlan", () => {
  it("plans everything for a fresh project", () => {
    const state = readProjectState(ctx.projectDir);
    const plan = computePlan(catalog, state, fullSelection, ctx.paths);
    const kinds = plan.map((a) => a.kind).sort();
    expect(kinds).toEqual([
      "add-mcp",
      "copy-asset",
      "install-package",
      "install-package",
      "merge-settings",
    ]);
    const copy = plan.find((a) => a.kind === "copy-asset") as any;
    expect(copy.files).toEqual(["extensions/my-ext.ts"]);
  });

  it("yields empty plan when already applied", () => {
    writeJson(projectSettingsFile(ctx.projectDir), {
      packages: ["npm:alpha", "npm:beta"],
      defaultModel: "gpt-x",
    });
    writeJson(projectMcpFile(ctx.projectDir), {
      mcpServers: { wigolo: { command: "npx", args: ["-y", "wigolo"] } },
    });
    writeManifest(ctx.projectDir, {
      assets: { "my-ext": ["extensions/my-ext.ts"] },
      mcpKeys: ["wigolo"],
    });
    const state = readProjectState(ctx.projectDir);
    expect(computePlan(catalog, state, fullSelection, ctx.paths)).toEqual([]);
  });

  it("removes deselected managed items but never unmanaged ones", () => {
    writeJson(projectSettingsFile(ctx.projectDir), {
      packages: ["npm:alpha", "npm:unmanaged-thing"],
    });
    writeJson(projectMcpFile(ctx.projectDir), {
      mcpServers: {
        wigolo: { command: "npx", args: ["-y", "wigolo"] },
        strange: { command: "strange" },
      },
    });
    writeManifest(ctx.projectDir, {
      assets: { "my-ext": ["extensions/my-ext.ts"] },
      mcpKeys: ["wigolo"],
    });
    const state = readProjectState(ctx.projectDir);
    const plan = computePlan(
      catalog,
      state,
      { entryIds: [], settings: {} },
      ctx.paths,
    );
    expect(plan).toEqual(
      expect.arrayContaining([
        { kind: "remove-package", entryId: "alpha", source: "npm:alpha" },
        { kind: "remove-mcp", entryId: "wigolo", name: "wigolo" },
        {
          kind: "remove-asset",
          entryId: "my-ext",
          files: ["extensions/my-ext.ts"],
        },
      ]),
    );
    expect(plan).toHaveLength(3);
  });

  it("updates mcp when config drifts", () => {
    writeJson(projectMcpFile(ctx.projectDir), {
      mcpServers: { wigolo: { command: "npx", args: ["-y", "wigolo@old"] } },
    });
    const state = readProjectState(ctx.projectDir);
    const plan = computePlan(
      catalog,
      state,
      { entryIds: ["wigolo"], settings: {} },
      ctx.paths,
    );
    expect(plan.map((a) => a.kind)).toEqual(["add-mcp"]);
  });

  it("merges only differing settings keys", () => {
    writeJson(projectSettingsFile(ctx.projectDir), { defaultModel: "gpt-x" });
    const state = readProjectState(ctx.projectDir);
    const plan = computePlan(
      catalog,
      state,
      { entryIds: [], settings: { defaultModel: "gpt-x", defaultProvider: "openai" } },
      ctx.paths,
    );
    expect(plan).toEqual([
      { kind: "merge-settings", settings: { defaultProvider: "openai" } },
    ]);
  });
});

describe("matchProjectToCatalog", () => {
  it("prechecks matched entries and reports unmanaged", () => {
    writeJson(projectSettingsFile(ctx.projectDir), {
      packages: ["npm:alpha", "npm:mystery"],
    });
    writeJson(projectMcpFile(ctx.projectDir), {
      mcpServers: { strange: { command: "s" } },
    });
    writeManifest(ctx.projectDir, {
      assets: { "my-ext": ["extensions/my-ext.ts"] },
      mcpKeys: [],
    });
    const state = readProjectState(ctx.projectDir);
    const m = matchProjectToCatalog(catalog, state);
    expect(m.checkedIds.sort()).toEqual(["alpha", "my-ext"]);
    expect(m.unmanaged.packages).toEqual(["npm:mystery"]);
    expect(m.unmanaged.mcpKeys).toEqual(["strange"]);
  });
});

describe("describeAction", () => {
  it("is human readable", () => {
    expect(
      describeAction({ kind: "install-package", entryId: "alpha", source: "npm:alpha" }),
    ).toMatch(/pi install -l -a npm:alpha/);
    expect(describeAction({ kind: "remove-mcp", entryId: "w", name: "w" })).toMatch(
      /Remove MCP server "w"/,
    );
  });
});
