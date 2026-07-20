import fs from "node:fs";
import path from "node:path";
import type { Paths } from "./paths.js";
import { runPi, type PiInfo } from "./pi-cli.js";
import { PiSettingsSchema, McpFileSchema } from "./schemas.js";
import type { Catalog, CatalogEntry, McpServer, Template, Templates } from "./schemas.js";
import { saveCatalog, saveTemplates, upsertEntry, upsertTemplate, writeJsonAtomic } from "./store.js";
import { guessCategories, slugForSource } from "./seed.js";
import { copyRecursive, RESOURCE_DIRS } from "./harvest.js";

export type MigrateChoice = "keep" | "local" | "drop";

export interface MigrateItem {
  kind: "package" | "mcp" | "resource";
  id: string;
  label: string;
  source?: string;
  mcp?: McpServer;
  /** For resources: path relative to ~/.pi/agent, e.g. "extensions/foo.ts". */
  resourcePath?: string;
}

export interface MigratePlan {
  items: Array<MigrateItem & { choice: MigrateChoice }>;
  templateName: string;
}

export function listGlobalItems(paths: Paths): MigrateItem[] {
  const items: MigrateItem[] = [];
  if (fs.existsSync(paths.globalSettingsFile)) {
    const settings = PiSettingsSchema.parse(
      JSON.parse(fs.readFileSync(paths.globalSettingsFile, "utf8")),
    );
    for (const pkg of settings.packages) {
      const source = typeof pkg === "string" ? pkg : pkg.source;
      items.push({
        kind: "package",
        id: slugForSource(source),
        label: source,
        source,
      });
    }
  }
  if (fs.existsSync(paths.globalMcpFile)) {
    const mcp = McpFileSchema.parse(
      JSON.parse(fs.readFileSync(paths.globalMcpFile, "utf8")),
    );
    for (const [key, config] of Object.entries(mcp.mcpServers)) {
      items.push({ kind: "mcp", id: key.toLowerCase(), label: `mcp:${key}`, mcp: config });
    }
  }
  const taken = new Set(items.map((i) => i.id));
  for (const resourceDir of RESOURCE_DIRS) {
    const dir = path.join(paths.piAgentDir, resourceDir);
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir).sort()) {
      if (name.startsWith(".")) continue;
      const base = name.replace(/\.(ts|js|md|json)$/, "");
      const slug =
        base
          .toLowerCase()
          .replace(/[^a-z0-9._-]+/g, "-")
          .replace(/^[-.]+|[-.]+$/g, "") || resourceDir;
      const id = taken.has(slug) ? `${resourceDir}-${slug}` : slug;
      taken.add(id);
      items.push({
        kind: "resource",
        id,
        label: `${resourceDir}/${name}`,
        resourcePath: `${resourceDir}/${name}`,
      });
    }
  }
  return items;
}

export interface MigratePreview {
  removedSources: string[];
  keptMcpKeys: string[];
  template: Template;
  newEntries: CatalogEntry[];
}

function entryForItem(item: MigrateItem): CatalogEntry {
  if (item.kind === "package") {
    return {
      id: item.id,
      type: "package",
      name: item.id,
      description: "",
      categories: guessCategories(item.id),
      favourite: false,
      source: item.source!,
    };
  }
  if (item.kind === "resource") {
    return {
      id: item.id,
      type: "asset",
      name: item.id,
      description: "",
      categories: [item.resourcePath!.split("/")[0]],
      favourite: false,
      assetDir: `library/${item.id}`,
    };
  }
  return {
    id: item.id,
    type: "mcp",
    name: item.id,
    description: "",
    categories: guessCategories(item.id),
    favourite: false,
    mcp: item.mcp!,
  };
}

function slugForTemplateName(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^[-.]+|[-.]+$/g, "") || "migrated"
  );
}

export function previewMigration(
  plan: MigratePlan,
  _paths: Paths,
  catalog: Catalog,
): MigratePreview {
  const known = new Set(catalog.entries.map((e) => e.id));
  const local = plan.items.filter((i) => i.choice === "local");
  const removedSources = plan.items
    .filter((i) => i.kind === "package" && i.choice !== "keep")
    .map((i) => i.source!);
  const keptMcpKeys = plan.items
    .filter((i) => i.kind === "mcp" && i.choice === "keep")
    .map((i) => i.id);
  const template: Template = {
    id: slugForTemplateName(plan.templateName),
    name: plan.templateName,
    description: "Created by pipro migrate",
    entries: local.map((i) => i.id),
  };
  const newEntries = local.filter((i) => !known.has(i.id)).map(entryForItem);
  return { removedSources, keptMcpKeys, template, newEntries };
}

export interface ApplyMigrationOptions {
  plan: MigratePlan;
  paths: Paths;
  catalog: Catalog;
  templates: Templates;
  pi: PiInfo;
  onOutput?: (line: string) => void;
  env?: Record<string, string>;
}

export interface MigrationResult {
  backupDir: string;
  catalog: Catalog;
  templates: Templates;
  failures: string[];
}

export async function applyMigration(opts: ApplyMigrationOptions): Promise<MigrationResult> {
  const { plan, paths, pi, onOutput, env } = opts;
  const preview = previewMigration(plan, paths, opts.catalog);

  // 1. Backup — settings/mcp files plus every resource that will be touched
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupDir = path.join(paths.backupsDir, stamp);
  fs.mkdirSync(backupDir, { recursive: true });
  for (const file of [paths.globalSettingsFile, paths.globalMcpFile]) {
    if (fs.existsSync(file)) fs.copyFileSync(file, path.join(backupDir, path.basename(file)));
  }
  const touchedResources = plan.items.filter(
    (i) => i.kind === "resource" && i.choice !== "keep",
  );
  for (const item of touchedResources) {
    const src = path.join(paths.piAgentDir, item.resourcePath!);
    if (fs.existsSync(src)) copyRecursive(src, path.join(backupDir, item.resourcePath!));
  }

  // 2. Remove packages from global scope via pi
  const failures: string[] = [];
  for (const source of preview.removedSources) {
    const res = await runPi(pi, ["remove", source], paths.piDir, { env, onOutput });
    if (res.exitCode !== 0)
      failures.push(`pi remove ${source} failed: ${res.output.trim().split("\n").pop()}`);
  }

  // 3. Rewrite global mcp.json keeping only kept keys
  if (fs.existsSync(paths.globalMcpFile)) {
    const raw = JSON.parse(fs.readFileSync(paths.globalMcpFile, "utf8")) as Record<string, unknown>;
    const servers = (raw.mcpServers as Record<string, unknown>) ?? {};
    const kept: Record<string, unknown> = {};
    for (const key of Object.keys(servers)) {
      if (preview.keptMcpKeys.includes(key.toLowerCase())) kept[key] = servers[key];
    }
    raw.mcpServers = kept;
    writeJsonAtomic(paths.globalMcpFile, raw);
  }

  // 4. Move local resources into the library, delete dropped ones
  for (const item of touchedResources) {
    const src = path.join(paths.piAgentDir, item.resourcePath!);
    if (!fs.existsSync(src)) {
      failures.push(`resource ${item.resourcePath} disappeared before migration`);
      continue;
    }
    if (item.choice === "local")
      copyRecursive(src, path.join(paths.libraryDir, item.id, item.resourcePath!));
    fs.rmSync(src, { recursive: true, force: true });
  }

  // 5. Persist catalog entries + template (merging into an existing preset of the same name)
  let catalog = opts.catalog;
  for (const entry of preview.newEntries) catalog = upsertEntry(catalog, entry);
  saveCatalog(paths, catalog);
  const existing = opts.templates.templates.find((t) => t.id === preview.template.id);
  const merged: Template = existing
    ? {
        ...preview.template,
        entries: [...new Set([...existing.entries, ...preview.template.entries])],
        settings: preview.template.settings ?? existing.settings,
      }
    : preview.template;
  const templates = upsertTemplate(opts.templates, merged);
  saveTemplates(paths, templates);

  return { backupDir, catalog, templates, failures };
}

export function undoMigration(paths: Paths): { restored: string[] } {
  if (!fs.existsSync(paths.backupsDir)) throw new Error("No migration backup found.");
  const backups = fs
    .readdirSync(paths.backupsDir)
    .filter((n) => fs.statSync(path.join(paths.backupsDir, n)).isDirectory())
    .sort();
  const latest = backups[backups.length - 1];
  if (!latest) throw new Error("No migration backup found.");
  const dir = path.join(paths.backupsDir, latest);
  const restored: string[] = [];
  for (const [name, target] of [
    ["settings.json", paths.globalSettingsFile],
    ["mcp.json", paths.globalMcpFile],
  ] as const) {
    const src = path.join(dir, name);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, target);
      restored.push(target);
    }
  }
  for (const resourceDir of RESOURCE_DIRS) {
    const src = path.join(dir, resourceDir);
    if (!fs.existsSync(src)) continue;
    const target = path.join(paths.piAgentDir, resourceDir);
    copyRecursive(src, target);
    restored.push(target);
  }
  return { restored };
}
