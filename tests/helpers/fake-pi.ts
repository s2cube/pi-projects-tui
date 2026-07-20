import fs from "node:fs";
import path from "node:path";

export interface FakePi {
  binPath: string;
  logFile: string;
  /** Parsed argv arrays of every invocation, in order. */
  invocations: () => string[][];
  env: Record<string, string>;
}

/**
 * Writes an executable Node script that mimics the pi CLI subset pipro uses:
 *   --version                     → prints 0.80.10
 *   install [-l] [-a] <source>    → adds source to packages array of settings
 *   remove  [-l] [-a] <source>    → removes source from packages array
 * With -l the settings file is $PWD/.pi/settings.json; without -l it is
 * $FAKE_PI_GLOBAL_SETTINGS. Set FAKE_PI_FAIL_ON=<source> to make any
 * install/remove of that source exit 1.
 */
export function makeFakePi(dir: string, globalSettingsFile?: string): FakePi {
  fs.mkdirSync(dir, { recursive: true });
  const binPath = path.join(dir, "pi");
  const logFile = path.join(dir, "invocations.jsonl");
  const script = `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const args = process.argv.slice(2);
fs.appendFileSync(process.env.FAKE_PI_LOG, JSON.stringify(args) + "\\n");
if (args[0] === "--version") { console.log("0.80.10"); process.exit(0); }
const cmd = args[0];
if (cmd !== "install" && cmd !== "remove" && cmd !== "uninstall") {
  console.error("fake pi: unsupported command " + cmd); process.exit(2);
}
const rest = args.slice(1);
const local = rest.includes("-l") || rest.includes("--local");
const source = rest.find((a) => !a.startsWith("-"));
if (!source) { console.error("fake pi: no source"); process.exit(2); }
if (process.env.FAKE_PI_FAIL_ON === source) {
  console.error("fake pi: simulated failure for " + source); process.exit(1);
}
const file = local
  ? path.join(process.cwd(), ".pi", "settings.json")
  : process.env.FAKE_PI_GLOBAL_SETTINGS;
if (!file) { console.error("fake pi: no settings target"); process.exit(2); }
fs.mkdirSync(path.dirname(file), { recursive: true });
let settings = {};
if (fs.existsSync(file)) settings = JSON.parse(fs.readFileSync(file, "utf8"));
settings.packages = settings.packages || [];
const has = (s) => settings.packages.some((p) => (typeof p === "string" ? p : p.source) === s);
if (cmd === "install") {
  if (!has(source)) settings.packages.push(source);
  console.log("Installed " + source);
} else {
  settings.packages = settings.packages.filter((p) => (typeof p === "string" ? p : p.source) !== source);
  console.log("Removed " + source);
}
fs.writeFileSync(file, JSON.stringify(settings, null, 2));
`;
  fs.writeFileSync(binPath, script, { mode: 0o755 });
  fs.writeFileSync(logFile, "");
  const env: Record<string, string> = { FAKE_PI_LOG: logFile };
  if (globalSettingsFile) env.FAKE_PI_GLOBAL_SETTINGS = globalSettingsFile;
  return {
    binPath,
    logFile,
    env,
    invocations: () =>
      fs
        .readFileSync(logFile, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l)),
  };
}
