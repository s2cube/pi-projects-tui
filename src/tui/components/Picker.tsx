import React, { useMemo, useState } from "react";
import { Box, Text, useInput } from "ink";

export interface PickerItem {
  id: string;
  name: string;
  description?: string;
  categories?: string[];
  favourite?: boolean;
  /** Extra dim tag rendered after the name (e.g. resource dir, "mcp"). */
  note?: string;
}

interface Row {
  kind: "header" | "item";
  label?: string;
  item?: PickerItem;
}

function buildRows(items: PickerItem[]): Row[] {
  const rows: Row[] = [];
  const favourites = items.filter((i) => i.favourite);
  const rest = items.filter((i) => !i.favourite);
  if (favourites.length > 0) {
    rows.push({ kind: "header", label: "★ Favourites" });
    for (const item of favourites) rows.push({ kind: "item", item });
  }
  const byCategory = new Map<string, PickerItem[]>();
  for (const item of rest) {
    const category = item.categories?.[0] ?? "other";
    if (!byCategory.has(category)) byCategory.set(category, []);
    byCategory.get(category)!.push(item);
  }
  for (const category of [...byCategory.keys()].sort()) {
    rows.push({ kind: "header", label: category });
    for (const item of byCategory.get(category)!) rows.push({ kind: "item", item });
  }
  return rows;
}

export function Picker({
  title,
  items,
  initialChecked = [],
  onSubmit,
  onCancel,
}: {
  title?: string;
  items: PickerItem[];
  initialChecked?: string[];
  onSubmit: (ids: string[]) => void;
  onCancel?: () => void;
}) {
  const [checked, setChecked] = useState(() => new Set(initialChecked));
  const [cursor, setCursor] = useState(0);
  const [filter, setFilter] = useState("");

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

  const rows = useMemo(() => buildRows(filtered), [filtered]);
  const itemIndices = useMemo(
    () => rows.map((r, i) => (r.kind === "item" ? i : -1)).filter((i) => i >= 0),
    [rows],
  );
  const cursorRow = itemIndices[Math.min(cursor, Math.max(itemIndices.length - 1, 0))];

  useInput((input, key) => {
    if (key.upArrow) setCursor((c) => Math.max(0, c - 1));
    else if (key.downArrow) setCursor((c) => Math.min(itemIndices.length - 1, c + 1));
    else if (input === " ") {
      const row = rows[cursorRow];
      if (row?.item) {
        setChecked((prev) => {
          const next = new Set(prev);
          if (next.has(row.item!.id)) next.delete(row.item!.id);
          else next.add(row.item!.id);
          return next;
        });
      }
    } else if (key.return) onSubmit([...checked]);
    else if (key.escape) {
      if (filter) {
        setFilter("");
        setCursor(0);
      } else onCancel?.();
    } else if (key.backspace || key.delete) setFilter((f) => f.slice(0, -1));
    else if (input && !key.ctrl && !key.meta) {
      setFilter((f) => f + input);
      setCursor(0);
    }
  });

  return (
    <Box flexDirection="column">
      {title ? (
        <Box marginBottom={1}>
          <Text bold>{title}</Text>
        </Box>
      ) : null}
      {filter ? (
        <Text>
          filter: <Text color="yellow">{filter}</Text>
        </Text>
      ) : null}
      {rows.length === 0 ? <Text dimColor>Nothing matches.</Text> : null}
      {rows.map((row, i) =>
        row.kind === "header" ? (
          <Box key={`h-${row.label}`} marginTop={i === 0 ? 0 : 1}>
            <Text bold color="magenta">
              {row.label}
            </Text>
          </Box>
        ) : (
          <Box key={row.item!.id}>
            <Text color={i === cursorRow ? "cyan" : undefined}>
              {i === cursorRow ? "❯ " : "  "}
              {checked.has(row.item!.id) ? "[x] " : "[ ] "}
              {row.item!.name}
            </Text>
            {row.item!.note ? <Text dimColor> ({row.item!.note})</Text> : null}
            {row.item!.description ? (
              <Text dimColor>  {row.item!.description.slice(0, 60)}</Text>
            ) : null}
          </Box>
        ),
      )}
      <Box marginTop={1}>
        <Text dimColor>space toggle · enter confirm · type to filter · esc back</Text>
      </Box>
    </Box>
  );
}
