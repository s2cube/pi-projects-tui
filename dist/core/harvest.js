import fs from "node:fs";
import path from "node:path";
import { projectPiDir } from "./paths.js";
import { readManifest } from "./project.js";
import { upsertEntry } from "./store.js";
export const RESOURCE_DIRS = ["extensions", "skills", "prompts", "agents", "themes"];
/**
 * Top-level children of the recognized resource dirs that pipro does not
 * already own via the manifest. Hidden files are skipped.
 */
export function findHarvestCandidates(projectDir) {
    const piDir = projectPiDir(projectDir);
    if (!fs.existsSync(piDir))
        return [];
    const manifest = readManifest(projectDir);
    const owned = new Set(Object.values(manifest.assets).flat());
    const candidates = [];
    for (const resourceDir of RESOURCE_DIRS) {
        const dir = path.join(piDir, resourceDir);
        if (!fs.existsSync(dir))
            continue;
        for (const name of fs.readdirSync(dir).sort()) {
            if (name.startsWith("."))
                continue;
            const relPath = `${resourceDir}/${name}`;
            const isDir = fs.statSync(path.join(dir, name)).isDirectory();
            const coveredByManifest = isDir
                ? [...owned].some((f) => f.startsWith(relPath + "/"))
                : owned.has(relPath);
            if (!coveredByManifest)
                candidates.push({ relPath, resourceDir, isDir });
        }
    }
    return candidates;
}
export function copyRecursive(src, dest) {
    let changed = false;
    const stat = fs.statSync(src);
    if (stat.isDirectory()) {
        fs.mkdirSync(dest, { recursive: true });
        for (const name of fs.readdirSync(src).sort()) {
            if (name.startsWith("."))
                continue;
            changed = copyRecursive(path.join(src, name), path.join(dest, name)) || changed;
        }
        return changed;
    }
    const existing = fs.existsSync(dest) ? fs.readFileSync(dest) : null;
    const content = fs.readFileSync(src);
    if (existing === null || !existing.equals(content)) {
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, content);
        return true;
    }
    return changed;
}
/**
 * Copies a candidate into ~/.pi/pipro/library/<meta.id>/<relPath> and upserts
 * an asset catalog entry. Returns whether library content changed.
 */
export function harvestCandidate(projectDir, candidate, meta, paths, catalog) {
    const src = path.join(projectPiDir(projectDir), candidate.relPath);
    const dest = path.join(paths.libraryDir, meta.id, candidate.relPath);
    const changed = copyRecursive(src, dest);
    const entry = {
        id: meta.id,
        type: "asset",
        name: meta.name,
        description: meta.description,
        categories: meta.categories,
        favourite: meta.favourite,
        assetDir: `library/${meta.id}`,
    };
    return { catalog: upsertEntry(catalog, entry), entry, changed };
}
