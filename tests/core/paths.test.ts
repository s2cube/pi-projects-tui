import { describe, it, expect } from "vitest";
import os from "node:os";
import path from "node:path";
import { getPaths } from "../../src/core/paths.js";

describe("getPaths", () => {
  it("defaults everything under ~/.pi", () => {
    const p = getPaths({} as NodeJS.ProcessEnv);
    const home = os.homedir();
    expect(p.piDir).toBe(path.join(home, ".pi"));
    expect(p.piprDir).toBe(path.join(home, ".pi", "pipr"));
    expect(p.piAgentDir).toBe(path.join(home, ".pi", "agent"));
  });

  it("honors PIPR_PI_DIR override and derives all paths from it", () => {
    const p = getPaths({ PIPR_PI_DIR: "/x/.pi" } as NodeJS.ProcessEnv);
    expect(p.piDir).toBe("/x/.pi");
    expect(p.piprDir).toBe("/x/.pi/pipr");
    expect(p.catalogFile).toBe("/x/.pi/pipr/catalog.json");
    expect(p.templatesFile).toBe("/x/.pi/pipr/templates.json");
    expect(p.libraryDir).toBe("/x/.pi/pipr/library");
    expect(p.backupsDir).toBe("/x/.pi/pipr/backups");
    expect(p.piAgentDir).toBe("/x/.pi/agent");
    expect(p.globalSettingsFile).toBe("/x/.pi/agent/settings.json");
    expect(p.globalMcpFile).toBe("/x/.pi/agent/mcp.json");
  });
});
