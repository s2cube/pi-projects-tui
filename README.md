# pipro

A TUI for managing **per-project [pi coding agent](https://github.com/badlogic/pi-mono) configs** — like `create-next-app`, but for your pi setup.

## Why

pi supports global config (`~/.pi/agent/`) and per-project config (`.pi/` in a project). Global config bleeds into every project; per-project config means remembering package names and hand-editing JSON. pipro gives you a curated **catalog** of your extensions, packages, MCP servers, and harvested project files — with categories, descriptions, and favourites — plus **templates**, so setting up a project is a checkbox wizard instead of an act of memory.

## Install

```bash
npm install -g pipro    # needs Node >= 20 and pi >= 0.80
```

On first run pipro offers to import your current global pi packages and MCP servers into the catalog, with auto-guessed categories you can edit.

## Commands

| Command | What it does |
|---|---|
| `pipro` | Home menu |
| `pipro new <dir>` | Create a project dir with a `.pi/` config: pick a template or go à la carte, tick packages/MCPs/assets, set model defaults, review, apply |
| `pipro add` | Re-run the wizard in an existing project — pre-checked with what's installed; tick to add, untick to remove |
| `pipro harvest` | Found yourself writing an extension or skill inside a project? Harvest copies it into your catalog so every future project can use it |
| `pipro catalog` | Browse/edit entries, mark favourites, add manually, or search npm (`pi-package` keyword) |
| `pipro template` | Manage templates; save the current project's setup as a template |
| `pipro migrate` | Move global config per-project: choose keep/local/drop per item, get a template of the moved items, global config is slimmed (after a backup) |
| `pipro migrate --undo` | Restore the latest migration backup |

## How it works

- **Packages** are installed/removed by delegating to the real pi CLI (`pi install -l -a`, `pi remove -l -a`) — pipro never re-implements pi's package handling.
- **MCP servers** are written to the project's `.pi/mcp.json` (pi project override; key = catalog entry id).
- **Assets** (harvested files) are copied from `~/.pi/pipro/library/` into the project's `.pi/`; a manifest (`.pi/.pipro.json`) tracks exactly which files pipro owns, so removal is precise and your own files are never touched.
- **Settings** (default provider/model/thinking level) merge into `.pi/settings.json`, preserving anything else in the file.
- Anything in a project pipro doesn't recognize is shown as *unmanaged* and never removed.

## pipro's own files

```
~/.pi/pipro/
├── catalog.json      # entries: {id, type: package|mcp|asset, name, description, categories, favourite, …}
├── templates.json    # named presets: entry ids + optional model defaults
├── library/          # harvested asset files
└── backups/          # taken automatically before every migration
```

Both JSON files are human-editable; pipro validates on load and tells you exactly which field is wrong instead of crashing.

## Safety

- Every flow ends in a review screen showing the exact commands and file writes before anything happens.
- `pipro migrate` backs up `settings.json` + `mcp.json` first; `pipro migrate --undo` restores.
- Package installs pass `--approve` scoped to that single pi command (you asked for the install, after all). Review third-party package code before installing — pi packages run with full system access.

## Development

```bash
npm install
npm test        # vitest: core + TUI + e2e (uses a fake pi shim; never touches your real ~/.pi)
npm run build   # tsc → dist/
npm run dev     # tsx src/bin.ts
```

Architecture: `src/core/` is a headless library (catalog, plan computation, apply engine, harvest, migration) with zero TUI imports — a future web UI mounts the same core. `src/tui/` is Ink 5 + React.
