import { describe, it, expect, beforeEach, afterEach } from "vitest";
import React from "react";
import { render } from "ink-testing-library";
import { CatalogScreen } from "../../src/tui/screens/Catalog.js";
import { TemplatesScreen } from "../../src/tui/screens/Templates.js";
import { loadCatalog, loadTemplates, saveCatalog } from "../../src/core/store.js";
import { makeTmpPaths, type TmpContext } from "../helpers/tmp.js";
import { fixtureCatalog } from "../helpers/fixtures.js";

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const DOWN = "\u001B[B";

let ctx: TmpContext;
beforeEach(() => {
  ctx = makeTmpPaths();
  saveCatalog(ctx.paths, fixtureCatalog(ctx.paths));
});
afterEach(() => ctx.cleanup());

describe("CatalogScreen", () => {
  it("lists entries", async () => {
    const { lastFrame } = render(<CatalogScreen paths={ctx.paths} onExit={() => {}} />);
    await tick();
    const frame = lastFrame()!;
    expect(frame).toContain("alpha — package");
    expect(frame).toContain("wigolo — mcp");
    expect(frame).toContain("[ Search npm ]");
  });

  it("edits a description and persists it", async () => {
    const { stdin, lastFrame } = render(
      <CatalogScreen paths={ctx.paths} onExit={() => {}} />,
    );
    await tick();
    stdin.write("\r"); // open first entry (alpha)
    await tick();
    expect(lastFrame()).toContain("Edit name / description / categories");
    stdin.write("\r"); // choose edit
    await tick();
    stdin.write("\r"); // keep name
    await tick();
    // description field prefilled "alpha package" → clear it by typing new text after select-all?
    // TextField keeps initial; append text instead.
    stdin.write(" EDITED");
    await tick();
    stdin.write("\r"); // submit description
    await tick();
    stdin.write("\r"); // keep categories
    await tick();
    const catalog = loadCatalog(ctx.paths);
    expect(catalog.entries.find((e) => e.id === "alpha")?.description).toBe(
      "alpha package EDITED",
    );
  });

  it("toggles favourite", async () => {
    const { stdin } = render(<CatalogScreen paths={ctx.paths} onExit={() => {}} />);
    await tick();
    stdin.write("\r"); // open alpha
    await tick();
    stdin.write(DOWN); // move to favourite
    await tick();
    stdin.write("\r");
    await tick();
    expect(loadCatalog(ctx.paths).entries.find((e) => e.id === "alpha")?.favourite).toBe(true);
  });
});

describe("TemplatesScreen", () => {
  it("creates a template via new flow", async () => {
    const { stdin, lastFrame } = render(
      <TemplatesScreen paths={ctx.paths} projectDir={ctx.projectDir} onExit={() => {}} />,
    );
    await tick();
    expect(lastFrame()).toContain("[ New template ]");
    stdin.write("\r"); // [New template] is first when no templates exist
    await tick();
    stdin.write("work");
    await tick();
    stdin.write("\r"); // id
    await tick();
    stdin.write("Work setup");
    await tick();
    stdin.write("\r"); // name
    await tick();
    stdin.write("\r"); // description empty
    await tick();
    // picker: check first item, confirm
    stdin.write(" ");
    await tick();
    stdin.write("\r");
    await tick();
    // settings: provider, model, thinking — skip all
    stdin.write("\r");
    await tick();
    stdin.write("\r");
    await tick();
    stdin.write("\r");
    await tick();
    const templates = loadTemplates(ctx.paths).templates;
    expect(templates).toHaveLength(1);
    expect(templates[0].id).toBe("work");
    expect(templates[0].entries).toHaveLength(1);
  });
});
