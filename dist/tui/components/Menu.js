import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from "react";
import { Box, Text, useInput } from "ink";
export function Menu({ title, items, onSelect, onCancel, onDelete, }) {
    const [index, setIndex] = useState(0);
    useInput((input, key) => {
        if (items.length === 0)
            return; // nothing to navigate or select — defensive no-op
        if (key.upArrow)
            setIndex((i) => (i - 1 + items.length) % items.length);
        else if (key.downArrow)
            setIndex((i) => (i + 1) % items.length);
        else if (key.return)
            onSelect(items[index].id);
        else if (key.escape)
            onCancel?.();
        else if (input === "d" && onDelete) {
            const item = items[index];
            if (item && !item.id.startsWith("__"))
                onDelete(item.id);
        }
    });
    return (_jsxs(Box, { flexDirection: "column", children: [title ? (_jsx(Box, { marginBottom: 1, children: _jsx(Text, { bold: true, children: title }) })) : null, items.map((item, i) => (_jsxs(Box, { children: [_jsxs(Text, { color: i === index ? "cyan" : undefined, children: [i === index ? "❯ " : "  ", item.label] }), item.description ? _jsxs(Text, { dimColor: true, children: ["  ", item.description] }) : null] }, item.id))), _jsx(Box, { marginTop: 1, children: _jsxs(Text, { dimColor: true, children: ["\u2191/\u2193 move \u00B7 enter select", onCancel ? " · esc back" : ""] }) })] }));
}
