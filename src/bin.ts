#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { render } from "ink";
import { getPaths } from "./core/paths.js";
import { findPi, versionAtLeast, MIN_PI_VERSION, type PiInfo } from "./core/pi-cli.js";
import { undoMigration } from "./core/migrate.js";
import { ConfigError } from "./core/store.js";
import { FirstRun } from "./tui/screens/FirstRun.js";
import { Home } from "./tui/screens/Home.js";
import { Wizard } from "./tui/screens/Wizard.js";
import { CatalogScreen } from "./tui/screens/Catalog.js";
import { TemplatesScreen } from "./tui/screens/Templates.js";
import { HarvestScreen } from "./tui/screens/Harvest.js";
import { MigrateScreen } from "./tui/screens/Migrate.js";

const VERSION = "0.1.0";

const HELP = `pipro ${VERSION} — pi project config manager

Usage:
  pipro                     Open the home menu
  pipro new <dir>           Create a project dir with a .pi config
  pipro add                 Add/remove things in the current project
  pipro harvest             Save project-born extensions/skills to your catalog
  pipro catalog             Browse and edit your catalog
  pipro template            Manage templates
  pipro migrate             Move global pi config to per-project templates
  pipro migrate --undo      Restore the latest migration backup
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

  const paths = getPaths();
  const cwd = process.cwd();

  if (cmd === "migrate" && argv.includes("--undo")) {
    const { restored } = undoMigration(paths);
    console.log("Restored from latest backup:");
    for (const file of restored) console.log(`  ${file}`);
    return;
  }

  const known = [undefined, "new", "add", "harvest", "catalog", "template", "migrate"];
  if (!known.includes(cmd)) {
    console.error(`Unknown command: ${cmd}\n`);
    process.stdout.write(HELP);
    process.exitCode = 2;
    return;
  }
  if (cmd === "new" && !argv[1]) {
    console.error("Usage: pipro new <dir>");
    process.exitCode = 2;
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

  fs.mkdirSync(paths.piproDir, { recursive: true });
  const needsFirstRun = !fs.existsSync(paths.catalogFile);

  const app = render(
    React.createElement(App, {
      cmd,
      argv,
      paths,
      pi,
      cwd,
      needsFirstRun,
      onQuit: () => app.unmount(),
    }),
  );
  await app.waitUntilExit();
}

function App({
  cmd,
  argv,
  paths,
  pi,
  cwd,
  needsFirstRun,
  onQuit,
}: {
  cmd: string | undefined;
  argv: string[];
  paths: ReturnType<typeof getPaths>;
  pi: PiInfo;
  cwd: string;
  needsFirstRun: boolean;
  onQuit: () => void;
}) {
  const [seeded, setSeeded] = React.useState(!needsFirstRun);
  if (!seeded) {
    return React.createElement(FirstRun, { paths, onDone: () => setSeeded(true) });
  }
  switch (cmd) {
    case "new":
      return React.createElement(Wizard, {
        mode: "new",
        projectDir: path.resolve(cwd, argv[1]),
        paths,
        pi,
        onExit: onQuit,
      });
    case "add":
      return React.createElement(Wizard, {
        mode: "add",
        projectDir: cwd,
        paths,
        pi,
        onExit: onQuit,
      });
    case "harvest":
      return React.createElement(HarvestScreen, { paths, projectDir: cwd, onExit: onQuit });
    case "catalog":
      return React.createElement(CatalogScreen, { paths, onExit: onQuit });
    case "template":
      return React.createElement(TemplatesScreen, { paths, projectDir: cwd, onExit: onQuit });
    case "migrate":
      return React.createElement(MigrateScreen, { paths, pi, onExit: onQuit });
    default:
      return React.createElement(Home, { paths, pi, cwd, onQuit });
  }
}

main().catch((err) => {
  if (err instanceof ConfigError) console.error(err.message);
  else console.error(err);
  process.exitCode = 1;
});
