import React, { useEffect, useMemo, useRef, useState } from "react";
import { Box, Text, useInput } from "ink";
import fs from "node:fs";
import path from "node:path";
import type { Paths } from "../../core/paths.js";
import type { PiInfo } from "../../core/pi-cli.js";
import { seedCandidates, applySeed, slugForSource, guessCategories } from "../../core/seed.js";
import {
  findHarvestCandidates,
  harvestCandidate,
  type HarvestCandidate,
} from "../../core/harvest.js";
import {
  loadCatalog,
  saveCatalog,
  upsertEntry,
  removeEntry,
  loadTemplates,
  saveTemplates,
  upsertTemplate,
  removeTemplate,
} from "../../core/store.js";
import {
  matchProjectToCatalog,
  computePlan,
  describeAction,
  type PlanAction,
} from "../../core/plan.js";
import { applyPlan, type ApplyReport } from "../../core/apply.js";
import { readProjectState } from "../../core/project.js";
import { loadPrefs, savePrefs, globalDefaults } from "../../core/prefs.js";
import { searchPiPackages, type NpmSearchResult } from "../../core/npm-search.js";
import { McpFileSchema, PiSettingsSchema } from "../../core/schemas.js";
import type { Catalog, CatalogEntry, ProjectSettings, Template, Templates } from "../../core/schemas.js";
import { StepHeader, StepDone, ReceiptLine, Gutter } from "../components/steps.js";
import { InlineField } from "../components/InlineField.js";
import { ConfirmLine } from "../components/ConfirmLine.js";
import { PlanLines } from "../components/PlanLines.js";
import { Picker, type PickerEntry } from "../components/Picker.js";
import { Menu } from "../components/Menu.js";
import { SettingsForm } from "./SettingsForm.js";

function suggestId(relPath: string): string {
  const base = path.basename(relPath).replace(/\.(ts|js|md|json)$/, "");
  return (
    base
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^[-.]+|[-.]+$/g, "") || "asset"
  );
}

function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^[-.]+|[-.]+$/g, "") || "asset"
  );
}

type Step =
  | { name: "import"; seeds: CatalogEntry[] }
  | { name: "harvest"; candidates: HarvestCandidate[]; index: number; freshIds: string[] }
  | { name: "harvest-name"; candidates: HarvestCandidate[]; index: number; freshIds: string[] }
  | { name: "preset"; templates: Template[]; freshIds: string[] }
  | { name: "preset-delete"; templates: Template[]; id: string; freshIds: string[] }
  | { name: "picker"; checked: string[]; presetSettings?: ProjectSettings }
  | { name: "addnew-menu"; checked: string[] }
  | { name: "addnew-npm-query"; checked: string[] }
  | { name: "addnew-npm-results"; checked: string[]; results: NpmSearchResult[] }
  | { name: "addnew-npm-message"; checked: string[]; message: string; tone: "empty" | "error" }
  | { name: "addnew-manual"; checked: string[] }
  | { name: "defaults"; checked: string[]; presetSettings?: ProjectSettings }
  | { name: "defaults-edit"; checked: string[]; presetSettings?: ProjectSettings }
  | { name: "review"; checked: string[]; settings: ProjectSettings; plan: PlanAction[] }
  | {
      name: "review-save-name";
      checked: string[];
      settings: ProjectSettings;
      plan: PlanAction[];
    }
  | { name: "applying"; plan: PlanAction[]; checked: string[]; settings: ProjectSettings }
  | { name: "save-offer"; reports: ApplyReport[]; checked: string[]; settings: ProjectSettings }
  | {
      name: "save-offer-name";
      reports: ApplyReport[];
      checked: string[];
      settings: ProjectSettings;
    }
  | { name: "receipt"; reports: ApplyReport[] }
  | { name: "nothing" }
  | { name: "aborted" };

/** Renders children, then exits the app on the next tick so the final frame stays visible. */
function ExitSoon({ children, onExit }: { children: React.ReactNode; onExit: () => void }) {
  useEffect(() => {
    const t = setTimeout(onExit, 50);
    return () => clearTimeout(t);
  }, [onExit]);
  return <Box flexDirection="column">{children}</Box>;
}

function loadGlobalPackageSources(paths: Paths): Set<string> {
  try {
    if (!fs.existsSync(paths.globalSettingsFile)) return new Set();
    const raw = JSON.parse(fs.readFileSync(paths.globalSettingsFile, "utf8"));
    const parsed = PiSettingsSchema.safeParse(raw);
    if (!parsed.success) return new Set();
    return new Set(parsed.data.packages.map((p) => (typeof p === "string" ? p : p.source)));
  } catch {
    return new Set();
  }
}

function loadGlobalMcpKeys(paths: Paths): Set<string> {
  try {
    if (!fs.existsSync(paths.globalMcpFile)) return new Set();
    const raw = JSON.parse(fs.readFileSync(paths.globalMcpFile, "utf8"));
    const parsed = McpFileSchema.safeParse(raw);
    if (!parsed.success) return new Set();
    return new Set(Object.keys(parsed.data.mcpServers).map((k) => k.toLowerCase()));
  } catch {
    return new Set();
  }
}

function hasGlobalPackages(paths: Paths): boolean {
  try {
    if (!fs.existsSync(paths.globalSettingsFile)) return false;
    const raw = JSON.parse(fs.readFileSync(paths.globalSettingsFile, "utf8"));
    const parsed = PiSettingsSchema.safeParse(raw);
    return !!parsed.success && parsed.data.packages.length > 0;
  } catch {
    return false;
  }
}

/** Counts only backup *directories* (each migration's timestamped folder) — aligns
 * with core/migrate.ts's undoMigration, which filters the same way. A stray file
 * dropped in backups/ (not a pipro-created backup) must not suppress the tip. */
function backupsEmpty(paths: Paths): boolean {
  try {
    if (!fs.existsSync(paths.backupsDir)) return true;
    return (
      fs
        .readdirSync(paths.backupsDir)
        .filter((n) => fs.statSync(path.join(paths.backupsDir, n)).isDirectory()).length === 0
    );
  } catch {
    return true;
  }
}

function Receipt({
  reports,
  projectDir,
  paths,
  onExit,
}: {
  reports: ApplyReport[];
  projectDir: string;
  paths: Paths;
  onExit: (code: number) => void;
}) {
  const failed = reports.some((r) => r.status === "failed");
  const [showTip, setShowTip] = useState(
    () => !failed && !loadPrefs(paths).migrateHintDismissed && backupsEmpty(paths) && hasGlobalPackages(paths),
  );
  // Guards onExit against a double-fire from a keypress racing the auto-exit
  // timer (or two keypresses landing in the same tick).
  const exitedRef = useRef(false);

  function exitOnce(code: number) {
    if (exitedRef.current) return;
    exitedRef.current = true;
    onExit(code);
  }

  useInput((input) => {
    if (input === "x" && showTip) {
      savePrefs(paths, { ...loadPrefs(paths), migrateHintDismissed: true });
      setShowTip(false);
      // Chosen behavior: 'x' persists the dismissal and exits immediately
      // (rather than requiring a second keypress) — the tip's job is done.
      exitOnce(failed ? 1 : 0);
      return;
    }
    exitOnce(failed ? 1 : 0);
  });

  useEffect(() => {
    // While the tip is showing, do NOT auto-exit — the whole point of the tip
    // is to give the user a chance to read and dismiss it. Only exit on a
    // keypress in that case (handled by useInput above). Otherwise, keep the
    // short auto-exit timer so the receipt behaves like the rest of the flow.
    if (showTip) return;
    const t = setTimeout(() => exitOnce(failed ? 1 : 0), 50);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showTip]);

  return (
    <Box flexDirection="column">
      <StepHeader title="receipt" />
      {reports.map((r, i) => (
        <ReceiptLine key={i} status={r.status} label={describeAction(r.action)} message={r.message} />
      ))}
      <Text>
        {failed
          ? "Some steps failed — re-run to retry."
          : `${projectDir} ready — run \`pi\` inside it.`}
      </Text>
      {showTip ? (
        <Gutter>
          <Text dimColor>
            Tip: you still have packages in your global pi config — run{" "}
            <Text bold>pipro migrate</Text> to move them into your collection. (x dismiss)
          </Text>
        </Gutter>
      ) : null}
    </Box>
  );
}

/** Case-error line for npm search: no results, or a fetch/registry failure. */
function AddNewMessage({
  message,
  tone,
  onContinue,
}: {
  message: string;
  tone: "empty" | "error";
  onContinue: () => void;
}) {
  useInput(() => onContinue());
  return (
    <Gutter>
      <Text color={tone === "error" ? "red" : undefined} dimColor={tone === "empty"}>
        {message}
      </Text>
    </Gutter>
  );
}

/** Manual MCP add field that shows a parse error inline and stays put (rather
 * than bouncing back to the picker) so the user can fix their input. */
function AddManualMcp({
  onSubmit,
  onCancel,
}: {
  /** Returns true on success (caller has already advanced the step). */
  onSubmit: (value: string) => boolean;
  onCancel: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  return (
    <Box flexDirection="column">
      <InlineField
        label="mcpServers JSON, or '<key> <command> [args…]'"
        onSubmit={(value) => {
          const ok = onSubmit(value);
          setError(
            ok ? null : "Couldn't parse that — paste an mcpServers JSON object or `key command args`.",
          );
        }}
        onCancel={onCancel}
      />
      {error ? (
        <Gutter>
          <Text color="red">{error}</Text>
        </Gutter>
      ) : null}
    </Box>
  );
}

function stepTitle(name: Step["name"]): string {
  switch (name) {
    case "import":
      return "import";
    case "harvest":
    case "harvest-name":
      return "harvest";
    case "preset":
    case "preset-delete":
      return "preset";
    case "picker":
      return "picker";
    case "addnew-menu":
    case "addnew-npm-query":
    case "addnew-npm-results":
    case "addnew-npm-message":
    case "addnew-manual":
      return "add new";
    case "defaults":
    case "defaults-edit":
      return "defaults";
    case "review":
    case "review-save-name":
      return "review";
    case "applying":
      return "applying";
    case "save-offer":
    case "save-offer-name":
      return "save preset";
    default:
      return name;
  }
}

export function Flow({
  projectDir,
  paths,
  pi,
  env,
  fetchFn,
  onExit,
}: {
  projectDir: string;
  paths: Paths;
  pi: PiInfo;
  env?: Record<string, string>;
  /** Injectable fetch for npm search, defaulting to global fetch. */
  fetchFn?: typeof fetch;
  onExit: (code: number) => void;
}) {
  const [catalog, setCatalog] = useState<Catalog>(() => loadCatalog(paths));
  const [templates, setTemplates] = useState<Templates>(() => loadTemplates(paths));
  const [outputLines, setOutputLines] = useState<string[]>([]);
  const [history, setHistory] = useState<Array<{ label: string; value: string }>>([]);
  const checkedRef = useRef<string[]>([]);

  function pushHistory(label: string, value: string) {
    setHistory((h) => [...h, { label, value }]);
  }

  function goToPicker(checked: string[], presetSettings?: ProjectSettings) {
    checkedRef.current = checked;
    setStep({ name: "picker", checked, presetSettings });
  }

  function nextAfterHarvest(cat: Catalog, freshIds: string[]): Step {
    const state = readProjectState(projectDir);
    const match = matchProjectToCatalog(cat, state);
    if (templates.templates.length > 0 && match.checkedIds.length === 0) {
      return { name: "preset", templates: templates.templates, freshIds };
    }
    const checked = [...new Set([...match.checkedIds, ...freshIds])];
    checkedRef.current = checked;
    return { name: "picker", checked };
  }

  function nextAfterImport(cat: Catalog): Step {
    const candidates = findHarvestCandidates(projectDir);
    if (candidates.length > 0) return { name: "harvest", candidates, index: 0, freshIds: [] };
    return nextAfterHarvest(cat, []);
  }

  function afterHarvestCandidate(
    candidates: HarvestCandidate[],
    index: number,
    freshIds: string[],
    cat: Catalog,
  ) {
    const nextIndex = index + 1;
    if (nextIndex < candidates.length) {
      setStep({ name: "harvest", candidates, index: nextIndex, freshIds });
    } else {
      setStep(nextAfterHarvest(cat, freshIds));
    }
  }

  function goToReview(checked: string[], settings: ProjectSettings) {
    const state = readProjectState(projectDir);
    const plan = computePlan(catalog, state, { entryIds: checked, settings }, paths);
    if (plan.length === 0) {
      setStep({ name: "nothing" });
      return;
    }
    setStep({ name: "review", checked, settings, plan });
  }

  const [step, setStep] = useState<Step>(() => {
    if (!fs.existsSync(paths.catalogFile)) {
      return { name: "import", seeds: seedCandidates(paths, catalog) };
    }
    return nextAfterImport(catalog);
  });

  useEffect(() => {
    if (step.name !== "applying") return;
    let cancelled = false;
    (async () => {
      const reports = await applyPlan({
        projectDir,
        plan: step.plan,
        paths,
        pi,
        env,
        onOutput: (line) => setOutputLines((prev) => [...prev.slice(-9), line]),
      });
      if (cancelled) return;
      const failed = reports.some((r) => r.status === "failed");
      const matchesExistingPreset = loadTemplates(paths).templates.some(
        (t) =>
          t.entries.length === step.checked.length &&
          new Set(t.entries).size === new Set([...t.entries, ...step.checked]).size,
      );
      if (!failed && step.checked.length > 0 && !matchesExistingPreset)
        setStep({ name: "save-offer", reports, checked: step.checked, settings: step.settings });
      else setStep({ name: "receipt", reports });
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step.name === "applying" ? step : null]);

  // Global pi config isn't touched by this flow (only `pipro migrate` does),
  // so these only need to be read once per mount rather than on every render.
  const globalPackageSources = useMemo(() => loadGlobalPackageSources(paths), [paths]);
  const globalMcpKeys = useMemo(() => loadGlobalMcpKeys(paths), [paths]);
  const pickerItems: PickerEntry[] = catalog.entries.map((e) => ({
    id: e.id,
    name: e.name,
    description: e.description,
    categories: e.categories,
    favourite: e.favourite,
    kind: e.type,
    tag:
      e.type === "package" && e.source && globalPackageSources.has(e.source)
        ? "global"
        : e.type === "mcp" && globalMcpKeys.has(e.id.toLowerCase())
          ? "global"
          : e.type === "asset"
            ? "yours"
            : undefined,
  }));

  // "receipt", "nothing" and "aborted" are self-contained terminal renders.
  if (step.name === "receipt") {
    return <Receipt reports={step.reports} projectDir={projectDir} paths={paths} onExit={onExit} />;
  }
  if (step.name === "nothing") {
    return (
      <ExitSoon onExit={() => onExit(0)}>
        <Text>Nothing to change.</Text>
      </ExitSoon>
    );
  }
  if (step.name === "aborted") {
    return (
      <ExitSoon onExit={() => onExit(0)}>
        <Text>Cancelled — nothing changed.</Text>
      </ExitSoon>
    );
  }

  // Every other step collapses to a ◇ history line once answered; the header
  // renders once at the top, the running history beneath it, and whatever
  // step is currently active beneath that.
  let content: React.ReactNode;

  switch (step.name) {
    case "import": {
      const seeds = step.seeds;
      content = (
        <>
          <Gutter>
            <Text>
              Found {seeds.length} item{seeds.length === 1 ? "" : "s"} in your global pi config.
            </Text>
          </Gutter>
          {seeds.map((s) => (
            <Gutter key={s.id}>
              <Text dimColor>
                {s.name} ({s.type})
              </Text>
            </Gutter>
          ))}
          <ConfirmLine
            label={`Import ${seeds.length} item${seeds.length === 1 ? "" : "s"} into your collection?`}
            onYes={() => {
              const next = applySeed(paths, catalog, seeds);
              setCatalog(next);
              pushHistory("import", `imported ${seeds.length} item${seeds.length === 1 ? "" : "s"}`);
              setStep(nextAfterImport(next));
            }}
            onNo={() => {
              saveCatalog(paths, { entries: [] });
              setCatalog({ entries: [] });
              pushHistory("import", "skipped");
              setStep(nextAfterImport({ entries: [] }));
            }}
            onEscape={() => setStep({ name: "aborted" })}
          />
        </>
      );
      break;
    }

    case "harvest": {
      const candidate = step.candidates[step.index];
      content = (
        <ConfirmLine
          label={`You created ${candidate.relPath} here. Save it to your collection?`}
          onYes={() =>
            setStep({
              name: "harvest-name",
              candidates: step.candidates,
              index: step.index,
              freshIds: step.freshIds,
            })
          }
          onNo={() => afterHarvestCandidate(step.candidates, step.index, step.freshIds, catalog)}
        />
      );
      break;
    }

    case "harvest-name": {
      const candidate = step.candidates[step.index];
      content = (
        <InlineField
          label="name"
          initial={suggestId(candidate.relPath)}
          onSubmit={(value) => {
            const name = value.trim() || suggestId(candidate.relPath);
            const id = slug(name);
            const { catalog: next, entry } = harvestCandidate(
              projectDir,
              candidate,
              { id, name, description: "", categories: [candidate.resourceDir], favourite: false },
              paths,
              catalog,
            );
            saveCatalog(paths, next);
            setCatalog(next);
            pushHistory("harvest", `saved ${name}`);
            afterHarvestCandidate(step.candidates, step.index, [...step.freshIds, entry.id], next);
          }}
          onCancel={() => afterHarvestCandidate(step.candidates, step.index, step.freshIds, catalog)}
        />
      );
      break;
    }

    case "preset": {
      const items = [
        { id: "__fresh__", label: "fresh pick", description: "pick everything by hand" },
        ...step.templates.map((t) => ({
          id: t.id,
          label: t.name,
          description: t.description || `${t.entries.length} entries`,
        })),
      ];
      content = (
        <Menu
          title="Start from a preset?"
          items={items}
          onSelect={(id) => {
            if (id === "__fresh__") {
              const state = readProjectState(projectDir);
              const match = matchProjectToCatalog(catalog, state);
              pushHistory("preset", "fresh pick");
              goToPicker([...new Set([...match.checkedIds, ...step.freshIds])]);
              return;
            }
            const preset = step.templates.find((t) => t.id === id)!;
            pushHistory("preset", preset.name);
            goToPicker([...new Set([...preset.entries, ...step.freshIds])], preset.settings);
          }}
          onCancel={() => setStep({ name: "aborted" })}
          onDelete={(id) =>
            setStep({ name: "preset-delete", templates: step.templates, id, freshIds: step.freshIds })
          }
        />
      );
      break;
    }

    case "preset-delete": {
      const t = step.templates.find((x) => x.id === step.id);
      content = (
        <ConfirmLine
          label={`Delete preset "${t?.name ?? step.id}"?`}
          onYes={() => {
            const nextTemplates = removeTemplate(templates, step.id);
            saveTemplates(paths, nextTemplates);
            setTemplates(nextTemplates);
            setStep({ name: "preset", templates: nextTemplates.templates, freshIds: step.freshIds });
          }}
          onNo={() => setStep({ name: "preset", templates: step.templates, freshIds: step.freshIds })}
        />
      );
      break;
    }

    case "picker": {
      content = (
        <Picker
          title=""
          items={pickerItems}
          initialChecked={step.checked}
          onChange={(ids) => (checkedRef.current = ids)}
          onSubmit={(ids) => {
            pushHistory("picks", `${ids.length} selected`);
            setStep({ name: "defaults", checked: ids, presetSettings: step.presetSettings });
          }}
          onCancel={() => setStep({ name: "aborted" })}
          onToggleFavourite={(id) => {
            const entry = catalog.entries.find((e) => e.id === id);
            if (!entry) return;
            const next = upsertEntry(catalog, { ...entry, favourite: !entry.favourite });
            saveCatalog(paths, next);
            setCatalog(next);
          }}
          onEditEntry={(id, v) => {
            const entry = catalog.entries.find((e) => e.id === id);
            if (!entry) return;
            const next = upsertEntry(catalog, { ...entry, name: v.name, description: v.description });
            saveCatalog(paths, next);
            setCatalog(next);
          }}
          onRemoveEntry={(id) => {
            const next = removeEntry(catalog, id);
            saveCatalog(paths, next);
            setCatalog(next);
          }}
          onAddNew={() => setStep({ name: "addnew-menu", checked: checkedRef.current })}
        />
      );
      break;
    }

    case "addnew-menu": {
      content = (
        <Menu
          title="Add something new"
          items={[
            { id: "npm", label: "search npm" },
            { id: "manual", label: "manual MCP server" },
            { id: "__back__", label: "back" },
          ]}
          onSelect={(id) => {
            if (id === "npm") setStep({ name: "addnew-npm-query", checked: step.checked });
            else if (id === "manual") setStep({ name: "addnew-manual", checked: step.checked });
            else goToPicker(step.checked);
          }}
          onCancel={() => goToPicker(step.checked)}
        />
      );
      break;
    }

    case "addnew-npm-query": {
      content = (
        <InlineField
          label="search npm"
          onSubmit={async (q) => {
            try {
              const results = await searchPiPackages(q, fetchFn);
              if (results.length === 0) {
                setStep({
                  name: "addnew-npm-message",
                  checked: step.checked,
                  message: `No packages found for '${q}'.`,
                  tone: "empty",
                });
                return;
              }
              setStep({ name: "addnew-npm-results", checked: step.checked, results });
            } catch (err) {
              setStep({
                name: "addnew-npm-message",
                checked: step.checked,
                message: (err as Error).message,
                tone: "error",
              });
            }
          }}
          onCancel={() => goToPicker(step.checked)}
        />
      );
      break;
    }

    case "addnew-npm-message": {
      content = (
        <AddNewMessage
          message={step.message}
          tone={step.tone}
          onContinue={() => setStep({ name: "addnew-menu", checked: step.checked })}
        />
      );
      break;
    }

    case "addnew-npm-results": {
      content = (
        <Menu
          title="Results"
          items={step.results.map((r) => ({ id: r.name, label: r.name, description: r.description }))}
          onSelect={(name) => {
            const pkg = step.results.find((r) => r.name === name);
            if (!pkg) return goToPicker(step.checked);
            const id = slugForSource(`npm:${pkg.name}`);
            const entry: CatalogEntry = {
              id,
              type: "package",
              name: pkg.name,
              description: pkg.description,
              categories: guessCategories(pkg.name),
              favourite: false,
              source: `npm:${pkg.name}`,
            };
            const next = upsertEntry(catalog, entry);
            saveCatalog(paths, next);
            setCatalog(next);
            goToPicker([...new Set([...step.checked, id])]);
          }}
          onCancel={() => setStep({ name: "addnew-menu", checked: step.checked })}
        />
      );
      break;
    }

    case "addnew-manual": {
      content = (
        <AddManualMcp
          onSubmit={(value) => {
            const trimmed = value.trim();
            if (!trimmed) {
              goToPicker(step.checked);
              return true;
            }
            try {
              let next = catalog;
              const newIds: string[] = [];
              if (trimmed.startsWith("{")) {
                const parsed = McpFileSchema.parse(JSON.parse(trimmed));
                const entries = Object.entries(parsed.mcpServers);
                if (entries.length === 0) throw new Error("no mcpServers entries");
                for (const [key, config] of entries) {
                  const id = key.toLowerCase();
                  next = upsertEntry(next, {
                    id,
                    type: "mcp",
                    name: key,
                    description: "",
                    categories: guessCategories(key),
                    favourite: false,
                    mcp: config,
                  });
                  newIds.push(id);
                }
              } else {
                const [key, command, ...args] = trimmed.split(/\s+/);
                if (!key || !command) throw new Error("expected '<key> <command> [args…]'");
                const id = key.toLowerCase();
                next = upsertEntry(next, {
                  id,
                  type: "mcp",
                  name: key,
                  description: "",
                  categories: guessCategories(key),
                  favourite: false,
                  mcp: { command, args },
                });
                newIds.push(id);
              }
              saveCatalog(paths, next);
              setCatalog(next);
              goToPicker([...new Set([...step.checked, ...newIds])]);
              return true;
            } catch {
              return false;
            }
          }}
          onCancel={() => goToPicker(step.checked)}
        />
      );
      break;
    }

    case "defaults": {
      const gd = globalDefaults(paths);
      const has = gd.defaultProvider || gd.defaultModel || gd.defaultThinkingLevel;
      const label = has
        ? `Model defaults · keep global (${gd.defaultProvider ?? "-"} / ${gd.defaultModel ?? "-"} / ${gd.defaultThinkingLevel ?? "-"})`
        : "Model defaults · keep global (none set)";
      const openEdit = () =>
        setStep({ name: "defaults-edit", checked: step.checked, presetSettings: step.presetSettings });
      content = (
        <ConfirmLine
          label={label}
          yesHint="enter keep"
          noHint="e edit"
          onYes={() => {
            pushHistory("defaults", "keep global");
            goToReview(step.checked, {});
          }}
          onNo={openEdit}
          onEscape={() => setStep({ name: "aborted" })}
          extraKeys={{ e: openEdit }}
        />
      );
      break;
    }

    case "defaults-edit": {
      content = (
        <SettingsForm
          initial={step.presetSettings ?? {}}
          onDone={(settings) => {
            const summary =
              `${settings.defaultProvider ?? "-"} / ${settings.defaultModel ?? "-"} / ${settings.defaultThinkingLevel ?? "-"}`;
            pushHistory("defaults", summary);
            goToReview(step.checked, settings);
          }}
          onCancel={() => setStep({ name: "aborted" })}
        />
      );
      break;
    }

    case "review": {
      const addKinds = new Set(["install-package", "add-mcp", "copy-asset", "merge-settings"]);
      const adds = step.plan.filter((a) => addKinds.has(a.kind)).map(describeAction);
      const removes = step.plan.filter((a) => !addKinds.has(a.kind)).map(describeAction);
      const state = readProjectState(projectDir);
      const match = matchProjectToCatalog(catalog, state);
      const notes =
        match.unmanaged.packages.length > 0 || match.unmanaged.mcpKeys.length > 0
          ? ["unrecognized files are never touched"]
          : [];
      content = (
        <>
          <PlanLines adds={adds} removes={removes} notes={notes} />
          <ConfirmLine
            label="Apply these changes?"
            hint="y apply · s save as preset · n cancel"
            extraKeys={{
              s: () =>
                setStep({
                  name: "review-save-name",
                  checked: step.checked,
                  settings: step.settings,
                  plan: step.plan,
                }),
            }}
            onYes={() =>
              setStep({
                name: "applying",
                plan: step.plan,
                checked: step.checked,
                settings: step.settings,
              })
            }
            onNo={() => setStep({ name: "aborted" })}
          />
        </>
      );
      break;
    }

    case "review-save-name": {
      content = (
        <InlineField
          label="preset name"
          onSubmit={(name) => {
            const trimmed = name.trim();
            if (trimmed) {
              const id = slug(trimmed);
              const nextTemplates = upsertTemplate(templates, {
                id,
                name: trimmed,
                description: "",
                entries: step.checked,
                settings: Object.keys(step.settings).length > 0 ? step.settings : undefined,
              });
              saveTemplates(paths, nextTemplates);
              setTemplates(nextTemplates);
            }
            setStep({ name: "review", checked: step.checked, settings: step.settings, plan: step.plan });
          }}
          onCancel={() =>
            setStep({ name: "review", checked: step.checked, settings: step.settings, plan: step.plan })
          }
        />
      );
      break;
    }

    case "save-offer": {
      content = (
        <ConfirmLine
          label="Save this selection as a preset for future projects (e.g. coding, office)?"
          hint="y save · n skip"
          onYes={() =>
            setStep({
              name: "save-offer-name",
              reports: step.reports,
              checked: step.checked,
              settings: step.settings,
            })
          }
          onNo={() => setStep({ name: "receipt", reports: step.reports })}
          onEscape={() => setStep({ name: "receipt", reports: step.reports })}
        />
      );
      break;
    }

    case "save-offer-name": {
      content = (
        <InlineField
          label="preset name"
          onSubmit={(name) => {
            const trimmed = name.trim();
            if (trimmed) {
              const id = slug(trimmed);
              const nextTemplates = upsertTemplate(templates, {
                id,
                name: trimmed,
                description: "",
                entries: step.checked,
                settings: Object.keys(step.settings).length > 0 ? step.settings : undefined,
              });
              saveTemplates(paths, nextTemplates);
              setTemplates(nextTemplates);
              pushHistory("preset", trimmed);
            }
            setStep({ name: "receipt", reports: step.reports });
          }}
          onCancel={() => setStep({ name: "receipt", reports: step.reports })}
        />
      );
      break;
    }

    case "applying": {
      content = (
        <>
          {outputLines.map((line, i) => (
            <Gutter key={i}>
              <Text dimColor>{line}</Text>
            </Gutter>
          ))}
        </>
      );
      break;
    }
  }

  return (
    <Box flexDirection="column">
      <StepHeader title={stepTitle(step.name)} />
      {history.map((h, i) => (
        <StepDone key={i} label={h.label} value={h.value} />
      ))}
      {content}
    </Box>
  );
}
