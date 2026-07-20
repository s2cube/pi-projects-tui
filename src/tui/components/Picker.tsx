import React, { useMemo, useState } from "react";
import { Box, Text, useInput, useStdout } from "ink";
import { FooterHints } from "./steps.js";
import { InlineField } from "./InlineField.js";

export interface PickerEntry {
  id: string;
  name: string;
  description?: string;
  categories?: string[];
  favourite?: boolean;
  kind: "package" | "mcp" | "asset";
  tag?: "global" | "yours";
}

const ADD_NEW_ID = "__add__";

interface Row {
  kind: "header" | "item" | "add-new";
  label?: string;
  item?: PickerEntry;
}

function buildRows(items: PickerEntry[], narrow: boolean): Row[] {
  const rows: Row[] = [];
  const favourites = items.filter((i) => i.favourite);
  const rest = items.filter((i) => !i.favourite);
  if (favourites.length > 0) {
    if (!narrow) rows.push({ kind: "header", label: "★ favourites" });
    for (const item of favourites) rows.push({ kind: "item", item });
  }
  const byCategory = new Map<string, PickerEntry[]>();
  for (const item of rest) {
    const category = item.categories?.[0] ?? "other";
    if (!byCategory.has(category)) byCategory.set(category, []);
    byCategory.get(category)!.push(item);
  }
  for (const category of [...byCategory.keys()].sort()) {
    if (!narrow) rows.push({ kind: "header", label: category });
    for (const item of byCategory.get(category)!) rows.push({ kind: "item", item });
  }
  rows.push({ kind: "add-new" });
  return rows;
}

export function Picker({
  title,
  items,
  initialChecked = [],
  onSubmit,
  onCancel,
  onChange,
  onToggleFavourite,
  onEditEntry,
  onRemoveEntry,
  onAddNew,
  columnsOverride,
}: {
  title: string;
  items: PickerEntry[];
  initialChecked?: string[];
  onSubmit: (ids: string[]) => void;
  onCancel?: () => void;
  onChange?: (ids: string[]) => void;
  onToggleFavourite?: (id: string) => void;
  onEditEntry?: (id: string, v: { name: string; description: string }) => void;
  onRemoveEntry?: (id: string) => void;
  onAddNew?: () => void;
  columnsOverride?: number;
}) {
  const { stdout } = useStdout();
  const columns = columnsOverride ?? stdout?.columns ?? 80;
  const narrow = columns < 60;

  const [checked, setChecked] = useState(() => new Set(initialChecked));
  const [cursor, setCursor] = useState(0);
  const [filter, setFilter] = useState("");

  const [mode, setMode] = useState<"list" | "filter" | "edit" | "confirm-remove">("list");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editStep, setEditStep] = useState<"name" | "description">("name");
  const [editDraftName, setEditDraftName] = useState("");
  const [removingId, setRemovingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (!filter) return items;
    const q = filter.toLowerCase();
    return items.filter((i) =>
      [i.name, i.id, i.description ?? "", ...(i.categories ?? [])]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [items, filter]);

  const rows = useMemo(() => buildRows(filtered, narrow), [filtered, narrow]);
  const itemIndices = useMemo(
    () =>
      rows
        .map((r, i) => (r.kind === "item" || r.kind === "add-new" ? i : -1))
        .filter((i) => i >= 0),
    [rows],
  );
  const cursorRow = itemIndices[Math.min(cursor, Math.max(itemIndices.length - 1, 0))];

  const editingItem = editingId ? (items.find((i) => i.id === editingId) ?? null) : null;
  const removingItem = removingId ? (items.find((i) => i.id === removingId) ?? null) : null;

  useInput((input, key) => {
    if (mode === "edit") return;

    if (mode === "confirm-remove") {
      if (input === "y") {
        if (removingId) onRemoveEntry?.(removingId);
        setMode("list");
        setRemovingId(null);
      } else if (input === "n" || key.escape) {
        setMode("list");
        setRemovingId(null);
      }
      return;
    }

    if (mode === "filter") {
      if (key.return) setMode("list");
      else if (key.escape) {
        setFilter("");
        setCursor(0);
        setMode("list");
      } else if (key.backspace || key.delete) setFilter((f) => f.slice(0, -1));
      else if (input && !key.ctrl && !key.meta) {
        setFilter((f) => f + input);
        setCursor(0);
      }
      return;
    }

    if (key.upArrow) setCursor((c) => Math.max(0, c - 1));
    else if (key.downArrow) setCursor((c) => Math.min(itemIndices.length - 1, c + 1));
    else if (input === "/") setMode("filter");
    else if (input === " ") {
      const row = rows[cursorRow];
      if (row?.kind === "add-new") onAddNew?.();
      else if (row?.item) {
        const next = new Set(checked);
        if (next.has(row.item.id)) next.delete(row.item.id);
        else next.add(row.item.id);
        setChecked(next);
        onChange?.([...next]);
      }
    } else if (key.return) {
      const row = rows[cursorRow];
      if (row?.kind === "add-new") onAddNew?.();
      else onSubmit([...checked]);
    } else if (key.escape) {
      // A non-empty applied filter is cleared by the first esc; only a second
      // esc (with no filter left) cancels the picker.
      if (filter) {
        setFilter("");
        setCursor(0);
      } else {
        onCancel?.();
      }
    } else if (input === "f") {
      const row = rows[cursorRow];
      if (row?.item) onToggleFavourite?.(row.item.id);
    } else if (input === "e") {
      const row = rows[cursorRow];
      if (row?.item) {
        setEditingId(row.item.id);
        setEditStep("name");
        setEditDraftName("");
        setMode("edit");
      }
    } else if (input === "d") {
      const row = rows[cursorRow];
      if (row?.item) {
        setRemovingId(row.item.id);
        setMode("confirm-remove");
      }
    }
  });

  return (
    <Box flexDirection="column">
      {title ? (
        <Box marginBottom={1}>
          <Text bold>{title}</Text>
        </Box>
      ) : null}
      {mode === "filter" || filter ? (
        <Text>
          filter: <Text color="yellow">{filter}</Text>
        </Text>
      ) : null}
      {rows.map((row, i) => {
        if (row.kind === "header") {
          return (
            <Box key={`h-${row.label}`} marginTop={i === 0 ? 0 : 1}>
              <Text bold color="magenta">
                {row.label}
              </Text>
            </Box>
          );
        }
        if (row.kind === "add-new") {
          const isCursor = i === cursorRow;
          return (
            <Box key={ADD_NEW_ID}>
              <Text color={isCursor ? "cyan" : undefined}>
                {isCursor ? "❯ " : "  "}+ add something new…
              </Text>
            </Box>
          );
        }
        const item = row.item!;
        const isCursor = i === cursorRow;
        return (
          <Box key={item.id}>
            <Text color={isCursor ? "cyan" : undefined}>
              {isCursor ? "❯ " : "  "}
              {checked.has(item.id) ? "[x] " : "[ ] "}
              {item.name}
            </Text>
            {item.tag === "global" ? <Text color="cyan"> ⊙global</Text> : null}
            {item.tag === "yours" ? <Text color="yellow"> ★yours</Text> : null}
            {item.kind === "mcp" ? <Text dimColor> (mcp)</Text> : null}
            {!narrow && item.description ? (
              <Text dimColor>  {item.description.slice(0, 60)}</Text>
            ) : null}
          </Box>
        );
      })}
      {mode === "edit" && editingItem ? (
        <Box marginTop={1}>
          {editStep === "name" ? (
            <InlineField
              key="edit-name"
              label="Name"
              initial={editingItem.name}
              onSubmit={(v) => {
                setEditDraftName(v);
                setEditStep("description");
              }}
              onCancel={() => {
                setMode("list");
                setEditingId(null);
              }}
            />
          ) : (
            <InlineField
              key="edit-description"
              label="Description"
              initial={editingItem.description ?? ""}
              onSubmit={(v) => {
                onEditEntry?.(editingItem.id, { name: editDraftName, description: v });
                setMode("list");
                setEditingId(null);
              }}
              onCancel={() => {
                setMode("list");
                setEditingId(null);
              }}
            />
          )}
        </Box>
      ) : null}
      {mode === "confirm-remove" && removingItem ? (
        <Box marginTop={1}>
          <Text>Remove {removingItem.name} from your collection? y/n</Text>
        </Box>
      ) : null}
      <Box marginTop={1}>
        <FooterHints
          hints={
            mode === "filter"
              ? ["enter apply", "esc clear"]
              : mode === "edit"
                ? ["enter next", "esc cancel"]
                : mode === "confirm-remove"
                  ? ["y remove", "n keep"]
                  : ["space toggle", "f fav", "e edit", "d remove", "/ filter", "enter confirm"]
          }
        />
      </Box>
    </Box>
  );
}
