import { jsxs as _jsxs, jsx as _jsx } from "react/jsx-runtime";
import { useState } from "react";
import { Box, Text, useInput } from "ink";
import TextInput from "ink-text-input";
export function TextField({ label, initial = "", placeholder, onSubmit, onCancel, }) {
    const [value, setValue] = useState(initial);
    useInput((_input, key) => {
        if (key.escape)
            onCancel?.();
    });
    return (_jsxs(Box, { children: [_jsxs(Text, { bold: true, children: [label, ": "] }), _jsx(TextInput, { value: value, onChange: setValue, onSubmit: () => onSubmit(value), placeholder: placeholder })] }));
}
