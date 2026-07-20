import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from "react";
import { Box, Text } from "ink";
import { TextField } from "../components/TextField.js";
import { THINKING_LEVELS } from "../../core/schemas.js";
/**
 * Sequential provider → model → thinking-level prompts. Empty input skips the
 * key. Thinking level is validated against pi's allowed values.
 */
export function SettingsForm({ initial = {}, onDone, onCancel, }) {
    const [step, setStep] = useState("provider");
    const [settings, setSettings] = useState({});
    const [error, setError] = useState("");
    return (_jsxs(Box, { flexDirection: "column", children: [_jsx(Box, { marginBottom: 1, children: _jsx(Text, { bold: true, children: "Project defaults (leave empty to skip)" }) }), error ? _jsx(Text, { color: "red", children: error }) : null, step === "provider" ? (_jsx(TextField, { label: "provider", initial: initial.defaultProvider ?? "", placeholder: "e.g. openai-codex", onCancel: onCancel, onSubmit: (v) => {
                    if (v.trim())
                        setSettings((s) => ({ ...s, defaultProvider: v.trim() }));
                    setStep("model");
                } }, "provider")) : step === "model" ? (_jsx(TextField, { label: "model", initial: initial.defaultModel ?? "", placeholder: "e.g. gpt-5.6-sol", onCancel: onCancel, onSubmit: (v) => {
                    if (v.trim())
                        setSettings((s) => ({ ...s, defaultModel: v.trim() }));
                    setStep("thinking");
                } }, "model")) : (_jsx(TextField, { label: `thinking (${THINKING_LEVELS.join("/")})`, initial: initial.defaultThinkingLevel ?? "", onCancel: onCancel, onSubmit: (v) => {
                    const value = v.trim();
                    if (!value) {
                        onDone(settings);
                        return;
                    }
                    if (!THINKING_LEVELS.includes(value)) {
                        setError(`"${value}" is not a valid thinking level`);
                        return;
                    }
                    onDone({ ...settings, defaultThinkingLevel: value });
                } }, "thinking"))] }));
}
