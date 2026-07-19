import { describe, it, expect, beforeEach, afterEach } from "vitest";
import React from "react";
import fs from "node:fs";
import path from "node:path";
import { render } from "ink-testing-library";
import { HarvestScreen } from "../../src/tui/screens/Harvest.js";
import { MigrateScreen } from "../../src/tui/screens/Migrate.js";
import { loadCatalog } from "../../src/core/store.js";
import { makeTmpPaths, writeJson, type TmpContext } from "../helpers/tmp.js";
import { makeFakePi } from "../helpers/fake-pi.js";

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

let ctx: TmpContext;
beforeEach(() => (ctx = makeTmpPaths()));
afterEach(() => ctx.cleanup());

describe("HarvestScreen", () => {
  it("harvests a project extension into catalog + library", async () => {
    const piDir = path.join(ctx.projectDir, ".pi", "extensions");
    fs.mkdirSync(piDir, { recursive: true });
    fs.writeFileSync(path.join(piDir, "cool-ext.ts"), "export {}\n");
    let exited = false;
    const { stdin, lastFrame } = render(
      <HarvestScreen paths={ctx.paths} projectDir={ctx.projectDir} onExit={() => (exited = true)} />,
    );
    await tick();
    expect(lastFrame()).toContain("extensions/cool-ext.ts");
    stdin.write(" "); // check candidate
    await tick();
    stdin.write("\r"); // confirm picker
    await tick();
    stdin.write("\r"); // accept suggested id (cool-ext)
    await tick();
    stdin.write("\r"); // accept name
    await tick();
    stdin.write("my cool extension");
    await tick();
    stdin.write("\r"); // description
    await tick();
    stdin.write("\r"); // categories default "extensions"
    await tick(100);
    expect(exited).toBe(true);
    const catalog = loadCatalog(ctx.paths);
    const entry = catalog.entries.find((e) => e.id === "cool-ext");
    expect(entry?.type).toBe("asset");
    expect(entry?.description).toBe("my cool extension");
    expect(
      fs.existsSync(path.join(ctx.paths.libraryDir, "cool-ext", "extensions", "cool-ext.ts")),
    ).toBe(true);
  });

  it("says when there is nothing to harvest", async () => {
    const { lastFrame } = render(
      <HarvestScreen paths={ctx.paths} projectDir={ctx.projectDir} onExit={() => {}} />,
    );
    expect(lastFrame()).toContain("Nothing to harvest");
  });
});

describe("MigrateScreen", () => {
  it("renders global items and cycles a choice with space", async () => {
    writeJson(ctx.paths.globalSettingsFile, { packages: ["npm:pi-subagents"] });
    writeJson(ctx.paths.globalMcpFile, { mcpServers: {} });
    const fake = makeFakePi(path.join(ctx.root, "bin"), ctx.paths.globalSettingsFile);
    const { stdin, lastFrame } = render(
      <MigrateScreen
        paths={ctx.paths}
        pi={{ binPath: fake.binPath, version: "0.80.10" }}
        env={fake.env}
        onExit={() => {}}
      />,
    );
    await tick();
    expect(lastFrame()).toContain("npm:pi-subagents");
    expect(lastFrame()).toContain("[keep]");
    stdin.write(" ");
    await tick();
    expect(lastFrame()).toContain("[local]");
    stdin.write(" ");
    await tick();
    expect(lastFrame()).toContain("[drop]");
  });
});
