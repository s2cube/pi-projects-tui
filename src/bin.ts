#!/usr/bin/env node
import path from "node:path";
import React from "react";
import { render } from "ink";
import { getPaths } from "./core/paths.js";
import { findPi, versionAtLeast, MIN_PI_VERSION, type PiInfo } from "./core/pi-cli.js";
import { undoMigration } from "./core/migrate.js";
import { ConfigError } from "./core/store.js";
import { Flow } from "./tui/screens/Flow.js";
import { MigrateFlow } from "./tui/screens/MigrateFlow.js";

const VERSION = "0.2.0";

const HELP = `pipro ${VERSION} — pi project config manager

Usage:
  pipro [dir]               Set up (or update) a project's pi config
  pipro migrate             Move global pi config into per-project presets
  pipro undo                Restore the latest migration backup
  pipro --help              Show this help
  pipro --version           Show version
`;

async function main(): Promise<void> {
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

  const paths = getPaths();

  if (cmd === "undo") {
    try {
      const { restored } = undoMigration(paths);
      console.log("Restored from latest backup:");
      for (const file of restored) console.log(`  ${file}`);
    } catch (err) {
      console.error((err as Error).message);
      process.exitCode = 1;
    }
    return;
  }

  if (!process.stdin.isTTY) {
    console.error("pipro is interactive and needs a terminal (stdin is not a TTY).");
    process.exitCode = 1;
    return;
  }

  let pi: PiInfo;
  try {
    pi = await findPi();
  } catch (err) {
    console.error((err as Error).message);
    process.exitCode = 1;
    return;
  }
  if (!versionAtLeast(pi.version, MIN_PI_VERSION)) {
    console.error(
      `pipro needs pi >= ${MIN_PI_VERSION}, found ${pi.version}. Run: pi update`,
    );
    process.exitCode = 1;
    return;
  }

  const onExit = (code: number) => {
    process.exitCode = code;
    app.unmount();
  };

  const app = render(
    cmd === "migrate"
      ? React.createElement(MigrateFlow, { paths, pi, onExit })
      : React.createElement(Flow, {
          projectDir: path.resolve(process.cwd(), cmd ?? "."),
          paths,
          pi,
          onExit,
        }),
  );
  await app.waitUntilExit();
}

main().catch((err) => {
  if (err instanceof ConfigError) console.error(err.message);
  else console.error(err);
  process.exitCode = 1;
});
