import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Box, Text } from "ink";
export function StepHeader({ title }) {
    return (_jsxs(Box, { children: [_jsx(Text, { children: "\u250C  " }), _jsx(Text, { bold: true, children: "pipro" }), _jsxs(Text, { dimColor: true, children: [" \u00B7 ", title] })] }));
}
export function StepDone({ label, value }) {
    return (_jsxs(Box, { children: [_jsxs(Text, { children: ["\u25C7  ", label, "  \u00B7 "] }), _jsx(Text, { dimColor: true, children: value })] }));
}
export function ReceiptLine({ status, label, message, }) {
    return (_jsxs(Box, { children: [status === "done" ? (_jsx(Text, { color: "green", children: "\u2713 " })) : status === "failed" ? (_jsx(Text, { color: "red", children: "\u2717 " })) : (_jsx(Text, { dimColor: true, children: "\u25CB " })), _jsx(Text, { children: label }), message ? _jsxs(Text, { dimColor: true, children: ["  ", message] }) : null] }));
}
export function FooterHints({ hints }) {
    return (_jsx(Box, { children: _jsxs(Text, { dimColor: true, children: ["\u2502  ", hints.join(" · ")] }) }));
}
export function Gutter({ children }) {
    return (_jsxs(Box, { children: [_jsx(Text, { children: "\u2502  " }), children] }));
}
