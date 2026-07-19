import React, { useState } from "react";
import { Box, Text } from "ink";
import type { Paths } from "../../core/paths.js";
import {
  loadCatalog,
  removeEntry,
  saveCatalog,
  upsertEntry,
} from "../../core/store.js";
import { guessCategories, slugForSource } from "../../core/seed.js";
import { searchPiPackages, type NpmSearchResult } from "../../core/npm-search.js";
import { McpFileSchema, type Catalog as CatalogData, type CatalogEntry } from "../../core/schemas.js";
import { Menu } from "../components/Menu.js";
import { Form } from "../components/Form.js";
import { Review } from "../components/Review.js";

type Step =
  | { name: "list" }
  | { name: "entry"; id: string }
  | { name: "edit"; id: string }
  | { name: "confirm-delete"; id: string }
  | { name: "add-type" }
  | { name: "add-package"; prefill?: Partial<CatalogEntry> }
  | { name: "add-mcp" }
  | { name: "add-mcp-json" }
  | { name: "npm-query" }
  | { name: "npm-loading"; query: string }
  | { name: "npm-results"; results: NpmSearchResult[] }
  | { name: "message"; text: string; back: Step };

const SLUG = /^[a-z0-9][a-z0-9._-]*$/;
const validateSlug = (v: string) =>
  SLUG.test(v) ? undefined : "must be a lowercase slug (a-z, 0-9, ., _, -)";

function splitCategories(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function CatalogScreen({
  paths,
  onExit,
  fetchFn,
}: {
  paths: Paths;
  onExit: () => void;
  fetchFn?: typeof fetch;
}) {
  const [catalog, setCatalog] = useState<CatalogData>(() => loadCatalog(paths));
  const [step, setStep] = useState<Step>({ name: "list" });

  const persist = (next: CatalogData) => {
    saveCatalog(paths, next);
    setCatalog(next);
  };

  React.useEffect(() => {
    if (step.name !== "npm-loading") return;
    let cancelled = false;
    searchPiPackages(step.query, fetchFn)
      .then((results) => {
        if (cancelled) return;
        setStep(
          results.length === 0
            ? { name: "message", text: "No packages found.", back: { name: "list" } }
            : { name: "npm-results", results },
        );
      })
      .catch((err) => {
        if (!cancelled)
          setStep({ name: "message", text: (err as Error).message, back: { name: "list" } });
      });
    return () => {
      cancelled = true;
    };
  }, [step.name]);

  switch (step.name) {
    case "list":
      return (
        <Menu
          title="Catalog"
          items={[
            ...catalog.entries.map((e) => ({
              id: `entry:${e.id}`,
              label: `${e.favourite ? "★ " : ""}${e.name} — ${e.type}`,
              description: e.description || e.categories.join(", "),
            })),
            { id: "add", label: "[ Add entry manually ]" },
            { id: "npm", label: "[ Search npm ]" },
            { id: "back", label: "[ Back ]" },
          ]}
          onSelect={(id) => {
            if (id === "add") setStep({ name: "add-type" });
            else if (id === "npm") setStep({ name: "npm-query" });
            else if (id === "back") onExit();
            else setStep({ name: "entry", id: id.slice("entry:".length) });
          }}
          onCancel={onExit}
        />
      );

    case "entry": {
      const entry = catalog.entries.find((e) => e.id === step.id)!;
      return (
        <Menu
          title={`${entry.name} (${entry.type})  ${entry.description}`}
          items={[
            { id: "edit", label: "Edit name / description / categories" },
            {
              id: "favourite",
              label: entry.favourite ? "Remove favourite ★" : "Mark favourite ★",
            },
            { id: "delete", label: "Delete entry" },
            { id: "back", label: "[ Back ]" },
          ]}
          onSelect={(id) => {
            if (id === "edit") setStep({ name: "edit", id: step.id });
            else if (id === "favourite") {
              persist(upsertEntry(catalog, { ...entry, favourite: !entry.favourite }));
              setStep({ name: "list" });
            } else if (id === "delete") setStep({ name: "confirm-delete", id: step.id });
            else setStep({ name: "list" });
          }}
          onCancel={() => setStep({ name: "list" })}
        />
      );
    }

    case "edit": {
      const entry = catalog.entries.find((e) => e.id === step.id)!;
      return (
        <Form
          title={`Edit ${entry.id}`}
          fields={[
            { key: "name", label: "Name", initial: entry.name },
            { key: "description", label: "Description", initial: entry.description },
            {
              key: "categories",
              label: "Categories (comma-separated)",
              initial: entry.categories.join(", "),
            },
          ]}
          onCancel={() => setStep({ name: "entry", id: step.id })}
          onDone={(v) => {
            persist(
              upsertEntry(catalog, {
                ...entry,
                name: v.name || entry.name,
                description: v.description,
                categories: splitCategories(v.categories),
              }),
            );
            setStep({ name: "list" });
          }}
        />
      );
    }

    case "confirm-delete":
      return (
        <Review
          title={`Delete catalog entry "${step.id}"?`}
          lines={["Templates referencing it will show a warning."]}
          onConfirm={() => {
            persist(removeEntry(catalog, step.id));
            setStep({ name: "list" });
          }}
          onCancel={() => setStep({ name: "entry", id: step.id })}
        />
      );

    case "add-type":
      return (
        <Menu
          title="Add catalog entry"
          items={[
            { id: "package", label: "Package", description: "npm:/git:/path source installed via pi" },
            { id: "mcp", label: "MCP server", description: "command + args" },
            { id: "mcp-json", label: "MCP server from JSON", description: "paste an mcpServers block" },
            { id: "back", label: "[ Back ]" },
          ]}
          onSelect={(id) => {
            if (id === "package") setStep({ name: "add-package" });
            else if (id === "mcp") setStep({ name: "add-mcp" });
            else if (id === "mcp-json") setStep({ name: "add-mcp-json" });
            else setStep({ name: "list" });
          }}
          onCancel={() => setStep({ name: "list" })}
        />
      );

    case "add-package":
      return (
        <Form
          title="New package entry"
          fields={[
            {
              key: "source",
              label: "Source",
              initial: step.prefill?.source ?? "",
              placeholder: "npm:pkg | git:github.com/user/repo | ./path",
              validate: (v) => (v.trim() ? undefined : "source is required"),
            },
            {
              key: "id",
              label: "Id (slug)",
              initial: step.prefill?.id ?? "",
              validate: validateSlug,
            },
            { key: "name", label: "Name", initial: step.prefill?.name ?? "" },
            {
              key: "description",
              label: "Description",
              initial: step.prefill?.description ?? "",
            },
            {
              key: "categories",
              label: "Categories (comma-separated)",
              initial: (step.prefill?.categories ?? []).join(", "),
            },
          ]}
          onCancel={() => setStep({ name: "list" })}
          onDone={(v) => {
            persist(
              upsertEntry(catalog, {
                id: v.id,
                type: "package",
                name: v.name || v.id,
                description: v.description,
                categories: v.categories ? splitCategories(v.categories) : guessCategories(v.id),
                favourite: false,
                source: v.source.trim(),
              }),
            );
            setStep({ name: "list" });
          }}
        />
      );

    case "add-mcp":
      return (
        <Form
          title="New MCP server entry"
          fields={[
            { key: "id", label: "Id / server key (slug)", validate: validateSlug },
            {
              key: "command",
              label: "Command",
              placeholder: "npx",
              validate: (v) => (v.trim() ? undefined : "command is required"),
            },
            { key: "args", label: "Args (space-separated)", placeholder: "-y some-mcp" },
            { key: "description", label: "Description" },
            { key: "categories", label: "Categories (comma-separated)", initial: "mcp" },
          ]}
          onCancel={() => setStep({ name: "list" })}
          onDone={(v) => {
            persist(
              upsertEntry(catalog, {
                id: v.id,
                type: "mcp",
                name: v.id,
                description: v.description,
                categories: splitCategories(v.categories),
                favourite: false,
                mcp: {
                  command: v.command.trim(),
                  args: v.args.trim() ? v.args.trim().split(/\s+/) : [],
                },
              }),
            );
            setStep({ name: "list" });
          }}
        />
      );

    case "add-mcp-json":
      return (
        <Form
          title="Paste an mcpServers JSON object"
          fields={[
            {
              key: "json",
              label: "JSON",
              placeholder: '{"mcpServers":{"name":{"command":"npx","args":["-y","x"]}}}',
              validate: (v) => {
                try {
                  const parsed = McpFileSchema.parse(JSON.parse(v));
                  if (Object.keys(parsed.mcpServers).length === 0)
                    return "no servers found in mcpServers";
                  return undefined;
                } catch (err) {
                  return `invalid: ${(err as Error).message.split("\n")[0]}`;
                }
              },
            },
          ]}
          onCancel={() => setStep({ name: "list" })}
          onDone={(v) => {
            const parsed = McpFileSchema.parse(JSON.parse(v.json));
            let next = catalog;
            const imported: string[] = [];
            for (const [key, config] of Object.entries(parsed.mcpServers)) {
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
              imported.push(id);
            }
            persist(next);
            setStep({
              name: "message",
              text: `Imported MCP server${imported.length === 1 ? "" : "s"}: ${imported.join(", ")}`,
              back: { name: "list" },
            });
          }}
        />
      );

    case "npm-query":
      return (
        <Form
          title="Search npm for pi packages"
          fields={[{ key: "query", label: "Search terms" }]}
          onCancel={() => setStep({ name: "list" })}
          onDone={(v) => setStep({ name: "npm-loading", query: v.query })}
        />
      );

    case "npm-loading":
      return <Text>Searching npm…</Text>;

    case "npm-results":
      return (
        <Menu
          title="npm results — select to add"
          items={[
            ...step.results.map((r) => ({
              id: r.name,
              label: `${r.name}@${r.version}`,
              description: r.description.slice(0, 60),
            })),
            { id: "back", label: "[ Back ]" },
          ]}
          onSelect={(id) => {
            if (id === "back") return setStep({ name: "list" });
            const r = step.results.find((x) => x.name === id)!;
            const slug = slugForSource(`npm:${r.name}`);
            setStep({
              name: "add-package",
              prefill: {
                id: slug,
                source: `npm:${r.name}`,
                name: r.name,
                description: r.description,
                categories: guessCategories(slug),
              },
            });
          }}
          onCancel={() => setStep({ name: "list" })}
        />
      );

    case "message":
      return (
        <MessageThen text={step.text} then={() => setStep(step.back)} />
      );
  }
}

function MessageThen({ text, then }: { text: string; then: () => void }) {
  React.useEffect(() => {
    const t = setTimeout(then, 1200);
    return () => clearTimeout(t);
  }, [then]);
  return <Text>{text}</Text>;
}
