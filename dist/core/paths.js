import os from "node:os";
import path from "node:path";
export function getPaths(env = process.env) {
    const piDir = env.PIPRO_PI_DIR ?? path.join(os.homedir(), ".pi");
    const piproDir = path.join(piDir, "pipro");
    const piAgentDir = path.join(piDir, "agent");
    return {
        piDir,
        piproDir,
        catalogFile: path.join(piproDir, "catalog.json"),
        templatesFile: path.join(piproDir, "templates.json"),
        libraryDir: path.join(piproDir, "library"),
        backupsDir: path.join(piproDir, "backups"),
        piAgentDir,
        globalSettingsFile: path.join(piAgentDir, "settings.json"),
        globalMcpFile: path.join(piAgentDir, "mcp.json"),
        agentsSkillsDir: path.join(path.dirname(piDir), ".agents", "skills"),
    };
}
/** Project-side paths, all under <projectDir>/.pi */
export function projectPiDir(projectDir) {
    return path.join(projectDir, ".pi");
}
export function projectSettingsFile(projectDir) {
    return path.join(projectPiDir(projectDir), "settings.json");
}
export function projectMcpFile(projectDir) {
    return path.join(projectPiDir(projectDir), "mcp.json");
}
export function projectManifestFile(projectDir) {
    return path.join(projectPiDir(projectDir), ".pipro.json");
}
