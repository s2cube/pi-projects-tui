import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import {
  loadCatalog,
  saveCatalog,
  loadTemplates,
  saveTemplates,
  upsertEntry,
  removeEntry,
  upsertTemplate,
  removeTemplate,
  templateWarnings,
  ConfigError,
} from "../../src/core/store.js";
import { makeTmpPaths, type TmpContext } from "../helpers/tmp.js";
import type { CatalogEntry, Template } from "../../src/core/schemas.js";

const entry = (id: string, extra: Partial<CatalogEntry> = {}): CatalogEntry => ({
  id,
  type: "package",
  name: id,
  description: "",
  categories: [],
  favourite: false,
  source: `npm:${id}`,
  ...extra,
});

let ctx: TmpContext;
beforeEach(() => (ctx = makeTmpPaths()));
afterEach(() => ctx.cleanup());

describe("store", () => {
  it("loads empty defaults when files are missing", () => {
    expect(loadCatalog(ctx.paths)).toEqual({ entries: [] });
    expect(loadTemplates(ctx.paths)).toEqual({ templates: [] });
  });

  it("roundtrips catalog and templates", () => {
    saveCatalog(ctx.paths, { entries: [entry("a")] });
    expect(loadCatalog(ctx.paths).entries[0].id).toBe("a");
    const t: Template = { id: "t", name: "T", description: "", entries: ["a"] };
    saveTemplates(ctx.paths, { templates: [t] });
    expect(loadTemplates(ctx.paths).templates[0].id).toBe("t");
  });

  it("leaves no temp files behind after save", () => {
    saveCatalog(ctx.paths, { entries: [entry("a")] });
    const files = fs.readdirSync(ctx.paths.piproDir);
    expect(files.filter((f) => f.includes("tmp"))).toEqual([]);
  });

  it("throws ConfigError naming the file on invalid JSON", () => {
    fs.writeFileSync(ctx.paths.catalogFile, "{nope");
    try {
      loadCatalog(ctx.paths);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ConfigError);
      expect((err as ConfigError).file).toBe(ctx.paths.catalogFile);
    }
  });

  it("throws ConfigError listing field path on schema violation", () => {
    fs.writeFileSync(
      ctx.paths.catalogFile,
      JSON.stringify({ entries: [{ id: "x", type: "package", name: "X" }] }),
    );
    try {
      loadCatalog(ctx.paths);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ConfigError);
      expect((err as ConfigError).issues.join("\n")).toMatch(/entries\.0/);
    }
  });

  it("upsertEntry replaces by id, removeEntry drops", () => {
    let c = { entries: [entry("a", { name: "old" })] };
    c = upsertEntry(c, entry("a", { name: "new" }));
    c = upsertEntry(c, entry("b"));
    expect(c.entries.map((e) => e.name)).toEqual(["new", "b"]);
    c = removeEntry(c, "a");
    expect(c.entries.map((e) => e.id)).toEqual(["b"]);
  });

  it("upsertTemplate / removeTemplate", () => {
    let t = { templates: [] as Template[] };
    t = upsertTemplate(t, { id: "x", name: "X", description: "", entries: [] });
    t = upsertTemplate(t, { id: "x", name: "X2", description: "", entries: [] });
    expect(t.templates).toHaveLength(1);
    expect(t.templates[0].name).toBe("X2");
    t = removeTemplate(t, "x");
    expect(t.templates).toHaveLength(0);
  });

  it("templateWarnings flags missing entries", () => {
    const c = { entries: [entry("a")] };
    const t: Template = { id: "t", name: "T", description: "", entries: ["a", "ghost"] };
    const warnings = templateWarnings(t, c);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/ghost/);
  });
});
