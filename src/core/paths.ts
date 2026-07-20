import os from "node:os";
import path from "node:path";

export interface Paths {
  /** Root pi dir (~/.pi), overridable via PIPRO_PI_DIR for tests. */
  piDir: string;
  piproDir: string;
  catalogFile: string;
  templatesFile: string;
  libraryDir: string;
  backupsDir: string;
  piAgentDir: string;
  globalSettingsFile: string;
  globalMcpFile: string;
  /** Shared cross-harness skills dir (~/.agents/skills), sibling of piDir's parent. */
  agentsSkillsDir: string;
}

export function getPaths(env: NodeJS.ProcessEnv = process.env): Paths {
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
export function projectPiDir(projectDir: string): string {
  return path.join(projectDir, ".pi");
}
export function projectSettingsFile(projectDir: string): string {
  return path.join(projectPiDir(projectDir), "settings.json");
}
export function projectMcpFile(projectDir: string): string {
  return path.join(projectPiDir(projectDir), "mcp.json");
}
export function projectManifestFile(projectDir: string): string {
  return path.join(projectPiDir(projectDir), ".pipro.json");
}
