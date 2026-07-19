import fs from "node:fs";
import {
  projectPiDir,
  projectSettingsFile,
  projectMcpFile,
  projectManifestFile,
} from "./paths.js";
import { writeJsonAtomic, ConfigError } from "./store.js";
import {
  ManifestSchema,
  McpFileSchema,
  PiSettingsSchema,
  ProjectSettingsSchema,
  type Manifest,
  type McpServer,
  type ProjectSettings,
} from "./schemas.js";

export interface ProjectState {
  projectDir: string;
  piDir: string;
  exists: boolean;
  /** Package sources normalized to strings. */
  packages: string[];
  mcpServers: Record<string, McpServer>;
  settings: ProjectSettings;
  /** Full parsed settings.json incl. unknown keys (for merge-writes). */
  settingsRaw: Record<string, unknown>;
  manifest: Manifest;
}

function parseFile<T>(file: string, schema: { safeParse: (v: unknown) => any }, empty: T): T {
  if (!fs.existsSync(file)) return empty;
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    throw new ConfigError(file, [`not valid JSON: ${(err as Error).message}`]);
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues.map(
      (i: any) => `${i.path.join(".") || "(root)"}: ${i.message}`,
    );
    throw new ConfigError(file, issues);
  }
  return result.data as T;
}

export function readManifest(projectDir: string): Manifest {
  return parseFile(projectManifestFile(projectDir), ManifestSchema, {
    assets: {},
    mcpKeys: [],
  });
}

export function writeManifest(projectDir: string, manifest: Manifest): void {
  writeJsonAtomic(projectManifestFile(projectDir), ManifestSchema.parse(manifest));
}

export function readProjectState(projectDir: string): ProjectState {
  const piDir = projectPiDir(projectDir);
  const exists = fs.existsSync(piDir);
  const settingsParsed = parseFile(
    projectSettingsFile(projectDir),
    PiSettingsSchema,
    { packages: [] } as Record<string, unknown> & { packages: unknown[] },
  );
  const packages = (settingsParsed.packages as Array<string | { source: string }>).map(
    (p) => (typeof p === "string" ? p : p.source),
  );
  const mcpFile = parseFile(projectMcpFile(projectDir), McpFileSchema, {
    mcpServers: {} as Record<string, McpServer>,
  });
  const settings = ProjectSettingsSchema.parse({
    defaultProvider: (settingsParsed as any).defaultProvider,
    defaultModel: (settingsParsed as any).defaultModel,
    defaultThinkingLevel: (settingsParsed as any).defaultThinkingLevel,
  });
  return {
    projectDir,
    piDir,
    exists,
    packages,
    mcpServers: mcpFile.mcpServers,
    settings,
    settingsRaw: settingsParsed as Record<string, unknown>,
    manifest: readManifest(projectDir),
  };
}
