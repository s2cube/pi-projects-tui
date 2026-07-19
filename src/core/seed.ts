import fs from "node:fs";
import type { Paths } from "./paths.js";
import { PiSettingsSchema, McpFileSchema, type Catalog, type CatalogEntry } from "./schemas.js";
import { saveCatalog, upsertEntry } from "./store.js";

const CATEGORY_RULES: Array<[RegExp, string[]]> = [
  [/subagent|agent/, ["agents", "orchestration"]],
  [/rewind|session|checkpoint/, ["session-tools"]],
  [/mcp/, ["mcp"]],
  [/olium|tui|\bui\b|theme/, ["ui"]],
  [/wigolo|search|web|crawl/, ["web", "search"]],
  [/skill/, ["skills"]],
  [/prompt/, ["prompts"]],
];

export function guessCategories(name: string): string[] {
  for (const [pattern, categories] of CATEGORY_RULES) {
    if (pattern.test(name.toLowerCase())) return categories;
  }
  return ["misc"];
}

/** "npm:@scope/name" → "name"; "npm:pi-foo" → "pi-foo"; git/path sources → last segment. */
export function slugForSource(source: string): string {
  let s = source.replace(/^npm:/, "").replace(/^git:/, "");
  s = s.split("@").filter(Boolean)[0] ?? s; // strip version suffix, keep scope-less
  if (s.startsWith("@")) s = s.split("/")[1] ?? s;
  const last = s.split("/").pop() ?? s;
  return last
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "");
}

function readIfExists<T>(file: string, parse: (raw: unknown) => T): T | null {
  if (!fs.existsSync(file)) return null;
  try {
    return parse(JSON.parse(fs.readFileSync(file, "utf8")));
  } catch {
    return null;
  }
}

/** Entries derivable from the global pi config that the catalog lacks. */
export function seedCandidates(paths: Paths, catalog: Catalog): CatalogEntry[] {
  const known = new Set(catalog.entries.map((e) => e.id));
  const out: CatalogEntry[] = [];

  const settings = readIfExists(paths.globalSettingsFile, (r) => PiSettingsSchema.parse(r));
  for (const pkg of settings?.packages ?? []) {
    const source = typeof pkg === "string" ? pkg : pkg.source;
    const id = slugForSource(source);
    if (!id || known.has(id)) continue;
    known.add(id);
    out.push({
      id,
      type: "package",
      name: id,
      description: "",
      categories: guessCategories(id),
      favourite: false,
      source,
    });
  }

  const mcp = readIfExists(paths.globalMcpFile, (r) => McpFileSchema.parse(r));
  for (const [key, config] of Object.entries(mcp?.mcpServers ?? {})) {
    const id = key.toLowerCase();
    if (known.has(id)) continue;
    known.add(id);
    out.push({
      id,
      type: "mcp",
      name: key,
      description: "",
      categories: guessCategories(key),
      favourite: false,
      mcp: config,
    });
  }
  return out;
}

export function applySeed(paths: Paths, catalog: Catalog, entries: CatalogEntry[]): Catalog {
  let next = catalog;
  for (const entry of entries) next = upsertEntry(next, entry);
  saveCatalog(paths, next);
  return next;
}
