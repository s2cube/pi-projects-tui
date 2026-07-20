#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import React from "react";
import { render } from "ink";
import { getPaths } from "./core/paths.js";
import { findPi, versionAtLeast, MIN_PI_VERSION } from "./core/pi-cli.js";
import { undoMigration } from "./core/migrate.js";
import { ConfigError } from "./core/store.js";
import { Flow } from "./tui/screens/Flow.js";
import { MigrateFlow } from "./tui/screens/MigrateFlow.js";
import { createRequire } from "node:module";
const VERSION = createRequire(import.meta.url)("../package.json")
    .version;
const HELP = `pipro ${VERSION} — pi project config manager

Usage:
  pipro [dir]               Set up (or update) a project's pi config
  pipro migrate             Move global pi config into per-project presets
  pipro undo                Restore the latest migration backup
  pipro --help              Show this help
  pipro --version           Show version
`;
/** Subcommands from the pre-redesign menu-driven TUI; no longer valid top-level commands. */
export const REMOVED_COMMANDS = new Set(["new", "add", "harvest", "catalog", "template"]);
/**
 * A removed command is treated as a directory target when a directory of that
 * exact name exists in `cwd` (explicit escape hatch, e.g. `pipro ./harvest`).
 * Otherwise it's almost certainly someone reaching for the old subcommand —
 * return a one-line migration note instead of silently creating a directory.
 */
export function removedCommandMessage(cmd, cwd) {
    if (!REMOVED_COMMANDS.has(cmd))
        return null;
    if (fs.existsSync(path.resolve(cwd, cmd)))
        return null;
    return `\`${cmd}\` is no longer a command — running \`pipro\` in a project now offers it automatically. Did you mean plain \`pipro\`?`;
}
async function main() {
    const argv = process.argv.slice(2);
    const cmd = argv[0];
    if (cmd === "--help" || cmd === "-h" || cmd === "help") {
        process.stdout.write(HELP);
        return;
    }
    if (cmd === "--version" || cmd === "-v") {
        console.log(`pipro ${VERSION}`);
        return;
    }
    if (cmd?.startsWith("-")) {
        console.error(`Unknown command: ${cmd}\n`);
        process.stdout.write(HELP);
        process.exitCode = 2;
        return;
    }
    if (cmd) {
        const notice = removedCommandMessage(cmd, process.cwd());
        if (notice) {
            console.error(notice);
            process.exitCode = 2;
            return;
        }
    }
    const paths = getPaths();
    if (cmd === "undo") {
        try {
            const { restored } = undoMigration(paths);
            console.log("Restored from latest backup:");
            for (const file of restored)
                console.log(`  ${file}`);
        }
        catch (err) {
            console.error(err.message);
            process.exitCode = 1;
        }
        return;
    }
    if (!process.stdin.isTTY) {
        console.error("pipro is interactive and needs a terminal (stdin is not a TTY).");
        process.exitCode = 1;
        return;
    }
    let pi;
    try {
        pi = await findPi();
    }
    catch (err) {
        console.error(err.message);
        process.exitCode = 1;
        return;
    }
    if (!versionAtLeast(pi.version, MIN_PI_VERSION)) {
        console.error(`pipro needs pi >= ${MIN_PI_VERSION}, found ${pi.version}. Run: pi update`);
        process.exitCode = 1;
        return;
    }
    const onExit = (code) => {
        process.exitCode = code;
        app.unmount();
    };
    const app = render(cmd === "migrate"
        ? React.createElement(MigrateFlow, { paths, pi, onExit })
        : React.createElement(Flow, {
            projectDir: path.resolve(process.cwd(), cmd ?? "."),
            paths,
            pi,
            onExit,
        }));
    await app.waitUntilExit();
}
// Only auto-run when this module is the process entry point (not when imported by tests).
// Compare via pathToFileURL rather than a raw `file://` template — a plain
// template mishandles spaces and other characters that need URL-encoding in
// the path (e.g. an install under "/opt/my app/dist/bin.js"), silently
// failing the entry-point check and turning the CLI into a no-op. Also
// realpath argv[1] before comparing: Node resolves symlinks when computing
// import.meta.url for the entry module, so an unresolved argv[1] (e.g. under
// macOS's /tmp -> /private/tmp, or any symlinked install path) would mismatch
// otherwise.
function isEntryPoint() {
    if (!process.argv[1])
        return false;
    let resolved = process.argv[1];
    try {
        resolved = fs.realpathSync(process.argv[1]);
    }
    catch {
        // argv[1] not resolvable (unlikely for the running script) — fall back
        // to the unresolved path rather than failing closed.
    }
    return import.meta.url === pathToFileURL(resolved).href;
}
if (isEntryPoint()) {
    main().catch((err) => {
        if (err instanceof ConfigError)
            console.error(err.message);
        else
            console.error(err);
        process.exitCode = 1;
    });
}
