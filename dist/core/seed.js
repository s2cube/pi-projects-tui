import fs from "node:fs";
import { PiSettingsSchema, McpFileSchema } from "./schemas.js";
import { saveCatalog, upsertEntry } from "./store.js";
/** "npm:@scope/name" → "name"; "npm:pi-foo" → "pi-foo"; git/path sources → last segment. */
export function slugForSource(source) {
    let s = source.replace(/^npm:/, "").replace(/^git:/, "");
    s = s.split("@").filter(Boolean)[0] ?? s; // strip version suffix, keep scope-less
    if (s.startsWith("@"))
        s = s.split("/")[1] ?? s;
    const last = s.split("/").pop() ?? s;
    return last
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, "-")
        .replace(/^[-.]+|[-.]+$/g, "");
}
function readIfExists(file, parse) {
    if (!fs.existsSync(file))
        return null;
    try {
        return parse(JSON.parse(fs.readFileSync(file, "utf8")));
    }
    catch {
        return null;
    }
}
/** Entries derivable from the global pi config that the catalog lacks. */
export function seedCandidates(paths, catalog) {
    const known = new Set(catalog.entries.map((e) => e.id));
    const out = [];
    const settings = readIfExists(paths.globalSettingsFile, (r) => PiSettingsSchema.parse(r));
    for (const pkg of settings?.packages ?? []) {
        const source = typeof pkg === "string" ? pkg : pkg.source;
        const id = slugForSource(source);
        if (!id || known.has(id))
            continue;
        known.add(id);
        out.push({
            id,
            type: "package",
            name: id,
            description: "",
            categories: ["packages"],
            favourite: false,
            source,
        });
    }
    const mcp = readIfExists(paths.globalMcpFile, (r) => McpFileSchema.parse(r));
    for (const [key, config] of Object.entries(mcp?.mcpServers ?? {})) {
        const id = key.toLowerCase();
        if (known.has(id))
            continue;
        known.add(id);
        out.push({
            id,
            type: "mcp",
            name: key,
            description: "",
            categories: ["mcp"],
            favourite: false,
            mcp: config,
        });
    }
    return out;
}
export function applySeed(paths, catalog, entries) {
    let next = catalog;
    for (const entry of entries)
        next = upsertEntry(next, entry);
    saveCatalog(paths, next);
    return next;
}
