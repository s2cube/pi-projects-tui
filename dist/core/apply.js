import fs from "node:fs";
import path from "node:path";
import { projectPiDir, projectSettingsFile, projectMcpFile } from "./paths.js";
import { runPi } from "./pi-cli.js";
import { readManifest, writeManifest } from "./project.js";
import { writeJsonAtomic } from "./store.js";
function readRawJson(file) {
    if (!fs.existsSync(file))
        return {};
    return JSON.parse(fs.readFileSync(file, "utf8"));
}
function removeEmptyDirsUpTo(dir, stopAt) {
    let current = dir;
    while (current !== stopAt && current.startsWith(stopAt)) {
        if (!fs.existsSync(current) || fs.readdirSync(current).length > 0)
            return;
        fs.rmdirSync(current);
        current = path.dirname(current);
    }
}
export async function applyPlan(opts) {
    const { projectDir, plan, paths, pi, onOutput, env } = opts;
    const piDir = projectPiDir(projectDir);
    fs.mkdirSync(piDir, { recursive: true });
    const reports = [];
    for (const action of plan) {
        try {
            switch (action.kind) {
                case "install-package":
                case "remove-package": {
                    const args = action.kind === "install-package"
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
                    const servers = raw.mcpServers ?? {};
                    servers[action.name] = action.config;
                    raw.mcpServers = servers;
                    writeJsonAtomic(file, raw);
                    const manifest = readManifest(projectDir);
                    if (!manifest.mcpKeys.includes(action.name))
                        manifest.mcpKeys.push(action.name);
                    writeManifest(projectDir, manifest);
                    reports.push({ action, status: "done" });
                    break;
                }
                case "remove-mcp": {
                    const file = projectMcpFile(projectDir);
                    const raw = readRawJson(file);
                    const servers = raw.mcpServers ?? {};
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
                        if (fs.existsSync(target))
                            fs.rmSync(target);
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
        }
        catch (err) {
            reports.push({ action, status: "failed", message: err.message });
        }
    }
    return reports;
}
