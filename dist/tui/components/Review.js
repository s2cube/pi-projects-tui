import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Box, Text, useInput } from "ink";
export function Review({ title, lines, onConfirm, onCancel, }) {
    useInput((input, key) => {
        if (input === "y" || key.return)
            onConfirm();
        else if (input === "n" || key.escape)
            onCancel();
    });
    return (_jsxs(Box, { flexDirection: "column", children: [_jsx(Box, { marginBottom: 1, children: _jsx(Text, { bold: true, children: title }) }), lines.map((line, i) => (_jsxs(Text, { children: ["  ", line] }, i))), _jsx(Box, { marginTop: 1, children: _jsx(Text, { dimColor: true, children: "y/enter confirm \u00B7 n/esc cancel" }) })] }));
}
