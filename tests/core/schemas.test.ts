import { describe, it, expect } from "vitest";
import {
  EntrySchema,
  CatalogSchema,
  TemplateSchema,
  ManifestSchema,
  PiSettingsSchema,
  McpFileSchema,
} from "../../src/core/schemas.js";

describe("EntrySchema", () => {
  it("parses a package entry and applies defaults", () => {
    const e = EntrySchema.parse({
      id: "pi-subagents",
      type: "package",
      name: "Pi Subagents",
      source: "npm:pi-subagents",
    });
    expect(e.description).toBe("");
    expect(e.categories).toEqual([]);
    expect(e.favourite).toBe(false);
  });

  it("rejects a package entry without source", () => {
    expect(() =>
      EntrySchema.parse({ id: "x", type: "package", name: "X" }),
    ).toThrow(/source/);
  });

  it("rejects an mcp entry without mcp payload", () => {
    expect(() => EntrySchema.parse({ id: "x", type: "mcp", name: "X" })).toThrow(/mcp/);
  });

  it("rejects an asset entry without assetDir", () => {
    expect(() => EntrySchema.parse({ id: "x", type: "asset", name: "X" })).toThrow(
      /assetDir/,
    );
  });

  it("rejects bad ids", () => {
    expect(() =>
      EntrySchema.parse({ id: "Bad Id!", type: "package", name: "X", source: "npm:x" }),
    ).toThrow();
  });

  it("accepts an mcp entry with extra keys in server config", () => {
    const e = EntrySchema.parse({
      id: "wigolo",
      type: "mcp",
      name: "Wigolo",
      mcp: { command: "npx", args: ["-y", "wigolo"], directTools: true, custom: 1 },
    });
    expect((e.mcp as any).custom).toBe(1);
  });
});

describe("catalog/template/manifest schemas", () => {
  it("CatalogSchema defaults entries", () => {
    expect(CatalogSchema.parse({})).toEqual({ entries: [] });
  });

  it("TemplateSchema applies defaults", () => {
    const t = TemplateSchema.parse({ id: "t", name: "T" });
    expect(t.entries).toEqual([]);
    expect(t.description).toBe("");
  });

  it("TemplateSchema validates thinking level", () => {
    expect(() =>
      TemplateSchema.parse({ id: "t", name: "T", settings: { defaultThinkingLevel: "ultra" } }),
    ).toThrow();
  });

  it("ManifestSchema defaults", () => {
    expect(ManifestSchema.parse({})).toEqual({ assets: {}, mcpKeys: [] });
  });
});

describe("pi file schemas preserve unknown keys", () => {
  it("PiSettingsSchema roundtrips unknown keys and normalizes nothing", () => {
    const raw = {
      packages: ["npm:a", { source: "npm:b", skills: ["x"] }],
      defaultModel: "m",
      weirdKey: { nested: true },
    };
    const parsed = PiSettingsSchema.parse(raw);
    expect((parsed as any).weirdKey).toEqual({ nested: true });
    expect(parsed.packages).toHaveLength(2);
  });

  it("McpFileSchema defaults mcpServers and keeps extras", () => {
    const parsed = McpFileSchema.parse({ other: 1 });
    expect(parsed.mcpServers).toEqual({});
    expect((parsed as any).other).toBe(1);
  });
});
