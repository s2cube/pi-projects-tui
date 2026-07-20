# pipro UX Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace pipro's menu-of-screens TUI with one inline clack-style flow (`pipro` / `pipro <dir>`), plus `pipro migrate` and `pipro undo`.

**Architecture:** `src/core/` untouched except a new tiny `prefs.ts`. `src/tui/` rebuilt around inline step primitives (`◆`/`◇`/`│` gutter, receipts) and a `Flow.tsx` orchestrator; old screens deleted. `bin.ts` routing shrinks to three commands.

**Tech Stack:** unchanged — TypeScript ESM, Ink 5, ink-text-input, zod, execa, vitest, ink-testing-library.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-07-20-pipro-ux-redesign-design.md`. The 2026-07-19 spec's core architecture stays in force.
- Core modules and data formats unchanged. Presets ARE templates (`templates.json`), renamed only in UI copy.
- Copy rules: user-facing text says "preset" (never "template"), "your collection" (never "catalog").
- Commands after this change: `pipro [dir]`, `pipro migrate`, `pipro undo`, `--help`, `--version`. Nothing else.
- Inline rendering (no alt screen). Every interactive step shows footer hints. Symbols carry meaning without color (`◉`/`○`, `+`/`−`, letters).
- Tests never touch real `~/.pi` (`PIPRO_PI_DIR` / `PIPRO_PI_BIN` + fake pi shim as today).
- Version bumps to 0.2.0 in the final task. Commit after every task.

---

## File Structure

```
src/core/prefs.ts                  # NEW: pipro's own settings + globalDefaults reader
src/tui/components/steps.tsx       # NEW: StepHeader, StepDone, ReceiptLine, FooterHints, Gutter
src/tui/components/InlineField.tsx # NEW: gutter-styled single-line input (ink-text-input)
src/tui/components/ConfirmLine.tsx # NEW: y/n line with optional extraKeys map
src/tui/components/PlanLines.tsx   # NEW: green + / red − plan rendering
src/tui/components/Picker.tsx      # REWRITE: tags, pinned favs, f/e/d curation, add-new row, onChange, narrow mode
src/tui/components/Menu.tsx        # keep (preset choice, add-new type choice)
src/tui/components/TextField.tsx   # keep (used by SettingsForm/InlineField internals)
src/tui/components/StatusList.tsx  # keep (receipts)
src/tui/components/Form.tsx        # DELETE (with old screens)
src/tui/components/Review.tsx      # DELETE (replaced by PlanLines+ConfirmLine)
src/tui/screens/SettingsForm.tsx   # keep (defaults editing, restyled labels)
src/tui/screens/Flow.tsx           # NEW: the main orchestrator (stages import→receipt)
src/tui/screens/MigrateFlow.tsx    # NEW: linear migrate (replaces Migrate.tsx)
src/tui/screens/{Home,Catalog,Templates,Harvest,Migrate,Wizard,FirstRun}.tsx  # DELETE
src/bin.ts                         # REWRITE routing
tests/core/prefs.test.ts           # NEW
tests/tui/steps.test.tsx           # NEW (primitives)
tests/tui/picker.test.tsx          # NEW (replaces Picker cases in components.test.tsx)
tests/tui/flow.test.tsx            # NEW (main flow, keystroke-driven)
tests/tui/migrate-flow.test.tsx    # NEW
tests/tui/components.test.tsx      # TRIM to Menu + StatusList
tests/tui/{wizard,managers,flows}.test.tsx  # DELETE
tests/tui/settings-form.test.tsx   # keep
```

## Locked Interfaces

```ts
// core/prefs.ts
interface Prefs { migrateHintDismissed?: boolean }
function loadPrefs(paths: Paths): Prefs                    // ~/.pi/pipro/settings.json; missing/invalid → {}
function savePrefs(paths: Paths, prefs: Prefs): void       // atomic (writeJsonAtomic)
function globalDefaults(paths: Paths): ProjectSettings     // provider/model/thinking from global settings.json; missing → {}

// components/steps.tsx
function StepHeader({ title }: { title: string })                       // "┌  pipro · <title>"
function StepDone({ label, value }: { label: string; value: string })   // "◇  <label>  · <value>" (value dim)
function ReceiptLine({ status, label, message }:
  { status: "done"|"failed"|"skipped"; label: string; message?: string })
function FooterHints({ hints }: { hints: string[] })                    // dim "a · b · c" line prefixed by │
function Gutter({ children })                                           // "│  " prefix wrapper

// components/InlineField.tsx
function InlineField({ label, initial?, placeholder?, onSubmit, onCancel? })
// renders "│  <label>: <input>"; enter → onSubmit(value); esc → onCancel

// components/ConfirmLine.tsx
function ConfirmLine({ label, onYes, onNo, yesHint?, noHint?, extraKeys? }:
  { label: string; onYes: () => void; onNo: () => void;
    yesHint?: string; noHint?: string; extraKeys?: Record<string, () => void> })
// y/enter → onYes; n/esc → onNo; any key in extraKeys fires its handler

// components/PlanLines.tsx
function PlanLines({ adds, removes, notes }: { adds: string[]; removes: string[]; notes: string[] })
// green "+ x" per add, red "− x" per remove, dim note lines

// components/Picker.tsx (rewritten)
interface PickerEntry { id: string; name: string; description?: string;
  categories?: string[]; favourite?: boolean; kind: "package"|"mcp"|"asset";
  tag?: "global"|"yours" }
function Picker(props: {
  title: string; items: PickerEntry[]; initialChecked?: string[];
  onSubmit: (ids: string[]) => void; onCancel?: () => void;
  onChange?: (ids: string[]) => void;                       // fires on every toggle
  onToggleFavourite?: (id: string) => void;                 // 'f'
  onEditEntry?: (id: string, v: { name: string; description: string }) => void;  // 'e' (edit UI internal)
  onRemoveEntry?: (id: string) => void;                     // 'd' (confirm internal)
  onAddNew?: () => void;                                    // enter/space on "+ add something new…" row
})
// Rendering: favourites pinned under "★ favourites", rest grouped by first category (alpha),
// tags rendered "⊙global" cyan / "★yours" yellow / "(mcp)" dim after name.
// Type-to-filter; esc clears filter first, then onCancel. Narrow (<60 cols via useStdout):
// flat list, no headers, no descriptions.

// screens/Flow.tsx
function Flow({ projectDir, paths, pi, env?, onExit }:
  { projectDir: string; paths: Paths; pi: PiInfo; env?: Record<string,string>; onExit: (code: number) => void })
// Stages: "import" → "harvest" → "preset" → "picker" → "addnew" → "defaults" → "review"
//         → "applying" → "receipt" | "nothing" | "aborted"
// onExit(1) when any apply action failed, else onExit(0).

// screens/MigrateFlow.tsx
function MigrateFlow({ paths, pi, env?, onExit }: { paths: Paths; pi: PiInfo; env?: Record<string,string>; onExit: (code: number) => void })
```

## Flow stage logic (implement exactly)

- **import**: only if `paths.catalogFile` missing. ConfirmLine over seedCandidates list (Gutter lines). yes → `applySeed`; no → `saveCatalog(paths,{entries:[]})`. Either way → harvest.
- **harvest**: `findHarvestCandidates(projectDir)`; iterate. Per candidate: ConfirmLine "You created <relPath> here. Save it to your collection?" — yes → InlineField "name" prefilled with slug (same `suggestId` logic as old Harvest screen) → `harvestCandidate` with `{id: slug(name), name, description: "", categories: [resourceDir], favourite: false}` → `saveCatalog`. no/esc → skip. After last → preset.
- **preset**: only if `loadTemplates(paths).templates.length > 0` AND `matchProjectToCatalog(catalog, state).checkedIds.length === 0`. Menu: "fresh pick" + preset names (description dim); `d` on a preset → ConfirmLine delete → `removeTemplate`+`saveTemplates`. Selection → picker with `initialChecked = preset.entries`, defaults prefill = preset.settings.
- **picker**: items from catalog: `tag: "global"` when a package's source (or mcp id) exists in global config (read via `PiSettingsSchema`/`McpFileSchema` on `paths.globalSettingsFile`/`globalMcpFile`); `tag: "yours"` for assets. initialChecked: preset entries or `match.checkedIds` (+ freshly harvested ids). Curation handlers persist via store fns and update items state. onAddNew → addnew stage. Submit → defaults.
- **addnew**: Menu: "search npm" / "manual MCP server" / back. npm: InlineField query → `searchPiPackages` → Menu of results → creates entry `{id: slugForSource, source: npm:<name>, description from npm, categories: guessCategories}` → save, return to picker with it checked. manual: InlineField accepting either an `mcpServers` JSON paste or `<key> <command> [args…]` line; JSON → import all keys (McpFileSchema.parse), line → `{id: key, mcp: {command, args}}`; save, return checked.
- **defaults**: line "Model defaults · keep global (<provider> / <model> / <thinking>)" from `globalDefaults(paths)` (falling back to "none set"). ConfirmLine: enter/y = keep → `settings: {}`; extraKeys `{e}` → SettingsForm (initial = preset.settings ?? {}) → its result becomes selection.settings.
- **review**: `computePlan(catalog, readProjectState(projectDir), {entryIds, settings}, paths)`. Empty → "nothing" stage ("Nothing to change.") → onExit(0). Else PlanLines (adds = install/add-mcp/copy-asset/merge-settings lines via describeAction; removes = remove-* lines; notes = ["unrecognized files are never touched"] when unmanaged exist) + ConfirmLine with extraKeys `{s}` → InlineField preset name → `upsertTemplate({id: slug(name), name, description: "", entries: entryIds, settings: settings-or-undefined})` + `saveTemplates` → back to review.
- **applying**: `applyPlan` streaming output lines (keep last 10) → receipt.
- **receipt**: ReceiptLines from reports; failures → "re-run to retry" + onExit(1). Success line "<dir> ready — run `pi` inside it." Migrate tip when: global settings has ≥1 package AND `!loadPrefs(paths).migrateHintDismissed` AND `fs.readdirSync(paths.backupsDir)` empty/missing. Tip line + hint "x dismiss"; `x` → `savePrefs({migrateHintDismissed:true})`. Any other key/50ms-timer → exit as today's ExitSoon.

## MigrateFlow

Reuses `listGlobalItems`, `previewMigration`, `applyMigration` unchanged. Stages: choose (space cycles `[keep]`/`[local]`/`[drop]`, styled like old Migrate screen but with steps gutter) → InlineField "Preset name" (default "my-defaults") → PlanLines (`removes` = removedSources + dropped mcp keys, `adds` = new entries + preset line, notes = ["backup taken first", "undo anytime: pipro undo"]) + ConfirmLine → applying → receipt (backup path + failures; exit 1 on failures).

---

### Task 1: core/prefs.ts

**Files:** Create `src/core/prefs.ts`, `tests/core/prefs.test.ts`.
**Interfaces:** Produces `loadPrefs`, `savePrefs`, `globalDefaults` (see Locked Interfaces). Consumes `writeJsonAtomic` from store.ts, `PiSettingsSchema` from schemas.ts.

- [ ] Tests: loadPrefs missing file → `{}`; savePrefs→loadPrefs roundtrip (`{migrateHintDismissed:true}`); invalid JSON → `{}` (prefs are non-critical, never throw); globalDefaults reads provider/model/thinking from fixture global settings; missing file → `{}`; invalid thinking value in global file → key omitted.
- [ ] Run (fail) → implement (prefs file: `path.join(paths.piprDir, "settings.json")`) → run (pass).
- [ ] Commit `feat: pipro prefs and global defaults reader`.

### Task 2: inline step primitives

**Files:** Create `src/tui/components/steps.tsx`, `src/tui/components/InlineField.tsx`, `src/tui/components/ConfirmLine.tsx`, `src/tui/components/PlanLines.tsx`, `tests/tui/steps.test.tsx`.
**Interfaces:** Produces components per Locked Interfaces. Consumes nothing new.

- [ ] Tests (ink-testing-library): StepHeader renders `┌` and title; StepDone renders `◇` + label + value; ReceiptLine renders `✓`/`✗`/`○` + message; FooterHints joins with " · "; InlineField submits typed value on enter and cancels on esc; ConfirmLine fires onYes on "y" and enter, onNo on "n" and esc, and extraKeys handler on its key; PlanLines shows `+` lines, `−` lines, note lines.
- [ ] Run (fail) → implement → run (pass) → commit `feat: inline step primitives`.

### Task 3: Picker rewrite

**Files:** Rewrite `src/tui/components/Picker.tsx`; create `tests/tui/picker.test.tsx`; trim `tests/tui/components.test.tsx` to Menu + StatusList cases (delete Picker + Review blocks).
**Interfaces:** Produces rewritten `Picker` + `PickerEntry` per Locked Interfaces (breaking change from old props: `note` removed, callbacks added). Consumed by Flow (Task 4).

- [ ] Tests: renders tags (`⊙global`, `★yours`); favourites pinned before category groups; space toggle fires onChange with current ids; enter submits; type-to-filter narrows; `f` fires onToggleFavourite(id); `e` opens two inline fields (name, description) and fires onEditEntry with values; `d` shows confirm and fires onRemoveEntry on y (not on n); last row "+ add something new…" present and enter on it fires onAddNew (and never appears in onSubmit ids); narrow mode (inject `columns: 50` via prop override for test) renders no group headers/descriptions.
- [ ] Run (fail) → implement (internal modes: `list | edit | confirm-remove`; add-new row id `"__add__"` excluded from checked set; columns via `useStdout().stdout.columns ?? 80`, overridable prop `columnsOverride?: number` for tests) → run (pass).
- [ ] Commit `feat: picker with inline curation and add-new row`.

### Task 4: Flow orchestrator

**Files:** Create `src/tui/screens/Flow.tsx`; modify `src/tui/screens/SettingsForm.tsx` (labels only: "Default provider" → "provider", keep behavior); create `tests/tui/flow.test.tsx`.
**Interfaces:** Consumes everything from Tasks 1–3 plus core (`seedCandidates`, `applySeed`, `findHarvestCandidates`, `harvestCandidate`, `loadCatalog/saveCatalog`, `loadTemplates/saveTemplates/upsertTemplate/removeTemplate`, `matchProjectToCatalog`, `computePlan`, `describeAction`, `applyPlan`, `readProjectState`, `loadPrefs/savePrefs/globalDefaults`, `searchPiPackages`, `slugForSource`, `guessCategories`). Produces `Flow` per Locked Interfaces, consumed by bin (Task 6).

- [ ] Tests (fake pi + tmp paths, keystroke-driven with the `waitFor` helper from wizard.test):
  - fresh dir, no catalog file → import ConfirmLine listing seeds → y → picker appears with `⊙global` tags.
  - full happy path: seeded catalog → check one package + one mcp → enter → defaults keep (enter) → review shows `+` lines → y → receipt `✓`s → settings.json/mcp.json/manifest asserted → onExit(0).
  - existing project: pre-checked items; uncheck one → review shows `−` line; unmanaged package in settings.json → note line "never touched" and package survives apply.
  - harvest offer: unmanaged `extensions/x.ts` → ConfirmLine names the file → y → name field → entry in catalog + library file exists → picker shows it checked with `★yours`.
  - harvest skip: n → no entry created.
  - preset save: at review press `s` → name "work" → templates.json has it; preset choice: re-run in fresh second dir → Menu shows "work" → selecting prechecks its entries; `d` on it → confirm y → gone from templates.json.
  - defaults edit: `e` at defaults → SettingsForm → typed model lands in settings.json after apply.
  - add-new manual MCP: picker `+` row → Menu "manual MCP server" → paste `{"mcpServers":{"test-mcp":{"command":"npx"}}}` → back in picker checked → after apply, mcp.json has key.
  - nothing to change: re-run with same selection → "Nothing to change." → onExit(0).
  - migrate tip: after success with global packages present → tip line rendered; press `x` → prefs file has `migrateHintDismissed: true`; re-run → no tip. With a backup dir present → no tip.
  - apply failure (`FAKE_PI_FAIL_ON`) → `✗` line + onExit(1).
- [ ] Run (fail) → implement → run (pass) → commit `feat: single inline flow`.

### Task 5: MigrateFlow + undo styling

**Files:** Create `src/tui/screens/MigrateFlow.tsx`; delete `src/tui/screens/Migrate.tsx`; create `tests/tui/migrate-flow.test.tsx`; delete `tests/tui/flows.test.tsx` (its harvest case is superseded by flow.test, its migrate case moves here).
**Interfaces:** Consumes `listGlobalItems`, `previewMigration`, `applyMigration`, steps primitives, InlineField, ConfirmLine, PlanLines. Produces `MigrateFlow` per Locked Interfaces.

- [ ] Tests: renders items with `[keep]`; space cycles to `[local]`/`[drop]`; enter → name field (initial "my-defaults") → review shows `pi remove` lines under `−` and preset line under `+` → y → fake pi got global removes, backup dir exists, templates.json has preset → onExit(0). Empty global config → "Nothing to migrate" → exit 0.
- [ ] Run (fail) → implement → run (pass) → commit `feat: inline migrate flow`.

### Task 6: bin routing, deletions, README, 0.2.0

**Files:** Rewrite `src/bin.ts`; delete `src/tui/screens/{Home,Catalog,Templates,Harvest,Wizard,FirstRun}.tsx`, `src/tui/components/{Form,Review}.tsx`; delete `tests/tui/{wizard,managers}.test.tsx`; modify `README.md`, `package.json` (version 0.2.0).
**Interfaces:** Consumes `Flow`, `MigrateFlow`, `undoMigration`, `findPi`/`versionAtLeast`/`MIN_PI_VERSION`.

- [ ] bin: `pipro [dir]` → Flow (dir resolved against cwd; default cwd). `migrate` → MigrateFlow. `undo` → non-interactive `undoMigration` print (works without TTY). `--help`/`-h`/`help`, `--version`/`-v`. Unknown → help + exit 2. TTY guard and pi version gate as today. Flow/MigrateFlow `onExit(code)` → `process.exitCode = code; app.unmount()`.
- [ ] README: rewrite Commands section (3 commands), flow walkthrough with the receipt example, update "How it works" wording (collection/preset), keep Safety + Development sections.
- [ ] `npm run build` clean; `npm test` all green; smoke: `node dist/bin.js --help` shows exactly the 3 commands; non-TTY `node dist/bin.js` fails with TTY message; `pipro undo` with no backups prints "No migration backup found." and exits 1.
- [ ] Commit `feat!: single-flow UX — pipro, migrate, undo (0.2.0)`.

## Self-Review Notes

- Spec coverage: flow steps 1–7 → Task 4; picker curation + add-new → Task 3; presets create/choose/delete → Tasks 3–4; migrate/undo → Task 5; command surface + deletions + copy rules + README → Task 6; prefs/tip → Tasks 1+4; narrow fallback + NO_COLOR-safe symbols → Tasks 2–3.
- Names cross-checked: `PickerEntry`, `onEditEntry`, `onRemoveEntry`, `globalDefaults`, `loadPrefs/savePrefs`, `Flow(onExit(code))` consistent across tasks.
