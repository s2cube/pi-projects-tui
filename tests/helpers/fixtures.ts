import fs from "node:fs";
import path from "node:path";
import type { Paths } from "../../src/core/paths.js";
import type { Catalog, CatalogEntry } from "../../src/core/schemas.js";

export function pkgEntry(id: string, extra: Partial<CatalogEntry> = {}): CatalogEntry {
  return {
    id,
    type: "package",
    name: id,
    description: `${id} package`,
    categories: ["misc"],
    favourite: false,
    source: `npm:${id}`,
    ...extra,
  };
}

export function mcpEntry(id: string, extra: Partial<CatalogEntry> = {}): CatalogEntry {
  return {
    id,
    type: "mcp",
    name: id,
    description: `${id} mcp server`,
    categories: ["mcp"],
    favourite: false,
    mcp: { command: "npx", args: ["-y", id] },
    ...extra,
  };
}

export function assetEntry(id: string, extra: Partial<CatalogEntry> = {}): CatalogEntry {
  return {
    id,
    type: "asset",
    name: id,
    description: `${id} asset`,
    categories: ["extensions"],
    favourite: false,
    assetDir: `library/${id}`,
    ...extra,
  };
}

/**
 * Standard fixture: 2 packages, 1 mcp, 1 asset. Asset files are written into
 * the library so plan computation can enumerate them.
 */
export function fixtureCatalog(paths: Paths): Catalog {
  const libDir = path.join(paths.libraryDir, "my-ext", "extensions");
  fs.mkdirSync(libDir, { recursive: true });
  fs.writeFileSync(path.join(libDir, "my-ext.ts"), "export default {}\n");
  return {
    entries: [
      pkgEntry("alpha"),
      pkgEntry("beta"),
      mcpEntry("wigolo"),
      assetEntry("my-ext"),
    ],
  };
}
