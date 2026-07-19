import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { findPi, runPi, versionAtLeast, MIN_PI_VERSION } from "../../src/core/pi-cli.js";
import { makeFakePi } from "../helpers/fake-pi.js";
import { makeTmpPaths, type TmpContext, readJson } from "../helpers/tmp.js";

let ctx: TmpContext;
beforeEach(() => (ctx = makeTmpPaths()));
afterEach(() => ctx.cleanup());

describe("versionAtLeast", () => {
  it("compares numerically per segment", () => {
    expect(versionAtLeast("0.80.10", "0.80.0")).toBe(true);
    expect(versionAtLeast("0.80.0", "0.80.0")).toBe(true);
    expect(versionAtLeast("0.9.0", "0.80.0")).toBe(false);
    expect(versionAtLeast("1.0.0", "0.80.0")).toBe(true);
  });
});

describe("findPi", () => {
  it("uses PIPR_PI_BIN override and reads version", async () => {
    const fake = makeFakePi(path.join(ctx.root, "bin"));
    const pi = await findPi({ PIPR_PI_BIN: fake.binPath, ...fake.env } as NodeJS.ProcessEnv);
    expect(pi.binPath).toBe(fake.binPath);
    expect(pi.version).toBe("0.80.10");
    expect(versionAtLeast(pi.version, MIN_PI_VERSION)).toBe(true);
  });

  it("throws with an install hint when pi is missing", async () => {
    await expect(
      findPi({ PIPR_PI_BIN: path.join(ctx.root, "nope") } as NodeJS.ProcessEnv),
    ).rejects.toThrow(/install -g @earendil-works\/pi-coding-agent/);
  });
});

describe("runPi", () => {
  it("streams output lines and mutates local settings via fake shim", async () => {
    const fake = makeFakePi(path.join(ctx.root, "bin"));
    const pi = { binPath: fake.binPath, version: "0.80.10" };
    const lines: string[] = [];
    const res = await runPi(pi, ["install", "-l", "-a", "npm:foo"], ctx.projectDir, {
      env: fake.env,
      onOutput: (l) => lines.push(l),
    });
    expect(res.exitCode).toBe(0);
    expect(lines.join("\n")).toMatch(/Installed npm:foo/);
    const settings = readJson(path.join(ctx.projectDir, ".pi", "settings.json"));
    expect(settings.packages).toEqual(["npm:foo"]);
    expect(fake.invocations()).toEqual([["install", "-l", "-a", "npm:foo"]]);
  });

  it("reports nonzero exit without throwing", async () => {
    const fake = makeFakePi(path.join(ctx.root, "bin"));
    const pi = { binPath: fake.binPath, version: "0.80.10" };
    const res = await runPi(pi, ["install", "-l", "-a", "npm:bad"], ctx.projectDir, {
      env: { ...fake.env, FAKE_PI_FAIL_ON: "npm:bad" },
    });
    expect(res.exitCode).toBe(1);
    expect(res.output).toMatch(/simulated failure/);
    expect(fs.existsSync(path.join(ctx.projectDir, ".pi", "settings.json"))).toBe(false);
  });
});
