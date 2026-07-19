import fs from "node:fs";
import { execa } from "execa";

export const MIN_PI_VERSION = "0.80.0";

export interface PiInfo {
  binPath: string;
  version: string;
}

export function versionAtLeast(version: string, min: string): boolean {
  const a = version.split(".").map((n) => parseInt(n, 10) || 0);
  const b = min.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x > y;
  }
  return true;
}

const INSTALL_HINT =
  "pi CLI not found. Install it with: npm install -g @earendil-works/pi-coding-agent";

export async function findPi(env: NodeJS.ProcessEnv = process.env): Promise<PiInfo> {
  let binPath = env.PIPR_PI_BIN;
  if (binPath) {
    if (!fs.existsSync(binPath)) throw new Error(INSTALL_HINT);
  } else {
    try {
      const { stdout } = await execa("which", ["pi"]);
      binPath = stdout.trim();
    } catch {
      throw new Error(INSTALL_HINT);
    }
  }
  const { stdout } = await execa(binPath, ["--version"], {
    env: env as Record<string, string>,
    extendEnv: true,
  });
  const version = stdout.trim().split(/\s+/).pop() ?? "0.0.0";
  return { binPath, version };
}

export interface RunPiOptions {
  env?: Record<string, string>;
  onOutput?: (line: string) => void;
}

/** Runs pi, streaming merged stdout+stderr lines. Never throws on nonzero exit. */
export async function runPi(
  pi: PiInfo,
  args: string[],
  cwd: string,
  opts: RunPiOptions = {},
): Promise<{ exitCode: number; output: string }> {
  const subprocess = execa(pi.binPath, args, {
    cwd,
    env: opts.env,
    extendEnv: true,
    all: true,
    reject: false,
  });
  let buffered = "";
  if (opts.onOutput && subprocess.all) {
    subprocess.all.on("data", (chunk: Buffer) => {
      buffered += chunk.toString();
      let idx;
      while ((idx = buffered.indexOf("\n")) >= 0) {
        opts.onOutput!(buffered.slice(0, idx));
        buffered = buffered.slice(idx + 1);
      }
    });
  }
  const result = await subprocess;
  if (opts.onOutput && buffered.trim()) opts.onOutput(buffered.trimEnd());
  return { exitCode: result.exitCode ?? 0, output: (result.all as string) ?? "" };
}
