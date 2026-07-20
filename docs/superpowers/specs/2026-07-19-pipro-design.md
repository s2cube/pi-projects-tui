# pipro — per-project config manager for the pi coding agent

**Date:** 2026-07-19
**Status:** Approved

## Problem

pi supports global config (`~/.pi/agent/`) and per-project config (`.pi/` in a project, via `pi install -l` / `pi config -l`). Global config bleeds into every project; per-project config has no discoverability — you must remember package names and hand-author files. There is no way to browse, curate, or reuse setups.

pipro is a `create-next-app`-style TUI that creates and updates per-project pi configs from a personal, curated catalog — with templates, favourites, categories, descriptions, npm discovery, harvesting of project-born assets, and a migration path from global to per-project config.

## Decisions made during brainstorming

- **Scope:** pi config only. No language/framework scaffolding, no git init.
- **Catalog:** personal curated catalog as primary source, plus live npm search for discovery.
- **Interface:** TUI now; core built as a headless library so a web UI can mount later.
- **Per-project settings:** default provider/model and thinking level (no context-file seeding).
- **Global scope:** full migration mode — help the user go per-project, slimming global config with backup/undo.
- **Harvesting:** extensions/skills created inside a project can be captured into the catalog for reuse.
- **Post-create edits:** the wizard is re-runnable on existing projects (add mode).
- **Name:** `pipro`.

## Command surface

One binary, `pipro`. Bare invocation opens a TUI home menu; subcommands jump to a flow.

| Command | Flow |
|---|---|
| `pipro new <dir>` | Create wizard: template or à-la-carte → checkbox pickers (packages, MCPs, assets; grouped by category, favourites pinned, descriptions inline, fuzzy filter) → model/provider/thinking defaults → review plan → apply. Creates `<dir>` with `.pi/`. |
| `pipro add` | In an existing project: same pickers pre-checked with current project state; check to add, uncheck to remove. Diff-style review, then apply. |
| `pipro harvest` | Scans project `.pi/` for locally-created extensions/skills/prompts/agents/themes not placed by pipro; selected items are copied into the catalog's asset library with user-supplied name/description/categories. |
| `pipro catalog` | Browse/edit catalog: add entry (manual or npm search), edit description/categories, toggle favourite, delete. |
| `pipro template` | Create/edit/delete templates; "save current project as template". |
| `pipro migrate` | Global→per-project migration (see below). `pipro migrate --undo` restores the latest backup. |

Every flow ends on a review screen listing the exact `pi` commands, file writes, and settings merges before anything touches disk.

## Data model & storage

Everything pipro owns lives in `~/.pi/pipro/` (never inside `~/.pi/agent/`):

```
~/.pi/pipro/
├── catalog.json      # curated entries
├── templates.json    # named presets
├── backups/          # migration backups, timestamped
└── library/          # harvested local assets (copied files)
    └── <entry-id>/
        └── extensions/foo.ts   (etc.)
```

### Catalog entry (one shape for all types)

```jsonc
{
  "id": "subagents",                    // slug, unique
  "type": "package" | "mcp" | "asset",  // asset = harvested local files
  "name": "Pi Subagents",
  "description": "Spawn parallel subagents with watchdog",
  "categories": ["agents", "orchestration"],  // free-form strings
  "favourite": true,
  // type-specific payload (exactly one):
  "source": "npm:pi-subagents",         // package: pi install source (npm:/git:/path)
  "mcp": { "command": "npx", "args": ["-y", "wigolo"], "directTools": true },
  "assetDir": "library/subagent-helper" // asset: files copied into project .pi/ on apply
}
```

### Template

```jsonc
{
  "id": "nextjs-work",
  "name": "Next.js work setup",
  "description": "...",
  "entries": ["subagents", "wigolo-mcp", "my-review-skill"],  // catalog ids, not copies
  "settings": {
    "defaultProvider": "openai-codex",
    "defaultModel": "gpt-5.6-sol",
    "defaultThinkingLevel": "high"
  }
}
```

### Rules

- **First-run seeding:** pipro reads `~/.pi/agent/settings.json` and `~/.pi/agent/mcp.json` and offers to import existing global packages/MCP servers as catalog entries, auto-assigning sensible starter categories (e.g. `pi-subagents` → agents/orchestration, `pi-rewind` → session-tools, `piolium` → ui, `pi-mcp-adapter` → mcp, `wigolo` → web/search). All editable afterwards.
- Categories are free-form; the picker groups by them. No fixed taxonomy.
- Templates reference catalog ids; editing an entry updates every template using it. A template referencing a deleted entry shows a warning, never breaks.
- Harvested assets are **copies**; deleting the source project does not break the catalog. Re-harvesting the same file updates the library copy with a changed/unchanged indicator.
- Both JSON files are human-editable; pipro validates on load and reports problems instead of crashing.

## Apply engine

Core-library component with no TUI knowledge. Input: a **plan** — target dir, entries to add/remove, settings to merge. Steps, in order:

1. **Packages** — shell out to `pi install -l <source>` / `pi remove -l <source>` in the target dir. pi handles npm resolution, trust prompts, and the `packages` array in `.pi/settings.json`. Output streams into the TUI.
2. **MCP servers** — merge entries into the project's `.pi/mcp.json` (create if absent). Remove deletes the key. Servers pipro didn't add and the user didn't uncheck are never touched.
3. **Assets** — copy `library/<id>/` contents into the project's `.pi/`. Removal deletes exactly the files the entry owns (tracked in the manifest), nothing else.
4. **Settings** — merge model/provider/thinking defaults into `.pi/settings.json`, preserving unknown keys.

Failure handling: steps are independent and idempotent. If a package install fails mid-plan, pipro reports which steps succeeded; re-running the same plan skips what is already applied. Project state is read fresh each run, never cached.

### Manifest

pipro writes `.pi/.pipro.json` in each managed project: a manifest of asset-owned files (and pipro-added MCP keys). It is what makes asset removal precise and harvest able to distinguish user-created files from pipro-placed ones.

### Reading project state (add-mode pre-checking)

Parse `.pi/settings.json` packages + `.pi/mcp.json` + manifest → match against catalog entries. Items present in the project but unknown to the catalog show as **unmanaged**: visible, offered for harvest/import, never silently removed.

## Harvest

Scans the project's `.pi/` for files under `extensions/`, `skills/`, `prompts/`, `agents/`, `themes/` (exact recognized dirs to be verified against pi docs during implementation) that are not in the manifest. For each candidate the user keeps, they supply name/description/categories → files copied to `~/.pi/pipro/library/<entry-id>/` preserving relative paths, and a catalog entry of type `asset` is created.

## Migration mode

1. Read global state (`~/.pi/agent/settings.json` packages, `mcp.json` servers); present each item with three choices: **keep global** / **make per-project** / **drop**.
2. Items marked per-project are bundled into a new named template; entries are added to the catalog if missing.
3. Review screen shows the exact resulting slimmed global `settings.json`/`mcp.json` and the template contents.
4. On confirm: back up originals to `~/.pi/pipro/backups/<timestamp>/`, then edit global config via `pi remove <source>` (global scope) and rewrite `mcp.json`. `pipro migrate --undo` restores the latest backup.
5. Existing projects are untouched; the user runs `pipro add` per project and picks the template.

## npm search

Available in catalog "add entry" and as the wizard's "find more" action.

- Queries `registry.npmjs.org/-/v1/search` for the `pi-package` keyword plus the user's free-text terms.
- Results show name, description, version, publish date. Selecting one creates a catalog entry (`source: npm:<name>`, description prefilled from npm); user assigns categories/favourite.
- Discovery only — nothing installs until applied to a project. Offline: search reports the failure; catalog keeps working.
- MCP servers are added manually: a command/args form plus a JSON-paste option that imports a standard `mcpServers` blob from any README.

## Tech stack

- TypeScript, Node ≥ 20, ESM. Single npm package `pipro`.
- Two internal layers: `src/core/` (headless: catalog, templates, library, project reader, apply engine, npm search, migration) and `src/tui/` (Ink 5 + React). The bin wires subcommands to TUI screens. Core never imports TUI — the seam for a future web UI.
- Zod schemas for `catalog.json`, `templates.json`, the manifest, and pi files pipro reads; validation errors name file, field, and problem.
- `execa` for shelling to pi, output streamed to the TUI.

## Error handling principles

- pi missing or too old → clear startup message with install hint; checked before any flow, not mid-apply.
- All config writes are read-merge-write, preserving unknown keys; pipro-owned files use temp-file + atomic rename.
- Malformed catalog/template files never crash the TUI — report, offer to open the file, or continue with what parsed.
- Apply reports per-step outcomes honestly: done / failed / skipped-already-present.

## Testing

- **Core (vitest, real coverage):** catalog/template CRUD; plan computation (project state + selection → add/remove diff); apply engine against temp dirs using a **fake `pi` shim** on PATH that records invocations and writes settings like real pi; harvest scanning; migration backup/undo; npm search against canned fixtures.
- **TUI:** `ink-testing-library` smoke tests for pickers and review screens (render, keyboard nav, selection state). Visual polish is manual.
- **End-to-end:** one happy path — seeded catalog → `pipro new` into a temp dir → assert `.pi/` contents.

## Out of scope (for now)

- Web UI (enabled later by the core/TUI split).
- Language/framework scaffolding, git init, context-file (AGENTS.md) seeding.
- MCP registry search.
- Editing pi resources' enable/disable flags per resource (that remains `pi config`'s job).
