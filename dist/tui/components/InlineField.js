import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from "react";
import { Box, Text, useInput } from "ink";
import TextInput from "ink-text-input";
export function InlineField({ label, initial = "", placeholder, onSubmit, onCancel, }) {
    const [value, setValue] = useState(initial);
    useInput((_input, key) => {
        if (key.escape)
            onCancel?.();
    });
    return (_jsxs(Box, { children: [_jsx(Text, { children: "\u2502  " }), _jsxs(Text, { bold: true, children: [label, ": "] }), _jsx(TextInput, { value: value, onChange: setValue, onSubmit: () => onSubmit(value), placeholder: placeholder })] }));
}
