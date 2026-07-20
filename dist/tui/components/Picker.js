import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useMemo, useState } from "react";
import { Box, Text, useInput, useStdout } from "ink";
import { FooterHints } from "./steps.js";
import { InlineField } from "./InlineField.js";
const ADD_NEW_ID = "__add__";
function buildRows(items, narrow) {
    const rows = [];
    const favourites = items.filter((i) => i.favourite);
    const rest = items.filter((i) => !i.favourite);
    if (favourites.length > 0) {
        if (!narrow)
            rows.push({ kind: "header", label: "★ favourites" });
        for (const item of favourites)
            rows.push({ kind: "item", item });
    }
    const byCategory = new Map();
    for (const item of rest) {
        const category = item.categories?.[0] ?? "other";
        if (!byCategory.has(category))
            byCategory.set(category, []);
        byCategory.get(category).push(item);
    }
    for (const category of [...byCategory.keys()].sort()) {
        if (!narrow)
            rows.push({ kind: "header", label: category });
        for (const item of byCategory.get(category))
            rows.push({ kind: "item", item });
    }
    rows.push({ kind: "add-new" });
    return rows;
}
export function Picker({ title, items, initialChecked = [], onSubmit, onCancel, onChange, onToggleFavourite, onEditEntry, onRemoveEntry, onAddNew, columnsOverride, }) {
    const { stdout } = useStdout();
    const columns = columnsOverride ?? stdout?.columns ?? 80;
    const narrow = columns < 60;
    const [checked, setChecked] = useState(() => new Set(initialChecked));
    const [cursor, setCursor] = useState(0);
    const [filter, setFilter] = useState("");
    const [mode, setMode] = useState("list");
    const [editingId, setEditingId] = useState(null);
    const [editStep, setEditStep] = useState("name");
    const [editDraftName, setEditDraftName] = useState("");
    const [removingId, setRemovingId] = useState(null);
    const filtered = useMemo(() => {
        if (!filter)
            return items;
        const q = filter.toLowerCase();
        return items.filter((i) => [i.name, i.id, i.description ?? "", ...(i.categories ?? [])]
            .join(" ")
            .toLowerCase()
            .includes(q));
    }, [items, filter]);
    const rows = useMemo(() => buildRows(filtered, narrow), [filtered, narrow]);
    const itemIndices = useMemo(() => rows
        .map((r, i) => (r.kind === "item" || r.kind === "add-new" ? i : -1))
        .filter((i) => i >= 0), [rows]);
    const cursorRow = itemIndices[Math.min(cursor, Math.max(itemIndices.length - 1, 0))];
    const editingItem = editingId ? (items.find((i) => i.id === editingId) ?? null) : null;
    const removingItem = removingId ? (items.find((i) => i.id === removingId) ?? null) : null;
    useInput((input, key) => {
        if (mode === "edit")
            return;
        if (mode === "confirm-remove") {
            if (input === "y") {
                if (removingId)
                    onRemoveEntry?.(removingId);
                setMode("list");
                setRemovingId(null);
            }
            else if (input === "n" || key.escape) {
                setMode("list");
                setRemovingId(null);
            }
            return;
        }
        if (mode === "filter") {
            if (key.return)
                setMode("list");
            else if (key.escape) {
                setFilter("");
                setCursor(0);
                setMode("list");
            }
            else if (key.backspace || key.delete)
                setFilter((f) => f.slice(0, -1));
            else if (input && !key.ctrl && !key.meta) {
                setFilter((f) => f + input);
                setCursor(0);
            }
            return;
        }
        if (key.upArrow)
            setCursor((c) => Math.max(0, c - 1));
        else if (key.downArrow)
            setCursor((c) => Math.min(itemIndices.length - 1, c + 1));
        else if (input === "/")
            setMode("filter");
        else if (input === " ") {
            const row = rows[cursorRow];
            if (row?.kind === "add-new")
                onAddNew?.();
            else if (row?.item) {
                const next = new Set(checked);
                if (next.has(row.item.id))
                    next.delete(row.item.id);
                else
                    next.add(row.item.id);
                setChecked(next);
                onChange?.([...next]);
            }
        }
        else if (key.return) {
            const row = rows[cursorRow];
            if (row?.kind === "add-new")
                onAddNew?.();
            else
                onSubmit([...checked]);
        }
        else if (key.escape) {
            // A non-empty applied filter is cleared by the first esc; only a second
            // esc (with no filter left) cancels the picker.
            if (filter) {
                setFilter("");
                setCursor(0);
            }
            else {
                onCancel?.();
            }
        }
        else if (input === "f") {
            const row = rows[cursorRow];
            if (row?.item)
                onToggleFavourite?.(row.item.id);
        }
        else if (input === "e") {
            const row = rows[cursorRow];
            if (row?.item) {
                setEditingId(row.item.id);
                setEditStep("name");
                setEditDraftName("");
                setMode("edit");
            }
        }
        else if (input === "d") {
            const row = rows[cursorRow];
            if (row?.item) {
                setRemovingId(row.item.id);
                setMode("confirm-remove");
            }
        }
    });
    return (_jsxs(Box, { flexDirection: "column", children: [title ? (_jsx(Box, { marginBottom: 1, children: _jsx(Text, { bold: true, children: title }) })) : null, mode === "filter" || filter ? (_jsxs(Text, { children: ["filter: ", _jsx(Text, { color: "yellow", children: filter })] })) : null, rows.map((row, i) => {
                if (row.kind === "header") {
                    return (_jsx(Box, { marginTop: i === 0 ? 0 : 1, children: _jsx(Text, { bold: true, color: "magenta", children: row.label }) }, `h-${row.label}`));
                }
                if (row.kind === "add-new") {
                    const isCursor = i === cursorRow;
                    return (_jsx(Box, { children: _jsxs(Text, { color: isCursor ? "cyan" : undefined, children: [isCursor ? "❯ " : "  ", "+ add something new\u2026"] }) }, ADD_NEW_ID));
                }
                const item = row.item;
                const isCursor = i === cursorRow;
                return (_jsxs(Box, { children: [_jsxs(Text, { color: isCursor ? "cyan" : undefined, children: [isCursor ? "❯ " : "  ", checked.has(item.id) ? "[x] " : "[ ] ", item.name] }), item.tag === "global" ? _jsx(Text, { color: "cyan", children: " \u2299global" }) : null, item.tag === "yours" ? _jsx(Text, { color: "yellow", children: " \u2605yours" }) : null, item.kind === "mcp" ? _jsx(Text, { dimColor: true, children: " (mcp)" }) : null, !narrow && item.description ? (_jsxs(Text, { dimColor: true, children: ["  ", item.description.slice(0, 60)] })) : null] }, item.id));
            }), mode === "edit" && editingItem ? (_jsx(Box, { marginTop: 1, children: editStep === "name" ? (_jsx(InlineField, { label: "Name", initial: editingItem.name, onSubmit: (v) => {
                        setEditDraftName(v);
                        setEditStep("description");
                    }, onCancel: () => {
                        setMode("list");
                        setEditingId(null);
                    } }, "edit-name")) : (_jsx(InlineField, { label: "Description", initial: editingItem.description ?? "", onSubmit: (v) => {
                        onEditEntry?.(editingItem.id, { name: editDraftName, description: v });
                        setMode("list");
                        setEditingId(null);
                    }, onCancel: () => {
                        setMode("list");
                        setEditingId(null);
                    } }, "edit-description")) })) : null, mode === "confirm-remove" && removingItem ? (_jsx(Box, { marginTop: 1, children: _jsxs(Text, { children: ["Remove ", removingItem.name, " from your collection? y/n"] }) })) : null, _jsx(Box, { marginTop: 1, children: _jsx(FooterHints, { hints: mode === "filter"
                        ? ["enter apply", "esc clear"]
                        : mode === "edit"
                            ? ["enter next", "esc cancel"]
                            : mode === "confirm-remove"
                                ? ["y remove", "n keep"]
                                : ["space toggle", "f fav", "e edit", "d remove", "/ filter", "enter confirm"] }) })] }));
}
