import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { REMOVED_COMMANDS, removedCommandMessage } from "../src/bin.js";

let dirs: string[] = [];
function tmpCwd(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pipro-bin-test-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("REMOVED_COMMANDS", () => {
  it("lists exactly the pre-redesign subcommands that are no longer valid", () => {
    expect([...REMOVED_COMMANDS].sort()).toEqual(["add", "catalog", "harvest", "new", "template"]);
  });
});

describe("removedCommandMessage", () => {
  it("returns a one-line migration note for a removed command with no matching directory", () => {
    const cwd = tmpCwd();
    const msg = removedCommandMessage("harvest", cwd);
    expect(msg).toBeTruthy();
    expect(msg).toContain("`harvest` is no longer a command");
    expect(msg).toContain("pipro");
  });

  it("returns a note for every removed command", () => {
    const cwd = tmpCwd();
    for (const cmd of REMOVED_COMMANDS) {
      expect(removedCommandMessage(cmd, cwd)).toContain(`\`${cmd}\` is no longer a command`);
    }
  });

  it("returns null (explicit escape hatch) when a directory with that exact name exists", () => {
    const cwd = tmpCwd();
    fs.mkdirSync(path.join(cwd, "harvest"));
    expect(removedCommandMessage("harvest", cwd)).toBeNull();
  });

  it("returns null for commands that were never removed", () => {
    const cwd = tmpCwd();
    expect(removedCommandMessage("migrate", cwd)).toBeNull();
    expect(removedCommandMessage("undo", cwd)).toBeNull();
    expect(removedCommandMessage("my-project", cwd)).toBeNull();
  });
});
