import { describe, it, expect } from "vitest";
import os from "node:os";
import path from "node:path";
import { getPaths } from "../../src/core/paths.js";

describe("getPaths", () => {
  it("defaults everything under ~/.pi", () => {
    const p = getPaths({} as NodeJS.ProcessEnv);
    const home = os.homedir();
    expect(p.piDir).toBe(path.join(home, ".pi"));
    expect(p.piproDir).toBe(path.join(home, ".pi", "pipro"));
    expect(p.piAgentDir).toBe(path.join(home, ".pi", "agent"));
  });

  it("honors PIPRO_PI_DIR override and derives all paths from it", () => {
    const p = getPaths({ PIPRO_PI_DIR: "/x/.pi" } as NodeJS.ProcessEnv);
    expect(p.piDir).toBe("/x/.pi");
    expect(p.piproDir).toBe("/x/.pi/pipro");
    expect(p.catalogFile).toBe("/x/.pi/pipro/catalog.json");
    expect(p.templatesFile).toBe("/x/.pi/pipro/templates.json");
    expect(p.libraryDir).toBe("/x/.pi/pipro/library");
    expect(p.backupsDir).toBe("/x/.pi/pipro/backups");
    expect(p.piAgentDir).toBe("/x/.pi/agent");
    expect(p.globalSettingsFile).toBe("/x/.pi/agent/settings.json");
    expect(p.globalMcpFile).toBe("/x/.pi/agent/mcp.json");
  });
});
