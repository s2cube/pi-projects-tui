import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Box, Text } from "ink";
export function PlanLines({ adds, removes, notes, }) {
    return (_jsxs(Box, { flexDirection: "column", children: [adds.map((x, i) => (_jsxs(Box, { children: [_jsx(Text, { children: "\u2502  " }), _jsxs(Text, { color: "green", children: ["+ ", x] })] }, `add-${i}`))), removes.map((x, i) => (_jsxs(Box, { children: [_jsx(Text, { children: "\u2502  " }), _jsxs(Text, { color: "red", children: ["\u2212 ", x] })] }, `remove-${i}`))), notes.map((x, i) => (_jsxs(Box, { children: [_jsx(Text, { children: "\u2502  " }), _jsx(Text, { dimColor: true, children: x })] }, `note-${i}`)))] }));
}
