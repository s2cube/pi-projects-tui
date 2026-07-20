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

async function waitFor(predicate: () => boolean, timeoutMs = 15000) {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error("waitFor timed out");
    await tick(25);
  }
}

async function skipSaveOffer(
  lastFrame: () => string | undefined,
  stdin: { write: (s: string) => void },
) {
  await waitFor(() => (lastFrame() ?? "").includes("Save this selection"));
  await tick(); // settle: let Ink attach the ConfirmLine's input handler
  stdin.write("n");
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
    // the picker step has collapsed to a ◇ history line, still visible at review
    expect(lastFrame()).toContain("◇");
    expect(lastFrame()).toContain("picks");
    expect(lastFrame()).toContain("2 selected");
    expect(lastFrame()).toContain("y apply · s save as preset · n cancel");
    stdin.write("y"); // apply
    await skipSaveOffer(lastFrame, stdin);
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
    await skipSaveOffer(lastFrame, stdin);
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
    // the defaults step has collapsed to a ◇ history line, visible at review
    expect(lastFrame()).toContain("◇");
    expect(lastFrame()).toContain("- / my-model / -");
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
    await skipSaveOffer(lastFrame, stdin);
    await waitFor(() => exitCode !== null);
    expect(exitCode).toBe(0);
    const mcp = readJson(path.join(ctx.projectDir, ".pi", "mcp.json"));
    expect(mcp.mcpServers["test-mcp"]).toBeTruthy();
  });

  it("shows a parse error for invalid manual-MCP input and stays on the field", async () => {
    saveCatalog(ctx.paths, fixtureCatalog(ctx.paths));
    const { lastFrame, stdin } = render(
      <Flow projectDir={ctx.projectDir} paths={ctx.paths} pi={piInfo()} env={fake.env} onExit={() => {}} />,
    );
    await tick();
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
    stdin.write(DOWN); // search npm -> manual MCP server
    await tick();
    stdin.write("\r");
    await tick();
    stdin.write("not-json-and-only-one-word"); // neither '{' JSON nor 'key command'
    await tick();
    stdin.write("\r");
    await tick();
    expect(lastFrame()).toContain(
      "Couldn't parse that — paste an mcpServers JSON object or `key command args`.",
    );
    // stays on the field: the typed (invalid) text is still there, not bounced
    // back to the picker or the addnew menu.
    expect(lastFrame()).toContain("not-json-and-only-one-word");
    expect(lastFrame()).toContain("mcpServers JSON");
  });

  it("npm search with results: selecting one checks it and lands it in the catalog", async () => {
    saveCatalog(ctx.paths, fixtureCatalog(ctx.paths));
    const fetchFn = (async () =>
      ({
        ok: true,
        json: async () => ({
          objects: [
            { package: { name: "cool-pkg", description: "A cool package", version: "1.0.0", date: "" } },
          ],
        }),
      }) as unknown as Response) as unknown as typeof fetch;
    const { lastFrame, stdin } = render(
      <Flow
        projectDir={ctx.projectDir}
        paths={ctx.paths}
        pi={piInfo()}
        env={fake.env}
        fetchFn={fetchFn}
        onExit={() => {}}
      />,
    );
    await tick();
    stdin.write(DOWN);
    await tick();
    stdin.write(DOWN);
    await tick();
    stdin.write(DOWN);
    await tick();
    stdin.write(DOWN); // -> add-new row
    await tick();
    stdin.write("\r"); // onAddNew, "search npm" is the first item
    await tick();
    stdin.write("\r"); // select "search npm"
    await tick();
    stdin.write("cool");
    await tick();
    stdin.write("\r"); // submit query
    await tick();
    expect(lastFrame()).toContain("cool-pkg");
    stdin.write("\r"); // select the first (only) result
    await tick();
    expect(lastFrame()).toContain("[x]");
    const catalog = loadCatalog(ctx.paths);
    const entry = catalog.entries.find((e) => e.source === "npm:cool-pkg");
    expect(entry).toBeTruthy();
    expect(entry?.name).toBe("cool-pkg");
  });

  it("npm search with zero results shows a message and returns to the addnew menu without crashing", async () => {
    saveCatalog(ctx.paths, fixtureCatalog(ctx.paths));
    const fetchFn = (async () =>
      ({ ok: true, json: async () => ({ objects: [] }) }) as unknown as Response) as unknown as typeof fetch;
    const { lastFrame, stdin } = render(
      <Flow
        projectDir={ctx.projectDir}
        paths={ctx.paths}
        pi={piInfo()}
        env={fake.env}
        fetchFn={fetchFn}
        onExit={() => {}}
      />,
    );
    await tick();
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
    stdin.write("\r"); // select "search npm"
    await tick();
    stdin.write("nonexistent-thing");
    await tick();
    stdin.write("\r"); // submit query — no crash on empty results
    await tick();
    expect(lastFrame()).toContain("No packages found for 'nonexistent-thing'.");
    stdin.write("q"); // any key returns to the addnew menu
    await tick();
    expect(lastFrame()).toContain("Add something new");
  });

  it("npm search failure shows the error message (not a crash) and returns to the addnew menu", async () => {
    saveCatalog(ctx.paths, fixtureCatalog(ctx.paths));
    const fetchFn = (async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;
    const { lastFrame, stdin } = render(
      <Flow
        projectDir={ctx.projectDir}
        paths={ctx.paths}
        pi={piInfo()}
        env={fake.env}
        fetchFn={fetchFn}
        onExit={() => {}}
      />,
    );
    await tick();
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
    stdin.write("\r"); // select "search npm"
    await tick();
    stdin.write("anything");
    await tick();
    stdin.write("\r"); // submit query — registry fetch throws
    await tick();
    expect(lastFrame()).toContain("Could not reach the npm registry");
    stdin.write("q"); // any key returns to the addnew menu
    await tick();
    expect(lastFrame()).toContain("Add something new");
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

    async function pickAlphaAndApply(projectDir: string, onExit: (c: number) => void) {
      fs.mkdirSync(projectDir, { recursive: true });
      const handle = render(
        <Flow projectDir={projectDir} paths={ctx.paths} pi={piInfo()} env={fake.env} onExit={onExit} />,
      );
      // Frame-driven (not blind ticks): cold CI runners can take longer than a
      // fixed tick to mount each step, which silently drops keystrokes.
      await waitFor(() => (handle.lastFrame() ?? "").includes("space toggle"));
      await tick(); // settle: let Ink attach the new step's input handler
      handle.stdin.write(DOWN); // my-ext -> wigolo
      await tick();
      handle.stdin.write(DOWN); // wigolo -> alpha
      await tick();
      handle.stdin.write(" "); // check alpha
      await waitFor(() => (handle.lastFrame() ?? "").includes("[x]"));
      await tick(); // settle: let Ink attach the new step's input handler
      handle.stdin.write("\r"); // submit picker
      await waitFor(() => (handle.lastFrame() ?? "").includes("Model defaults"));
      await tick(); // settle: let Ink attach the new step's input handler
      handle.stdin.write("\r"); // keep defaults
      await waitFor(() => (handle.lastFrame() ?? "").includes("Apply these changes?"));
      await tick(); // settle: let Ink attach the new step's input handler
      handle.stdin.write("y"); // apply
      await skipSaveOffer(() => handle.lastFrame(), handle.stdin);
      await waitFor(() => (handle.lastFrame() ?? "").includes("ready") || (handle.lastFrame() ?? "").includes("Tip"));
      return handle;
    }

    // (a) success + global packages present + no backups -> tip shown; onExit
    // does NOT fire on its own (real unmount semantics: exit is the caller's
    // job, driven only by a keypress while the tip is up) — no reliance on
    // stdin writes racing a timer that already fired.
    const dirA = path.join(ctx.root, "a");
    let exitCodeA: number | null = null;
    const handleA = await pickAlphaAndApply(dirA, (c) => (exitCodeA = c));
    expect(handleA.lastFrame()).toContain("Tip");
    await tick(200);
    expect(exitCodeA).toBeNull(); // tip showing -> no auto-exit
    handleA.stdin.write("x"); // dismiss: persists the pref, then exits
    await waitFor(() => exitCodeA !== null);
    const prefs = readJson(path.join(ctx.paths.piproDir, "settings.json"));
    expect(prefs.migrateHintDismissed).toBe(true);
    expect(exitCodeA).toBe(0);
    handleA.unmount();

    // (b) re-run: dismissed -> no tip, and the short auto-exit timer applies again.
    const dirB = path.join(ctx.root, "b");
    let exitCodeB: number | null = null;
    const handleB = await pickAlphaAndApply(dirB, (c) => (exitCodeB = c));
    expect(handleB.lastFrame()).not.toContain("Tip");
    await waitFor(() => exitCodeB !== null);
    expect(exitCodeB).toBe(0);
    handleB.unmount();
  });

  it("keeps the migrate tip visible without auto-exiting; any key exits exactly once", async () => {
    saveCatalog(ctx.paths, fixtureCatalog(ctx.paths));
    writeJson(ctx.paths.globalSettingsFile, { packages: ["npm:legacy-thing"] });
    const dir = path.join(ctx.root, "tip-timing");
    fs.mkdirSync(dir, { recursive: true });
    let exitCode: number | null = null;
    let exitCalls = 0;
    const handle = render(
      <Flow
        projectDir={dir}
        paths={ctx.paths}
        pi={piInfo()}
        env={fake.env}
        onExit={(c) => {
          exitCalls += 1;
          exitCode = c;
        }}
      />,
    );
    await waitFor(() => (handle.lastFrame() ?? "").includes("space toggle"));
    await tick(); // settle: let Ink attach the new step's input handler
    handle.stdin.write(DOWN); // my-ext -> wigolo
    await tick();
    handle.stdin.write(DOWN); // wigolo -> alpha
    await tick();
    handle.stdin.write(" "); // check alpha
    await waitFor(() => (handle.lastFrame() ?? "").includes("[x]"));
    await tick(); // settle: let Ink attach the new step's input handler
    handle.stdin.write("\r"); // submit picker
    await waitFor(() => (handle.lastFrame() ?? "").includes("Model defaults"));
    await tick(); // settle: let Ink attach the new step's input handler
    handle.stdin.write("\r"); // keep defaults
    await waitFor(() => (handle.lastFrame() ?? "").includes("Apply these changes?"));
    await tick(); // settle: let Ink attach the new step's input handler
    handle.stdin.write("y"); // apply
    await skipSaveOffer(() => handle.lastFrame(), handle.stdin);
    await waitFor(() => (handle.lastFrame() ?? "").includes("Tip"));
    expect(exitCode).toBeNull();
    await tick(200); // no auto-exit while the tip is showing
    expect(exitCode).toBeNull();
    handle.stdin.write("q"); // any key (not 'x') exits without touching prefs
    await waitFor(() => exitCode !== null);
    expect(exitCode).toBe(0);
    expect(exitCalls).toBe(1); // exitedRef guard: no double-fire
    expect(fs.existsSync(path.join(ctx.paths.piproDir, "settings.json"))).toBe(false);
    handle.unmount();
  });

  it("suppresses the migrate tip when a backup directory already has content", async () => {
    const ctx2 = makeTmpPaths();
    const fake2 = makeFakePi(path.join(ctx2.root, "bin"));
    saveCatalog(ctx2.paths, fixtureCatalog(ctx2.paths));
    writeJson(ctx2.paths.globalSettingsFile, { packages: ["npm:legacy-thing"] });
    // A realistic backup: applyMigration creates a timestamped *directory*
    // under backups/ — backupsEmpty() only counts directories (matching
    // core/migrate.ts's undoMigration), so the fixture must be a directory too.
    fs.mkdirSync(path.join(ctx2.paths.backupsDir, "old-backup"), { recursive: true });
    fs.writeFileSync(path.join(ctx2.paths.backupsDir, "old-backup", "settings.json"), "{}");

    const { lastFrame, stdin } = render(
      <Flow
        projectDir={ctx2.projectDir}
        paths={ctx2.paths}
        pi={{ binPath: fake2.binPath, version: "0.80.10" }}
        env={fake2.env}
        onExit={() => {}}
      />,
    );
    await waitFor(() => (lastFrame() ?? "").includes("space toggle"));
    await tick(); // settle: let Ink attach the new step's input handler
    stdin.write(DOWN);
    await tick();
    stdin.write(DOWN);
    await tick();
    stdin.write(" ");
    await waitFor(() => (lastFrame() ?? "").includes("[x]"));
    await tick(); // settle: let Ink attach the new step's input handler
    stdin.write("\r");
    await waitFor(() => (lastFrame() ?? "").includes("Model defaults"));
    await tick(); // settle: let Ink attach the new step's input handler
    stdin.write("\r");
    await waitFor(() => (lastFrame() ?? "").includes("Apply these changes?"));
    await tick(); // settle: let Ink attach the new step's input handler
    stdin.write("y");
    await skipSaveOffer(lastFrame, stdin);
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

describe("save-offer after apply", () => {
  it("asks to save the selection, and 'y' + name creates the preset", async () => {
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
    stdin.write(" "); // check first item (my-ext)
    await tick();
    stdin.write("\r"); // submit picker
    await tick();
    stdin.write("\r"); // keep defaults
    await tick();
    stdin.write("y"); // apply
    await waitFor(() => (lastFrame() ?? "").includes("Save this selection"));
    stdin.write("y");
    await tick();
    stdin.write("coding");
    await tick();
    stdin.write("\r");
    await waitFor(() => exitCode !== null);
    expect(exitCode).toBe(0);
    const templates = loadTemplates(ctx.paths).templates;
    expect(templates.find((t) => t.id === "coding")?.entries).toEqual(["my-ext"]);
  });

  it("does not ask when the selection matches an existing preset", async () => {
    saveCatalog(ctx.paths, fixtureCatalog(ctx.paths));
    saveTemplates(ctx.paths, {
      templates: [{ id: "coding", name: "coding", description: "", entries: ["my-ext"] }],
    });
    let exitCode: number | null = null;
    const { lastFrame, stdin } = render(
      <Flow
        projectDir={path.join(ctx.root, "fresh2")}
        paths={ctx.paths}
        pi={piInfo()}
        env={fake.env}
        onExit={(c) => (exitCode = c)}
      />,
    );
    await tick();
    stdin.write("\r"); // preset step: fresh pick is first — select preset instead
    await tick();
    // fresh pick selected -> picker with nothing checked; check my-ext to match preset
    stdin.write(" ");
    await tick();
    stdin.write("\r");
    await tick();
    stdin.write("\r"); // keep defaults
    await tick();
    stdin.write("y"); // apply
    await waitFor(() => exitCode !== null);
    expect(lastFrame()).not.toContain("Save this selection");
    expect(exitCode).toBe(0);
  });
});
