import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Box, Text } from "ink";
export function StatusList({ items }) {
    return (_jsx(Box, { flexDirection: "column", children: items.map((item, i) => (_jsxs(Box, { children: [item.status === "done" ? (_jsx(Text, { color: "green", children: "\u2713 " })) : item.status === "failed" ? (_jsx(Text, { color: "red", children: "\u2717 " })) : (_jsx(Text, { dimColor: true, children: "\u25CB " })), _jsx(Text, { children: item.label }), item.message ? _jsxs(Text, { dimColor: true, children: ["  ", item.message] }) : null] }, i))) }));
}
