import fs from "node:fs";
import path from "node:path";
function walkFiles(dir, base) {
    if (!fs.existsSync(dir))
        return [];
    const out = [];
    for (const name of fs.readdirSync(dir).sort()) {
        const full = path.join(dir, name);
        if (fs.statSync(full).isDirectory())
            out.push(...walkFiles(full, base));
        else
            out.push(path.relative(base, full));
    }
    return out;
}
/** Files an asset entry would place, relative to the project .pi/ dir. */
export function assetFiles(entry, paths) {
    const dir = path.join(paths.piproDir, entry.assetDir);
    return walkFiles(dir, dir);
}
function deepEqual(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
}
export function computePlan(catalog, state, selection, paths) {
    const selected = new Set(selection.entryIds);
    const actions = [];
    const currentPackages = new Set(state.packages);
    for (const entry of catalog.entries) {
        switch (entry.type) {
            case "package": {
                const has = currentPackages.has(entry.source);
                if (selected.has(entry.id) && !has)
                    actions.push({ kind: "install-package", entryId: entry.id, source: entry.source });
                else if (!selected.has(entry.id) && has)
                    actions.push({ kind: "remove-package", entryId: entry.id, source: entry.source });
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
                            config: entry.mcp,
                        });
                }
                else if (existing) {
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
                            assetDir: entry.assetDir,
                            files: assetFiles(entry, paths),
                        });
                }
                else if (owned) {
                    actions.push({ kind: "remove-asset", entryId: entry.id, files: owned });
                }
                break;
            }
        }
    }
    const settingsDiff = {};
    for (const key of ["defaultProvider", "defaultModel", "defaultThinkingLevel"]) {
        const want = selection.settings[key];
        if (want !== undefined && want !== state.settings[key])
            settingsDiff[key] = want;
    }
    if (Object.keys(settingsDiff).length > 0)
        actions.push({ kind: "merge-settings", settings: settingsDiff });
    return actions;
}
/** Which catalog entries the project already has; what it has that we don't know. */
export function matchProjectToCatalog(catalog, state) {
    const checkedIds = [];
    const knownSources = new Set();
    const knownMcpKeys = new Set();
    for (const entry of catalog.entries) {
        if (entry.type === "package") {
            knownSources.add(entry.source);
            if (state.packages.includes(entry.source))
                checkedIds.push(entry.id);
        }
        else if (entry.type === "mcp") {
            knownMcpKeys.add(entry.id);
            if (state.mcpServers[entry.id])
                checkedIds.push(entry.id);
        }
        else if (entry.type === "asset") {
            if (state.manifest.assets[entry.id])
                checkedIds.push(entry.id);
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
export function describeAction(a) {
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
