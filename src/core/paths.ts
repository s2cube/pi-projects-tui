import os from "node:os";
import path from "node:path";

export interface Paths {
  /** Root pi dir (~/.pi), overridable via PIPR_PI_DIR for tests. */
  piDir: string;
  piprDir: string;
  catalogFile: string;
  templatesFile: string;
  libraryDir: string;
  backupsDir: string;
  piAgentDir: string;
  globalSettingsFile: string;
  globalMcpFile: string;
}

export function getPaths(env: NodeJS.ProcessEnv = process.env): Paths {
  const piDir = env.PIPR_PI_DIR ?? path.join(os.homedir(), ".pi");
  const piprDir = path.join(piDir, "pipr");
  const piAgentDir = path.join(piDir, "agent");
  return {
    piDir,
    piprDir,
    catalogFile: path.join(piprDir, "catalog.json"),
    templatesFile: path.join(piprDir, "templates.json"),
    libraryDir: path.join(piprDir, "library"),
    backupsDir: path.join(piprDir, "backups"),
    piAgentDir,
    globalSettingsFile: path.join(piAgentDir, "settings.json"),
    globalMcpFile: path.join(piAgentDir, "mcp.json"),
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
  return path.join(projectPiDir(projectDir), ".pipr.json");
}
