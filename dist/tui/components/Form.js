import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from "react";
import { Box, Text } from "ink";
import { TextField } from "./TextField.js";
/** Sequential text prompts; collects all values then calls onDone. */
export function Form({ title, fields, onDone, onCancel, }) {
    const [index, setIndex] = useState(0);
    const [values, setValues] = useState({});
    const [error, setError] = useState("");
    const field = fields[index];
    return (_jsxs(Box, { flexDirection: "column", children: [title ? (_jsx(Box, { marginBottom: 1, children: _jsx(Text, { bold: true, children: title }) })) : null, Object.entries(values).map(([k, v]) => (_jsxs(Text, { dimColor: true, children: [fields.find((f) => f.key === k)?.label ?? k, ": ", v] }, k))), error ? _jsx(Text, { color: "red", children: error }) : null, _jsx(TextField, { label: field.label, initial: field.initial ?? "", placeholder: field.placeholder, onCancel: onCancel, onSubmit: (value) => {
                    const problem = field.validate?.(value, values);
                    if (problem) {
                        setError(problem);
                        return;
                    }
                    setError("");
                    const next = { ...values, [field.key]: value };
                    if (index + 1 < fields.length) {
                        setValues(next);
                        setIndex(index + 1);
                    }
                    else {
                        onDone(next);
                    }
                } }, field.key)] }));
}
