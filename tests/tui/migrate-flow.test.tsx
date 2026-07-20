import { describe, it, expect, beforeEach, afterEach } from "vitest";
import React from "react";
import fs from "node:fs";
import path from "node:path";
import { render } from "ink-testing-library";
import { MigrateFlow } from "../../src/tui/screens/MigrateFlow.js";
import { makeTmpPaths, writeJson, readJson, type TmpContext } from "../helpers/tmp.js";
import { makeFakePi, type FakePi } from "../helpers/fake-pi.js";

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const ESC = "\u001B";

async function waitFor(predicate: () => boolean, timeoutMs = 15000) {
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
  fake = makeFakePi(path.join(ctx.root, "bin"), ctx.paths.globalSettingsFile);
});
afterEach(() => ctx.cleanup());

function piInfo() {
  return { binPath: fake.binPath, version: "0.80.10" };
}

describe("MigrateFlow", () => {
  it("defaults every item to [local] and cycles the choice with space", async () => {
    writeJson(ctx.paths.globalSettingsFile, { packages: ["npm:pi-subagents"] });
    const { lastFrame, stdin } = render(
      <MigrateFlow paths={ctx.paths} pi={piInfo()} env={fake.env} onExit={() => {}} />,
    );
    await tick();
    expect(lastFrame()).toContain("npm:pi-subagents");
    expect(lastFrame()).toContain("[local]");
    stdin.write(" ");
    await tick();
    expect(lastFrame()).toContain("[drop]");
    stdin.write(" ");
    await tick();
    expect(lastFrame()).toContain("[keep]");
  });

  it("walks choose -> review -> apply with no preset question: pi remove under -, entry into collection, backup written, no preset created, exit 0", async () => {
    writeJson(ctx.paths.globalSettingsFile, { packages: ["npm:pi-subagents"] });
    let exitCode: number | null = null;
    const { lastFrame, stdin } = render(
      <MigrateFlow
        paths={ctx.paths}
        pi={piInfo()}
        env={fake.env}
        onExit={(c) => (exitCode = c)}
      />,
    );
    await tick();
    expect(lastFrame()).toContain("[local]"); // default
    stdin.write("\r"); // enter -> straight to review
    await tick();
    expect(lastFrame()).not.toContain("Preset name");
    expect(lastFrame()).toContain("− pi remove npm:pi-subagents");
    expect(lastFrame()).toContain("pi-subagents → your collection");
    expect(lastFrame()).not.toContain('preset "');
    stdin.write("y"); // apply
    await waitFor(() => exitCode !== null);
    expect(exitCode).toBe(0);

    const invocations = fake.invocations();
    expect(
      invocations.some((argv) => argv[0] === "remove" && argv.includes("npm:pi-subagents")),
    ).toBe(true);

    expect(fs.existsSync(ctx.paths.backupsDir)).toBe(true);
    expect(fs.readdirSync(ctx.paths.backupsDir).length).toBeGreaterThan(0);

    // migrate never creates presets — those are made from the project flow
    expect(fs.existsSync(ctx.paths.templatesFile)).toBe(false);
    const catalog = readJson(ctx.paths.catalogFile);
    expect(catalog.entries.some((e: any) => e.id === "pi-subagents")).toBe(true);
  });

  it("an mcp item defaulting to [local] shows '(moves into your collection)' and apply moves it out of global mcp.json into the collection", async () => {
    writeJson(ctx.paths.globalMcpFile, {
      mcpServers: { wigolo: { command: "npx", args: ["-y", "wigolo"] } },
    });
    let exitCode: number | null = null;
    const { lastFrame, stdin } = render(
      <MigrateFlow
        paths={ctx.paths}
        pi={piInfo()}
        env={fake.env}
        onExit={(c) => (exitCode = c)}
      />,
    );
    await tick();
    expect(lastFrame()).toContain("mcp:wigolo");
    expect(lastFrame()).toContain("[local]");
    stdin.write("\r"); // enter -> review
    await tick();
    expect(lastFrame()).toContain("mcp:wigolo (moves into your collection)");
    stdin.write("y"); // apply
    await waitFor(() => exitCode !== null);
    expect(exitCode).toBe(0);

    const mcp = readJson(ctx.paths.globalMcpFile);
    expect(mcp.mcpServers.wigolo).toBeUndefined();

    const catalog = readJson(ctx.paths.catalogFile);
    expect(catalog.entries.some((e: any) => e.id === "wigolo" && e.type === "mcp")).toBe(true);
  });

  it("says nothing to migrate when global pi config has no packages or MCP servers", async () => {
    let exitCode: number | null = null;
    const { lastFrame } = render(
      <MigrateFlow
        paths={ctx.paths}
        pi={piInfo()}
        env={fake.env}
        onExit={(c) => (exitCode = c)}
      />,
    );
    await waitFor(() => exitCode !== null);
    expect(lastFrame()).toContain("Nothing to migrate");
    expect(exitCode).toBe(0);
  });

  it("esc during choose cancels without touching global files", async () => {
    writeJson(ctx.paths.globalSettingsFile, { packages: ["npm:pi-subagents"] });
    const before = fs.readFileSync(ctx.paths.globalSettingsFile, "utf8");
    let exitCode: number | null = null;
    const { lastFrame, stdin } = render(
      <MigrateFlow
        paths={ctx.paths}
        pi={piInfo()}
        env={fake.env}
        onExit={(c) => (exitCode = c)}
      />,
    );
    await tick();
    stdin.write(ESC);
    await waitFor(() => exitCode !== null);
    expect(lastFrame()).toContain("Cancelled — nothing changed.");
    expect(exitCode).toBe(0);
    expect(fs.readFileSync(ctx.paths.globalSettingsFile, "utf8")).toBe(before);
    expect(fs.existsSync(ctx.paths.backupsDir) && fs.readdirSync(ctx.paths.backupsDir).length).toBeFalsy();
  });
});

describe("no-local shortcut", () => {
  it("skips the preset-name question when nothing is marked local", async () => {
    writeJson(ctx.paths.globalSettingsFile, { packages: ["npm:pi-subagents"] });
    writeJson(ctx.paths.globalMcpFile, { mcpServers: {} });
    const fake2 = makeFakePi(path.join(ctx.root, "bin2"), ctx.paths.globalSettingsFile);
    const { stdin, lastFrame } = render(
      <MigrateFlow
        paths={ctx.paths}
        pi={{ binPath: fake2.binPath, version: "0.80.10" }}
        env={fake2.env}
        onExit={() => {}}
      />,
    );
    await tick();
    stdin.write(" "); // keep -> local
    await tick();
    stdin.write(" "); // local -> drop
    await tick();
    stdin.write("\r");
    await tick();
    const frame = lastFrame()!;
    expect(frame).not.toContain("Preset name");
    expect(frame).toContain("Apply this migration?");
    expect(frame).not.toContain("preset \"");
  });
});
