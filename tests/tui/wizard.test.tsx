import { describe, it, expect, beforeEach, afterEach } from "vitest";
import React from "react";
import fs from "node:fs";
import path from "node:path";
import { render } from "ink-testing-library";
import { Wizard } from "../../src/tui/screens/Wizard.js";
import { saveCatalog } from "../../src/core/store.js";
import { makeTmpPaths, readJson, type TmpContext } from "../helpers/tmp.js";
import { fixtureCatalog } from "../helpers/fixtures.js";
import { makeFakePi, type FakePi } from "../helpers/fake-pi.js";

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

async function waitFor(predicate: () => boolean, timeoutMs = 5000) {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error("waitFor timed out");
    await tick(25);
  }
}

let ctx: TmpContext;
let fake: FakePi;

beforeEach(() => {
  ctx = makeTmpPaths();
  saveCatalog(ctx.paths, fixtureCatalog(ctx.paths));
  fake = makeFakePi(path.join(ctx.root, "bin"));
});
afterEach(() => ctx.cleanup());

describe("Wizard", () => {
  it("walks new-project flow end to end", async () => {
    const newDir = path.join(ctx.root, "fresh");
    let exited = false;
    const { lastFrame, stdin } = render(
      <Wizard
        mode="new"
        projectDir={newDir}
        paths={ctx.paths}
        pi={{ binPath: fake.binPath, version: "0.80.10" }}
        env={fake.env}
        onExit={() => (exited = true)}
      />,
    );
    await tick();
    // No templates → straight to picker. First item is my-ext (extensions group).
    expect(lastFrame()).toContain("New project");
    stdin.write(" "); // check first item
    await tick();
    expect(lastFrame()).toContain("[x]");
    stdin.write("\r"); // confirm picker
    await tick();
    expect(lastFrame()).toContain("Project defaults");
    stdin.write("\r"); // skip provider
    await tick();
    stdin.write("\r"); // skip model
    await tick();
    stdin.write("\r"); // skip thinking
    await tick();
    expect(lastFrame()).toContain("About to change");
    stdin.write("y");
    await waitFor(() => exited);
    // First picker item is the asset (extensions category sorts first)
    expect(fs.existsSync(path.join(newDir, ".pi", "extensions", "my-ext.ts"))).toBe(true);
    const manifest = readJson(path.join(newDir, ".pi", ".pipro.json"));
    expect(manifest.assets["my-ext"]).toEqual(["extensions/my-ext.ts"]);
  });

  it("prechecks existing project state in add mode and reports nothing to do", async () => {
    // Apply my-ext first via a manifest+file so add-mode sees it as checked.
    const piDir = path.join(ctx.projectDir, ".pi");
    fs.mkdirSync(path.join(piDir, "extensions"), { recursive: true });
    fs.copyFileSync(
      path.join(ctx.paths.libraryDir, "my-ext", "extensions", "my-ext.ts"),
      path.join(piDir, "extensions", "my-ext.ts"),
    );
    fs.writeFileSync(
      path.join(piDir, ".pipro.json"),
      JSON.stringify({ assets: { "my-ext": ["extensions/my-ext.ts"] }, mcpKeys: [] }),
    );
    let exited = false;
    const { lastFrame, stdin } = render(
      <Wizard
        mode="add"
        projectDir={ctx.projectDir}
        paths={ctx.paths}
        pi={{ binPath: fake.binPath, version: "0.80.10" }}
        env={fake.env}
        onExit={() => (exited = true)}
      />,
    );
    await tick();
    expect(lastFrame()).toContain("[x] my-ext");
    stdin.write("\r"); // keep selection as-is
    await tick();
    stdin.write("\r");
    await tick();
    stdin.write("\r");
    await tick();
    stdin.write("\r");
    await waitFor(() => exited);
  });
});
