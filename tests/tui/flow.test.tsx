import { describe, it, expect, beforeEach, afterEach } from "vitest";
import React from "react";
import fs from "node:fs";
import path from "node:path";
import { render } from "ink-testing-library";
import { Flow } from "../../src/tui/screens/Flow.js";
import { saveCatalog, loadCatalog, loadTemplates, saveTemplates } from "../../src/core/store.js";
import { makeTmpPaths, writeJson, readJson, type TmpContext } from "../helpers/tmp.js";
import { fixtureCatalog } from "../helpers/fixtures.js";
import { makeFakePi, type FakePi } from "../helpers/fake-pi.js";

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const DOWN = "\u001B[B";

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
  fake = makeFakePi(path.join(ctx.root, "bin"));
});
afterEach(() => ctx.cleanup());

function piInfo() {
  return { binPath: fake.binPath, version: "0.80.10" };
}

describe("Flow", () => {
  it("fresh dir with no catalog file offers import, then shows picker with global tags", async () => {
    writeJson(ctx.paths.globalSettingsFile, { packages: ["npm:alpha"] });
    let exitCode: number | null = null;
    const { lastFrame, stdin } = render(
      <Flow
        projectDir={ctx.projectDir}
        paths={ctx.paths}
        pi={piInfo()}
        env={fake.env}
        onExit={(c) => (exitCode = c)}
      />,
    );
    await tick();
    expect(lastFrame()).toContain("alpha");
    stdin.write("y");
    await tick();
    expect(lastFrame()).toContain("⊙global");
    expect(exitCode).toBeNull();
  });

  it("esc at the import step aborts without writing a catalog", async () => {
    writeJson(ctx.paths.globalSettingsFile, { packages: ["npm:alpha"] });
    let exitCode: number | null = null;
    const { lastFrame, stdin } = render(
      <Flow
        projectDir={ctx.projectDir}
        paths={ctx.paths}
        pi={piInfo()}
        env={fake.env}
        onExit={(c) => (exitCode = c)}
      />,
    );
    await tick();
    expect(fs.existsSync(ctx.paths.catalogFile)).toBe(false);
    stdin.write("\u001B"); // esc must abort, not decline-and-continue
    await waitFor(() => exitCode !== null);
    expect(lastFrame()).toContain("Cancelled — nothing changed.");
    expect(exitCode).toBe(0);
    expect(fs.existsSync(ctx.paths.catalogFile)).toBe(false);
  });

  it("keeps freshly-harvested ids checked when a preset is chosen at the preset step", async () => {
    saveCatalog(ctx.paths, fixtureCatalog(ctx.paths));
    saveTemplates(ctx.paths, {
      templates: [{ id: "work", name: "work", description: "", entries: ["alpha"] }],
    });
    const extDir = path.join(ctx.projectDir, ".pi", "extensions");
    fs.mkdirSync(extDir, { recursive: true });
    fs.writeFileSync(path.join(extDir, "coolthing.ts"), "export {}\n");

    const { lastFrame, stdin } = render(
      <Flow
        projectDir={ctx.projectDir}
        paths={ctx.paths}
        pi={piInfo()}
        env={fake.env}
        onExit={() => {}}
      />,
    );
    await tick();
    expect(lastFrame()).toContain("extensions/coolthing.ts");
    stdin.write("y"); // offer to save the harvested file
    await tick();
    stdin.write("\r"); // accept suggested name "coolthing"
    await tick();
    // harvest done -> preset step (templates exist, no existing project state checked)
    expect(lastFrame()).toContain("work");
    stdin.write(DOWN); // fresh pick -> work
    await tick();
    stdin.write("\r"); // select preset "work"
    await tick();
    // picker should show both the preset entry (alpha) and the freshly harvested id (coolthing) checked
    expect((lastFrame()!.match(/\[x\]/g) ?? []).length).toBe(2);
    expect(lastFrame()).toContain("alpha");
    expect(lastFrame()).toContain("coolthing");
  });

  it("walks the full happy path: pick a package + mcp, keep defaults, apply, exit 0", async () => {
    saveCatalog(ctx.paths, fixtureCatalog(ctx.paths));
    let exitCode: number | null = null;
    const { lastFrame, stdin } = render(
      <Flow
        projectDir={ctx.projectDir}
        paths={ctx.paths}
        pi={piInfo()}
        env={fake.env}
        onExit={(c) => (exitCode = c)}
      />,
    );
    await tick();
    // rows: my-ext, wigolo, alpha, beta, add-new
    stdin.write(DOWN); // -> wigolo
    await tick();
    stdin.write(" "); // check wigolo
    await tick();
    stdin.write(DOWN); // -> alpha
    await tick();
    stdin.write(" "); // check alpha
    await tick();
    stdin.write("\r"); // submit picker
    await tick();
    expect(lastFrame()).toContain("Model defaults");
    stdin.write("\r"); // keep defaults
    await tick();
    expect(lastFrame()).toContain("Install package npm:alpha");
    expect(lastFrame()).toContain("wigolo");
    stdin.write("y"); // apply
    await waitFor(() => exitCode !== null);
    expect(exitCode).toBe(0);
    const settings = readJson(path.join(ctx.projectDir, ".pi", "settings.json"));
    expect(settings.packages).toContain("npm:alpha");
    const mcp = readJson(path.join(ctx.projectDir, ".pi", "mcp.json"));
    expect(mcp.mcpServers.wigolo).toBeTruthy();
    const manifest = readJson(path.join(ctx.projectDir, ".pi", ".pipro.json"));
    expect(manifest.mcpKeys).toContain("wigolo");
  });

  it("prechecks existing project state, shows a remove line for an unchecked item, and leaves unmanaged packages alone", async () => {
    saveCatalog(ctx.paths, fixtureCatalog(ctx.paths));
    const piDir = path.join(ctx.projectDir, ".pi");
    writeJson(path.join(piDir, "settings.json"), { packages: ["npm:alpha", "npm:unknown-thing"] });
    writeJson(path.join(piDir, "mcp.json"), {
      mcpServers: { wigolo: { command: "npx", args: ["-y", "wigolo"] } },
    });
    writeJson(path.join(piDir, ".pipro.json"), { assets: {}, mcpKeys: ["wigolo"] });

    let exitCode: number | null = null;
    const { lastFrame, stdin } = render(
      <Flow
        projectDir={ctx.projectDir}
        paths={ctx.paths}
        pi={piInfo()}
        env={fake.env}
        onExit={(c) => (exitCode = c)}
      />,
    );
    await tick();
    expect((lastFrame()!.match(/\[x\]/g) ?? []).length).toBe(2); // alpha + wigolo prechecked
    stdin.write(DOWN); // my-ext -> wigolo
    await tick();
    stdin.write(DOWN); // wigolo -> alpha
    await tick();
    stdin.write(" "); // uncheck alpha
    await tick();
    stdin.write("\r"); // submit picker
    await tick();
    stdin.write("\r"); // keep defaults
    await tick();
    expect(lastFrame()).toContain("Remove package npm:alpha");
    expect(lastFrame()).toContain("never touched");
    stdin.write("y"); // apply
    await waitFor(() => exitCode !== null);
    expect(exitCode).toBe(0);
    const settings = readJson(path.join(piDir, "settings.json"));
    expect(settings.packages).not.toContain("npm:alpha");
    expect(settings.packages).toContain("npm:unknown-thing");
  });

  it("offers to harvest an unmanaged project file, saves it, and checks it in the picker with ★yours", async () => {
    saveCatalog(ctx.paths, fixtureCatalog(ctx.paths));
    const extDir = path.join(ctx.projectDir, ".pi", "extensions");
    fs.mkdirSync(extDir, { recursive: true });
    fs.writeFileSync(path.join(extDir, "coolthing.ts"), "export {}\n");

    const { lastFrame, stdin } = render(
      <Flow
        projectDir={ctx.projectDir}
        paths={ctx.paths}
        pi={piInfo()}
        env={fake.env}
        onExit={() => {}}
      />,
    );
    await tick();
    expect(lastFrame()).toContain("extensions/coolthing.ts");
    stdin.write("y"); // offer to save
    await tick();
    stdin.write("\r"); // accept suggested name "coolthing"
    await tick();
    const catalog = loadCatalog(ctx.paths);
    const entry = catalog.entries.find((e) => e.id === "coolthing");
    expect(entry?.type).toBe("asset");
    expect(
      fs.existsSync(path.join(ctx.paths.libraryDir, "coolthing", "extensions", "coolthing.ts")),
    ).toBe(true);
    expect(lastFrame()).toContain("★yours");
    expect(lastFrame()).toContain("[x]");
  });

  it("skips harvesting when the offer is declined", async () => {
    saveCatalog(ctx.paths, fixtureCatalog(ctx.paths));
    const extDir = path.join(ctx.projectDir, ".pi", "extensions");
    fs.mkdirSync(extDir, { recursive: true });
    fs.writeFileSync(path.join(extDir, "declineme.ts"), "export {}\n");

    const { stdin } = render(
      <Flow
        projectDir={ctx.projectDir}
        paths={ctx.paths}
        pi={piInfo()}
        env={fake.env}
        onExit={() => {}}
      />,
    );
    await tick();
    stdin.write("n");
    await tick();
    const catalog = loadCatalog(ctx.paths);
    expect(catalog.entries.find((e) => e.id === "declineme")).toBeUndefined();
  });

  it("saves a preset at review, offers it as a preset choice in a fresh dir, prechecks its entries, and deletes it", async () => {
    saveCatalog(ctx.paths, fixtureCatalog(ctx.paths));

    // --- run 1: pick alpha, save preset "work" at review ---
    const run1 = render(
      <Flow projectDir={ctx.projectDir} paths={ctx.paths} pi={piInfo()} env={fake.env} onExit={() => {}} />,
    );
    await tick();
    run1.stdin.write(DOWN); // my-ext -> wigolo
    await tick();
    run1.stdin.write(DOWN); // wigolo -> alpha
    await tick();
    run1.stdin.write(" "); // check alpha
    await tick();
    run1.stdin.write("\r"); // submit picker
    await tick();
    run1.stdin.write("\r"); // keep defaults
    await tick();
    run1.stdin.write("s"); // save preset
    await tick();
    run1.stdin.write("work");
    await tick();
    run1.stdin.write("\r");
    await tick();
    const templatesAfterSave = readJson(ctx.paths.templatesFile);
    expect(templatesAfterSave.templates.some((t: any) => t.id === "work" && t.entries.includes("alpha"))).toBe(
      true,
    );
    run1.unmount();

    // --- run 2: fresh second dir, preset choice appears and prechecks its entries ---
    const secondDir = path.join(ctx.root, "second");
    fs.mkdirSync(secondDir, { recursive: true });
    const run2 = render(
      <Flow projectDir={secondDir} paths={ctx.paths} pi={piInfo()} env={fake.env} onExit={() => {}} />,
    );
    await tick();
    expect(run2.lastFrame()).toContain("work");
    run2.stdin.write(DOWN); // fresh pick -> work
    await tick();
    run2.stdin.write("\r"); // select "work"
    await tick();
    expect(run2.lastFrame()).toContain("[x] alpha");
    run2.unmount();

    // --- run 3: fresh third dir, delete the preset ---
    const thirdDir = path.join(ctx.root, "third");
    fs.mkdirSync(thirdDir, { recursive: true });
    const run3 = render(
      <Flow projectDir={thirdDir} paths={ctx.paths} pi={piInfo()} env={fake.env} onExit={() => {}} />,
    );
    await tick();
    run3.stdin.write(DOWN); // fresh pick -> work
    await tick();
    run3.stdin.write("d");
    await tick();
    expect(run3.lastFrame()).toContain("work");
    run3.stdin.write("y"); // confirm delete
    await tick();
    const templatesAfterDelete = readJson(ctx.paths.templatesFile);
    expect(templatesAfterDelete.templates.some((t: any) => t.id === "work")).toBe(false);
    run3.unmount();
  });

  it("edits defaults via 'e' and lands the typed model in settings.json after apply", async () => {
    saveCatalog(ctx.paths, fixtureCatalog(ctx.paths));
    let exitCode: number | null = null;
    const { lastFrame, stdin } = render(
      <Flow
        projectDir={ctx.projectDir}
        paths={ctx.paths}
        pi={piInfo()}
        env={fake.env}
        onExit={(c) => (exitCode = c)}
      />,
    );
    await tick();
    stdin.write("\r"); // submit picker with nothing checked
    await tick();
    expect(lastFrame()).toContain("Model defaults");
    stdin.write("e"); // edit defaults
    await tick();
    stdin.write("\r"); // skip provider
    await tick();
    stdin.write("my-model");
    await tick();
    stdin.write("\r"); // submit model
    await tick();
    stdin.write("\r"); // skip thinking
    await tick();
    expect(lastFrame()).toContain("defaults");
    stdin.write("y"); // apply
    await waitFor(() => exitCode !== null);
    expect(exitCode).toBe(0);
    const settings = readJson(path.join(ctx.projectDir, ".pi", "settings.json"));
    expect(settings.defaultModel).toBe("my-model");
  });

  it("esc at the defaults step aborts with 'nothing changed' and writes nothing to the project dir", async () => {
    saveCatalog(ctx.paths, fixtureCatalog(ctx.paths));
    let exitCode: number | null = null;
    const { lastFrame, stdin } = render(
      <Flow
        projectDir={ctx.projectDir}
        paths={ctx.paths}
        pi={piInfo()}
        env={fake.env}
        onExit={(c) => (exitCode = c)}
      />,
    );
    await tick();
    stdin.write("\r"); // submit picker with nothing checked
    await tick();
    expect(lastFrame()).toContain("Model defaults");
    stdin.write("\u001B"); // esc at defaults must abort, not open edit
    await waitFor(() => exitCode !== null);
    expect(lastFrame()).toContain("Cancelled — nothing changed.");
    expect(exitCode).toBe(0);
    expect(fs.existsSync(path.join(ctx.projectDir, ".pi", "settings.json"))).toBe(false);
  });

  it("adds a manual MCP server via the picker's add-new row, checked, and lands in mcp.json after apply", async () => {
    saveCatalog(ctx.paths, fixtureCatalog(ctx.paths));
    let exitCode: number | null = null;
    const { lastFrame, stdin } = render(
      <Flow
        projectDir={ctx.projectDir}
        paths={ctx.paths}
        pi={piInfo()}
        env={fake.env}
        onExit={(c) => (exitCode = c)}
      />,
    );
    await tick();
    // rows: my-ext, wigolo, alpha, beta, add-new
    stdin.write(DOWN);
    await tick();
    stdin.write(DOWN);
    await tick();
    stdin.write(DOWN);
    await tick();
    stdin.write(DOWN); // -> add-new row
    await tick();
    stdin.write("\r"); // onAddNew
    await tick();
    expect(lastFrame()).toContain("manual MCP server");
    stdin.write(DOWN); // search npm -> manual MCP server
    await tick();
    stdin.write("\r");
    await tick();
    stdin.write('{"mcpServers":{"test-mcp":{"command":"npx"}}}');
    await tick();
    stdin.write("\r");
    await tick();
    expect(lastFrame()).toContain("test-mcp");
    expect(lastFrame()).toContain("[x]");
    stdin.write("\r"); // submit picker
    await tick();
    stdin.write("\r"); // keep defaults
    await tick();
    stdin.write("y"); // apply
    await waitFor(() => exitCode !== null);
    expect(exitCode).toBe(0);
    const mcp = readJson(path.join(ctx.projectDir, ".pi", "mcp.json"));
    expect(mcp.mcpServers["test-mcp"]).toBeTruthy();
  });

  it("reports nothing to change when the selection already matches project state", async () => {
    saveCatalog(ctx.paths, fixtureCatalog(ctx.paths));
    let exitCode: number | null = null;
    const { lastFrame, stdin } = render(
      <Flow
        projectDir={ctx.projectDir}
        paths={ctx.paths}
        pi={piInfo()}
        env={fake.env}
        onExit={(c) => (exitCode = c)}
      />,
    );
    await tick();
    stdin.write("\r"); // submit picker with nothing checked (matches fresh project state)
    await tick();
    stdin.write("\r"); // keep defaults
    await waitFor(() => exitCode !== null);
    expect(lastFrame()).toContain("Nothing to change.");
    expect(exitCode).toBe(0);
  });

  it("shows and dismisses the migrate tip, and suppresses it once dismissed or once a backup exists", async () => {
    saveCatalog(ctx.paths, fixtureCatalog(ctx.paths));
    writeJson(ctx.paths.globalSettingsFile, { packages: ["npm:legacy-thing"] });

    async function pickAlphaAndApply(projectDir: string) {
      fs.mkdirSync(projectDir, { recursive: true });
      const handle = render(
        <Flow projectDir={projectDir} paths={ctx.paths} pi={piInfo()} env={fake.env} onExit={() => {}} />,
      );
      await tick();
      handle.stdin.write(DOWN); // my-ext -> wigolo
      await tick();
      handle.stdin.write(DOWN); // wigolo -> alpha
      await tick();
      handle.stdin.write(" "); // check alpha
      await tick();
      handle.stdin.write("\r"); // submit picker
      await tick();
      handle.stdin.write("\r"); // keep defaults
      await tick();
      handle.stdin.write("y"); // apply
      await waitFor(() => (handle.lastFrame() ?? "").includes("ready") || (handle.lastFrame() ?? "").includes("Tip"));
      return handle;
    }

    // (a) success + global packages present + no backups -> tip shown; 'x' dismisses.
    const dirA = path.join(ctx.root, "a");
    const handleA = await pickAlphaAndApply(dirA);
    expect(handleA.lastFrame()).toContain("Tip");
    handleA.stdin.write("x");
    const prefs = readJson(path.join(ctx.paths.piproDir, "settings.json"));
    expect(prefs.migrateHintDismissed).toBe(true);
    handleA.unmount();

    // (b) re-run: dismissed -> no tip.
    const dirB = path.join(ctx.root, "b");
    const handleB = await pickAlphaAndApply(dirB);
    expect(handleB.lastFrame()).not.toContain("Tip");
    handleB.unmount();
  });

  it("suppresses the migrate tip when a backup directory already has content", async () => {
    const ctx2 = makeTmpPaths();
    const fake2 = makeFakePi(path.join(ctx2.root, "bin"));
    saveCatalog(ctx2.paths, fixtureCatalog(ctx2.paths));
    writeJson(ctx2.paths.globalSettingsFile, { packages: ["npm:legacy-thing"] });
    fs.writeFileSync(path.join(ctx2.paths.backupsDir, "old-backup.json"), "{}");

    const { lastFrame, stdin } = render(
      <Flow
        projectDir={ctx2.projectDir}
        paths={ctx2.paths}
        pi={{ binPath: fake2.binPath, version: "0.80.10" }}
        env={fake2.env}
        onExit={() => {}}
      />,
    );
    await tick();
    stdin.write(DOWN);
    await tick();
    stdin.write(DOWN);
    await tick();
    stdin.write(" ");
    await tick();
    stdin.write("\r");
    await tick();
    stdin.write("\r");
    await tick();
    stdin.write("y");
    await waitFor(() => (lastFrame() ?? "").includes("ready"));
    expect(lastFrame()).not.toContain("Tip");
    ctx2.cleanup();
  });

  it("shows a failure line and exits 1 when apply fails", async () => {
    saveCatalog(ctx.paths, fixtureCatalog(ctx.paths));
    let exitCode: number | null = null;
    const { lastFrame, stdin } = render(
      <Flow
        projectDir={ctx.projectDir}
        paths={ctx.paths}
        pi={piInfo()}
        env={{ ...fake.env, FAKE_PI_FAIL_ON: "npm:alpha" }}
        onExit={(c) => (exitCode = c)}
      />,
    );
    await tick();
    stdin.write(DOWN); // my-ext -> wigolo
    await tick();
    stdin.write(DOWN); // wigolo -> alpha
    await tick();
    stdin.write(" "); // check alpha
    await tick();
    stdin.write("\r"); // submit picker
    await tick();
    stdin.write("\r"); // keep defaults
    await tick();
    stdin.write("y"); // apply
    await waitFor(() => exitCode !== null);
    expect(lastFrame()).toContain("✗");
    expect(exitCode).toBe(1);
  });
});
