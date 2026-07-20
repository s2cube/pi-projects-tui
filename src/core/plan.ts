import fs from "node:fs";
import path from "node:path";
import type { Paths } from "./paths.js";
import type { ProjectState } from "./project.js";
import type { Catalog, CatalogEntry, McpServer, ProjectSettings } from "./schemas.js";

export type PlanAction =
  | { kind: "install-package"; entryId: string; source: string }
  | { kind: "remove-package"; entryId: string; source: string }
  | { kind: "add-mcp"; entryId: string; name: string; config: McpServer }
  | { kind: "remove-mcp"; entryId: string; name: string }
  | { kind: "copy-asset"; entryId: string; assetDir: string; files: string[] }
  | { kind: "remove-asset"; entryId: string; files: string[] }
  | { kind: "merge-settings"; settings: ProjectSettings };

export interface Selection {
  entryIds: string[];
  settings: ProjectSettings;
}

function walkFiles(dir: string, base: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of fs.readdirSync(dir).sort()) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) out.push(...walkFiles(full, base));
    else out.push(path.relative(base, full));
  }
  return out;
}

/** Files an asset entry would place, relative to the project .pi/ dir. */
export function assetFiles(entry: CatalogEntry, paths: Paths): string[] {
  const dir = path.join(paths.piproDir, entry.assetDir!);
  return walkFiles(dir, dir);
}

function deepEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function computePlan(
  catalog: Catalog,
  state: ProjectState,
  selection: Selection,
  paths: Paths,
): PlanAction[] {
  const selected = new Set(selection.entryIds);
  const actions: PlanAction[] = [];
  const currentPackages = new Set(state.packages);

  for (const entry of catalog.entries) {
    switch (entry.type) {
      case "package": {
        const has = currentPackages.has(entry.source!);
        if (selected.has(entry.id) && !has)
          actions.push({ kind: "install-package", entryId: entry.id, source: entry.source! });
        else if (!selected.has(entry.id) && has)
          actions.push({ kind: "remove-package", entryId: entry.id, source: entry.source! });
        break;
      }
      case "mcp": {
        const existing = state.mcpServers[entry.id];
        if (selected.has(entry.id)) {
          if (!existing || !deepEqual(existing, entry.mcp))
            actions.push({
              kind: "add-mcp",
              entryId: entry.id,
              name: entry.id,
              config: entry.mcp!,
            });
        } else if (existing) {
          actions.push({ kind: "remove-mcp", entryId: entry.id, name: entry.id });
        }
        break;
      }
      case "asset": {
        const owned = state.manifest.assets[entry.id];
        if (selected.has(entry.id)) {
          if (!owned)
            actions.push({
              kind: "copy-asset",
              entryId: entry.id,
              assetDir: entry.assetDir!,
              files: assetFiles(entry, paths),
            });
        } else if (owned) {
          actions.push({ kind: "remove-asset", entryId: entry.id, files: owned });
        }
        break;
      }
    }
  }

  const settingsDiff: ProjectSettings = {};
  for (const key of ["defaultProvider", "defaultModel", "defaultThinkingLevel"] as const) {
    const want = selection.settings[key];
    if (want !== undefined && want !== state.settings[key])
      (settingsDiff as Record<string, string>)[key] = want;
  }
  if (Object.keys(settingsDiff).length > 0)
    actions.push({ kind: "merge-settings", settings: settingsDiff });

  return actions;
}

export interface ProjectMatch {
  checkedIds: string[];
  unmanaged: { packages: string[]; mcpKeys: string[] };
}

/** Which catalog entries the project already has; what it has that we don't know. */
export function matchProjectToCatalog(catalog: Catalog, state: ProjectState): ProjectMatch {
  const checkedIds: string[] = [];
  const knownSources = new Set<string>();
  const knownMcpKeys = new Set<string>();
  for (const entry of catalog.entries) {
    if (entry.type === "package") {
      knownSources.add(entry.source!);
      if (state.packages.includes(entry.source!)) checkedIds.push(entry.id);
    } else if (entry.type === "mcp") {
      knownMcpKeys.add(entry.id);
      if (state.mcpServers[entry.id]) checkedIds.push(entry.id);
    } else if (entry.type === "asset") {
      if (state.manifest.assets[entry.id]) checkedIds.push(entry.id);
    }
  }
  return {
    checkedIds,
    unmanaged: {
      packages: state.packages.filter((s) => !knownSources.has(s)),
      mcpKeys: Object.keys(state.mcpServers).filter((k) => !knownMcpKeys.has(k)),
    },
  };
}

export function describeAction(a: PlanAction): string {
  switch (a.kind) {
    case "install-package":
      return `Install package ${a.source}  (pi install -l -a ${a.source})`;
    case "remove-package":
      return `Remove package ${a.source}  (pi remove -l -a ${a.source})`;
    case "add-mcp":
      return `Add/update MCP server "${a.name}" in .pi/mcp.json`;
    case "remove-mcp":
      return `Remove MCP server "${a.name}" from .pi/mcp.json`;
    case "copy-asset":
      return `Copy asset "${a.entryId}" into .pi/ (${a.files.length} file${a.files.length === 1 ? "" : "s"})`;
    case "remove-asset":
      return `Delete asset "${a.entryId}" files from .pi/ (${a.files.join(", ")})`;
    case "merge-settings":
      return `Set project defaults: ${Object.entries(a.settings)
        .map(([k, v]) => `${k}=${v}`)
        .join(", ")}`;
  }
}
