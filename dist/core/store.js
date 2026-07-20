import fs from "node:fs";
import path from "node:path";
import { CatalogSchema, TemplatesSchema, } from "./schemas.js";
export class ConfigError extends Error {
    file;
    issues;
    constructor(file, issues) {
        super(`Invalid config in ${file}:\n  ${issues.join("\n  ")}`);
        this.file = file;
        this.issues = issues;
        this.name = "ConfigError";
    }
}
function loadJsonFile(file, schema, empty) {
    if (!fs.existsSync(file))
        return empty;
    let raw;
    try {
        raw = JSON.parse(fs.readFileSync(file, "utf8"));
    }
    catch (err) {
        throw new ConfigError(file, [`not valid JSON: ${err.message}`]);
    }
    const result = schema.safeParse(raw);
    if (!result.success) {
        const issues = result.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
        throw new ConfigError(file, issues);
    }
    return result.data;
}
/** Atomic write: temp file in same dir + rename. */
export function writeJsonAtomic(file, value) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${Math.random().toString(36).slice(2)}~`);
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + "\n");
    fs.renameSync(tmp, file);
}
export function loadCatalog(paths) {
    return loadJsonFile(paths.catalogFile, CatalogSchema, { entries: [] });
}
export function saveCatalog(paths, catalog) {
    writeJsonAtomic(paths.catalogFile, CatalogSchema.parse(catalog));
}
export function loadTemplates(paths) {
    return loadJsonFile(paths.templatesFile, TemplatesSchema, { templates: [] });
}
export function saveTemplates(paths, templates) {
    writeJsonAtomic(paths.templatesFile, TemplatesSchema.parse(templates));
}
export function upsertEntry(catalog, entry) {
    const exists = catalog.entries.some((e) => e.id === entry.id);
    return {
        entries: exists
            ? catalog.entries.map((e) => (e.id === entry.id ? entry : e))
            : [...catalog.entries, entry],
    };
}
export function removeEntry(catalog, id) {
    return { entries: catalog.entries.filter((e) => e.id !== id) };
}
export function upsertTemplate(templates, t) {
    const exists = templates.templates.some((x) => x.id === t.id);
    return {
        templates: exists
            ? templates.templates.map((x) => (x.id === t.id ? t : x))
            : [...templates.templates, t],
    };
}
export function removeTemplate(templates, id) {
    return { templates: templates.templates.filter((t) => t.id !== id) };
}
export function templateWarnings(t, catalog) {
    const known = new Set(catalog.entries.map((e) => e.id));
    return t.entries
        .filter((id) => !known.has(id))
        .map((id) => `template "${t.id}" references missing catalog entry "${id}"`);
}
