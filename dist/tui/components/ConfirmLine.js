import { jsxs as _jsxs } from "react/jsx-runtime";
import { Box, Text, useInput } from "ink";
export function ConfirmLine({ label, onYes, onNo, onEscape, yesHint, noHint, extraKeys, hint, }) {
    useInput((input, key) => {
        if (input === "y" || key.return)
            onYes();
        else if (key.escape)
            (onEscape ?? onNo)();
        else if (input === "n")
            onNo();
        else if (extraKeys && extraKeys[input])
            extraKeys[input]();
    });
    return (_jsxs(Box, { children: [_jsxs(Text, { children: ["\u25C6  ", label, "  "] }), _jsxs(Text, { dimColor: true, children: [yesHint || "yes", " ", noHint || "no", hint ? `  ·  ${hint}` : ""] })] }));
}
