import fs from "node:fs";
import path from "node:path";
import type { Paths } from "./paths.js";
import { writeJsonAtomic } from "./store.js";
import {
  PiSettingsSchema,
  ProjectSettingsSchema,
  type ProjectSettings,
  THINKING_LEVELS,
} from "./schemas.js";

export interface Prefs {
  migrateHintDismissed?: boolean;
}

/**
 * Load prefs from ~/.pi/pipro/settings.json.
 * Missing or invalid file → {} (never throws).
 */
export function loadPrefs(paths: Paths): Prefs {
  const prefsFile = path.join(paths.piproDir, "settings.json");
  if (!fs.existsSync(prefsFile)) return {};

  try {
    const raw = JSON.parse(fs.readFileSync(prefsFile, "utf8"));
    // Validate against Prefs schema (just migrateHintDismissed for now)
    if (typeof raw === "object" && raw !== null) {
      const prefs: Prefs = {};
      if (typeof raw.migrateHintDismissed === "boolean") {
        prefs.migrateHintDismissed = raw.migrateHintDismissed;
      }
      return prefs;
    }
    return {};
  } catch {
    return {};
  }
}

/**
 * Save prefs to ~/.pi/pipro/settings.json (atomic).
 */
export function savePrefs(paths: Paths, prefs: Prefs): void {
  const prefsFile = path.join(paths.piproDir, "settings.json");
  writeJsonAtomic(prefsFile, prefs);
}

/**
 * Load global defaults from ~/.pi/agent/settings.json.
 * Returns { defaultProvider?, defaultModel?, defaultThinkingLevel? }.
 * Missing file → {}. Invalid thinking level → omit that key.
 */
export function globalDefaults(paths: Paths): ProjectSettings {
  if (!fs.existsSync(paths.globalSettingsFile)) return {};

  try {
    const raw = JSON.parse(fs.readFileSync(paths.globalSettingsFile, "utf8"));
    // Parse with PiSettingsSchema (passthrough, accepts string for thinking level)
    const parsed = PiSettingsSchema.safeParse(raw);
    if (!parsed.success) return {};

    const result: ProjectSettings = {};

    // Copy over defaultProvider if present
    if (parsed.data.defaultProvider) {
      result.defaultProvider = parsed.data.defaultProvider;
    }

    // Copy over defaultModel if present
    if (parsed.data.defaultModel) {
      result.defaultModel = parsed.data.defaultModel;
    }

    // Validate and copy thinking level only if it's in THINKING_LEVELS
    if (
      parsed.data.defaultThinkingLevel &&
      THINKING_LEVELS.includes(parsed.data.defaultThinkingLevel as any)
    ) {
      result.defaultThinkingLevel = parsed.data
        .defaultThinkingLevel as ProjectSettings["defaultThinkingLevel"];
    }

    return result;
  } catch {
    return {};
  }
}
