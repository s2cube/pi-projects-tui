import fs from "node:fs";
import { projectPiDir, projectSettingsFile, projectMcpFile, projectManifestFile, } from "./paths.js";
import { writeJsonAtomic, ConfigError } from "./store.js";
import { ManifestSchema, McpFileSchema, PiSettingsSchema, ProjectSettingsSchema, } from "./schemas.js";
function parseFile(file, schema, empty) {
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
export function readManifest(projectDir) {
    return parseFile(projectManifestFile(projectDir), ManifestSchema, {
        assets: {},
        mcpKeys: [],
    });
}
export function writeManifest(projectDir, manifest) {
    writeJsonAtomic(projectManifestFile(projectDir), ManifestSchema.parse(manifest));
}
export function readProjectState(projectDir) {
    const piDir = projectPiDir(projectDir);
    const exists = fs.existsSync(piDir);
    const settingsParsed = parseFile(projectSettingsFile(projectDir), PiSettingsSchema, { packages: [] });
    const packages = settingsParsed.packages.map((p) => (typeof p === "string" ? p : p.source));
    const mcpFile = parseFile(projectMcpFile(projectDir), McpFileSchema, {
        mcpServers: {},
    });
    const settings = ProjectSettingsSchema.parse({
        defaultProvider: settingsParsed.defaultProvider,
        defaultModel: settingsParsed.defaultModel,
        defaultThinkingLevel: settingsParsed.defaultThinkingLevel,
    });
    return {
        projectDir,
        piDir,
        exists,
        packages,
        mcpServers: mcpFile.mcpServers,
        settings,
        settingsRaw: settingsParsed,
        manifest: readManifest(projectDir),
    };
}
