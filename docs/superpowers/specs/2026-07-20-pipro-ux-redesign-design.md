# pipro UX redesign — one inline flow

**Date:** 2026-07-20
**Status:** Approved
**Supersedes the UX described in:** `2026-07-19-pipro-design.md` (core architecture and data model from that spec remain in force)

## Problem

The 0.1.0 TUI is a menu of nouns (Catalog, Templates, Harvest, Migrate…) across seven subcommands and six screens. Even its owner couldn't tell what to do first. The end goal was always simpler: **run `pipro`, start a pi project, choose what runs in it** — with the global config preserved (migratable, backed up) rather than required.

pipro is a summon → choose → exit tool (create-next-app / fzf class), not a full-screen app you live in. The redesign rebuilds the UI as one inline linear flow and demotes everything else.

## Decisions made during brainstorming

- Launch: bare `pipro` goes **straight into setup** for the current (or given) directory. No home menu.
- First run keeps the **one-time "import your global setup?"** ask.
- Templates become **presets**: explicit only, created from the apply step (`s`), chosen at the "Start from?" step, deleted there (`d`). No manager screen. Same `templates.json` format.
- Harvest becomes an **automatic offer inside the flow** (at the start, before the picker) whenever unmanaged files exist in `.pi/`. `pipro harvest` no longer exists as a command.
- Collection management lives **inside the picker**: `f` favourite, `e` edit name/description, `d` remove entry, "+ add something new…" row for npm search / manual MCP add.
- Migration stays a **deliberate subcommand** (`pipro migrate`, `pipro undo`), never touched by the main flow, which shows only a dim one-line tip after successful setup until migrated or dismissed.
- Flow style: **linear inline questions, clack-style** (chosen visually over a live-plan split screen and a trimmed menu).
- Re-run in an existing project: same flow, pre-checked with project state, removals shown as red `−` in the apply summary, unrecognized files never touched. Harvest offer appears at the start (validated visually).

## Command surface

```
pipro              the flow, current directory
pipro <dir>        the flow, creating/targeting <dir>
pipro migrate      global → per-project migration (backup first)
pipro undo         restore latest migration backup
pipro --help / --version
```

Removed commands: `new`, `add`, `harvest`, `catalog`, `template`, `migrate --undo` (renamed to `undo`). Unknown commands print help and exit 2. Non-TTY stdin fails cleanly as today.

## The flow

Renders inline (no alternate screen). Each answered step collapses to a `◇` receipt line; the final summary persists in scrollback. Steps render only when they have something to ask:

1. **First-run import** (only if `catalog.json` missing): list of global packages/MCPs with auto-categories, y/n. Declining writes an empty catalog and never asks again.
2. **Harvest offer** (only if unmanaged files exist in `.pi/` resource dirs): one line per candidate — "You created `extensions/x.ts` here. Save it to your collection?" — prefilled slug name (one inline field; description/category editable later via `e` in the picker), enter saves, `n`/esc skips. Saved items appear pre-checked in the picker below (they are already in the project).
3. **Start from?** (only if presets exist, and only when the project has no pipro-managed state yet): fresh pick / preset names. `d` on a preset deletes it (with y/n confirm).
4. **Picker** (always): one list of all catalog entries.
   - Tags: `⊙global` (source present in global config), `★yours` (asset entries), `(mcp)` for MCP entries.
   - Favourites pinned at top; remaining grouped by first category, alphabetical; type-to-filter; ↑/↓ move; space toggles.
   - Pre-checked: preset entries (fresh project) or current project state (existing project). Unchecking a checked item marks it for removal.
   - Curation keys: `f` toggle favourite (persists immediately), `e` edit name/description (two inline fields), `d` remove entry from collection (confirm; templates referencing it warn as today).
   - Last row **"+ add something new…"**: opens a mini sub-step — choose npm search (query → results → confirm, prefilled from registry data) or manual MCP (paste `mcpServers` JSON or command+args fields). New entry lands in the list, checked.
5. **Model defaults?** (always): single line showing effective global defaults; enter = keep (writes nothing), or edit provider/model/thinking as three short fields. Invalid thinking level re-prompts.
6. **Apply?** (skipped with "Nothing to change." if the plan is empty): plan rendered as green `+` / red `−` lines with real commands (`pi install -l …`), plus dim "unrecognized files are never touched" when unmanaged items exist. `s` saves the current selection+defaults as a named preset (one field). Enter/y applies, n/esc exits without changes.
7. **Receipt**: per-action `✓`/`✗` lines (failures show the message and "re-run to retry"), then "ready — run `pi` inside it." Followed by the migrate tip (dim): "still carrying N global packages — `pipro migrate` moves them per-project" — shown until migration has run or the user dismisses it (`x` hint on the line; dismissal stored in `~/.pi/pipro/settings.json`, a new tiny file `{ "migrateHintDismissed": true }`).

## `pipro migrate` / `pipro undo`

Same linear inline style: list of global items, space cycles `[keep]`/`[local]`/`[drop]`, enter → template name → `+`/`−` review incl. backup path → apply → receipt. `pipro undo` is non-interactive: restores the latest backup and prints what it restored. Mechanics unchanged from 0.1.x (`core/migrate.ts`).

## Implementation shape

**Core (`src/core/`): unchanged.** All modules and data formats stay. Two small additions:
- `core/prefs.ts`: read/write `~/.pi/pipro/settings.json` (`migrateHintDismissed`).
- `seed.ts`/`plan.ts` helpers reused as-is.

**TUI (`src/tui/`): rewritten.**
- Delete screens: `Home`, `Catalog`, `Templates`, `Harvest`, `Migrate`, `Wizard`, `FirstRun` and the Menu-driven model.
- New primitives: `StepFrame` (gutter `│`, `◆` active / `◇` done / `✓`-receipt rendering), `InlineField` (single-line text with label), `ConfirmLine` (y/n), enhanced `Picker` (tags, pinned favourites, curation keys, add-new row, footer hints), `PlanLines` (`+`/`−` colored plan), keeping `StatusList` for receipts.
- `Flow.tsx` orchestrates steps 1–7; `MigrateFlow.tsx` the migrate variant.
- `bin.ts`: route `[dir] | migrate | undo | --help | --version`; pi discovery/version gate unchanged.
- Honor `NO_COLOR` (Ink handles most; tags/symbols carry meaning without color — `+`/`−`, `◉`/`○`, letters). Below ~60 columns the picker drops descriptions and renders flat (no group headers).

**Copy rules:** "preset" everywhere user-facing (never "template"); "your collection" (never "catalog"); receipts show real commands.

## Error handling

Unchanged principles: pi missing/too old → startup error; ConfigError shows file+field; apply failures reported per-step, flow exits 0 only when nothing failed (exit 1 if any action failed). Esc at any step before Apply exits with "nothing changed."

## Testing

- Core tests: unchanged (all keep passing).
- New TUI tests (ink-testing-library): full happy path in a fresh dir (keystroke-driven through steps 4–7 with fake pi); existing-project re-run (precheck + uncheck→`−` line); harvest offer (accept and skip); picker curation (`f` persists, `e` edits, `d` removes with confirm); add-new row (npm search with injected fetch, manual MCP paste); preset save from apply step and preset choice on next run incl. `d` delete; defaults keep-global writes nothing; migrate tip shown/dismissed/absent-after-migration.
- Version 0.2.0.

## Out of scope

- Web UI (core/TUI split preserved for it).
- Any change to core mechanics, pi CLI delegation, data formats, or backups.
- Editing per-resource enable/disable flags (still `pi config`'s job).
