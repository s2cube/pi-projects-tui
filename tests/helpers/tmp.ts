import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getPaths, type Paths } from "../../src/core/paths.js";

export interface TmpContext {
  root: string;
  paths: Paths;
  /** A directory to use as a project dir (created empty). */
  projectDir: string;
  cleanup: () => void;
}

/** Creates an isolated fake ~/.pi tree plus an empty project dir. */
export function makeTmpPaths(): TmpContext {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pipro-test-"));
  const piDir = path.join(root, ".pi");
  fs.mkdirSync(path.join(piDir, "agent"), { recursive: true });
  const paths = getPaths({ PIPRO_PI_DIR: piDir } as NodeJS.ProcessEnv);
  fs.mkdirSync(paths.libraryDir, { recursive: true });
  fs.mkdirSync(paths.backupsDir, { recursive: true });
  const projectDir = path.join(root, "project");
  fs.mkdirSync(projectDir, { recursive: true });
  return {
    root,
    paths,
    projectDir,
    cleanup: () => fs.rmSync(root, { recursive: true, force: true }),
  };
}

export function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2));
}

export function readJson<T = any>(file: string): T {
  return JSON.parse(fs.readFileSync(file, "utf8")) as T;
}
