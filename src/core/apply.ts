import fs from "node:fs";
import path from "node:path";
import type { Paths } from "./paths.js";
import { projectPiDir, projectSettingsFile, projectMcpFile } from "./paths.js";
import { runPi, type PiInfo } from "./pi-cli.js";
import { readManifest, writeManifest } from "./project.js";
import { writeJsonAtomic } from "./store.js";
import type { PlanAction } from "./plan.js";

export interface ApplyReport {
  action: PlanAction;
  status: "done" | "failed" | "skipped";
  message?: string;
}

export interface ApplyOptions {
  projectDir: string;
  plan: PlanAction[];
  paths: Paths;
  pi: PiInfo;
  onOutput?: (line: string) => void;
  /** Extra env for pi invocations (tests inject the fake shim env). */
  env?: Record<string, string>;
}

function readRawJson(file: string): Record<string, unknown> {
  if (!fs.existsSync(file)) return {};
  return JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
}

function removeEmptyDirsUpTo(dir: string, stopAt: string): void {
  let current = dir;
  while (current !== stopAt && current.startsWith(stopAt)) {
    if (!fs.existsSync(current) || fs.readdirSync(current).length > 0) return;
    fs.rmdirSync(current);
    current = path.dirname(current);
  }
}

export async function applyPlan(opts: ApplyOptions): Promise<ApplyReport[]> {
  const { projectDir, plan, paths, pi, onOutput, env } = opts;
  const piDir = projectPiDir(projectDir);
  fs.mkdirSync(piDir, { recursive: true });
  const reports: ApplyReport[] = [];

  for (const action of plan) {
    try {
      switch (action.kind) {
        case "install-package":
        case "remove-package": {
          const args =
            action.kind === "install-package"
              ? ["install", "-l", "-a", action.source]
              : ["remove", "-l", "-a", action.source];
          const res = await runPi(pi, args, projectDir, { env, onOutput });
          if (res.exitCode !== 0) {
            reports.push({
              action,
              status: "failed",
              message: res.output.trim().split("\n").pop(),
            });
            continue;
          }
          reports.push({ action, status: "done" });
          break;
        }
        case "add-mcp": {
          const file = projectMcpFile(projectDir);
          const raw = readRawJson(file);
          const servers = (raw.mcpServers as Record<string, unknown>) ?? {};
          servers[action.name] = action.config;
          raw.mcpServers = servers;
          writeJsonAtomic(file, raw);
          const manifest = readManifest(projectDir);
          if (!manifest.mcpKeys.includes(action.name)) manifest.mcpKeys.push(action.name);
          writeManifest(projectDir, manifest);
          reports.push({ action, status: "done" });
          break;
        }
        case "remove-mcp": {
          const file = projectMcpFile(projectDir);
          const raw = readRawJson(file);
          const servers = (raw.mcpServers as Record<string, unknown>) ?? {};
          delete servers[action.name];
          raw.mcpServers = servers;
          writeJsonAtomic(file, raw);
          const manifest = readManifest(projectDir);
          manifest.mcpKeys = manifest.mcpKeys.filter((k) => k !== action.name);
          writeManifest(projectDir, manifest);
          reports.push({ action, status: "done" });
          break;
        }
        case "copy-asset": {
          const entryLibDir = path.join(paths.piproDir, action.assetDir);
          for (const rel of action.files) {
            const src = path.join(entryLibDir, rel);
            const dest = path.join(piDir, rel);
            fs.mkdirSync(path.dirname(dest), { recursive: true });
            fs.copyFileSync(src, dest);
          }
          const manifest = readManifest(projectDir);
          manifest.assets[action.entryId] = action.files;
          writeManifest(projectDir, manifest);
          reports.push({ action, status: "done" });
          break;
        }
        case "remove-asset": {
          for (const rel of action.files) {
            const target = path.join(piDir, rel);
            if (fs.existsSync(target)) fs.rmSync(target);
            removeEmptyDirsUpTo(path.dirname(target), piDir);
          }
          const manifest = readManifest(projectDir);
          delete manifest.assets[action.entryId];
          writeManifest(projectDir, manifest);
          reports.push({ action, status: "done" });
          break;
        }
        case "merge-settings": {
          const file = projectSettingsFile(projectDir);
          const raw = readRawJson(file);
          Object.assign(raw, action.settings);
          writeJsonAtomic(file, raw);
          reports.push({ action, status: "done" });
          break;
        }
      }
    } catch (err) {
      reports.push({ action, status: "failed", message: (err as Error).message });
    }
  }
  return reports;
}
