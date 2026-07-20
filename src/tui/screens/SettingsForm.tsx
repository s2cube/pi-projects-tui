import React, { useState } from "react";
import { Box, Text } from "ink";
import { TextField } from "../components/TextField.js";
import { THINKING_LEVELS, type ProjectSettings } from "../../core/schemas.js";

/**
 * Sequential provider → model → thinking-level prompts. Empty input skips the
 * key. Thinking level is validated against pi's allowed values.
 */
export function SettingsForm({
  initial = {},
  onDone,
  onCancel,
}: {
  initial?: ProjectSettings;
  onDone: (settings: ProjectSettings) => void;
  onCancel?: () => void;
}) {
  const [step, setStep] = useState<"provider" | "model" | "thinking">("provider");
  const [settings, setSettings] = useState<ProjectSettings>({});
  const [error, setError] = useState("");

  return (
    <Box flexDirection="column">
      <Box marginBottom={1}>
        <Text bold>Project defaults (leave empty to skip)</Text>
      </Box>
      {error ? <Text color="red">{error}</Text> : null}
      {step === "provider" ? (
        <TextField
          key="provider"
          label="Default provider"
          initial={initial.defaultProvider ?? ""}
          placeholder="e.g. openai-codex"
          onCancel={onCancel}
          onSubmit={(v) => {
            if (v.trim()) setSettings((s) => ({ ...s, defaultProvider: v.trim() }));
            setStep("model");
          }}
        />
      ) : step === "model" ? (
        <TextField
          key="model"
          label="Default model"
          initial={initial.defaultModel ?? ""}
          placeholder="e.g. gpt-5.6-sol"
          onCancel={onCancel}
          onSubmit={(v) => {
            if (v.trim()) setSettings((s) => ({ ...s, defaultModel: v.trim() }));
            setStep("thinking");
          }}
        />
      ) : (
        <TextField
          key="thinking"
          label={`Thinking level (${THINKING_LEVELS.join("/")})`}
          initial={initial.defaultThinkingLevel ?? ""}
          onCancel={onCancel}
          onSubmit={(v) => {
            const value = v.trim();
            if (!value) {
              onDone(settings);
              return;
            }
            if (!(THINKING_LEVELS as readonly string[]).includes(value)) {
              setError(`"${value}" is not a valid thinking level`);
              return;
            }
            onDone({ ...settings, defaultThinkingLevel: value as ProjectSettings["defaultThinkingLevel"] });
          }}
        />
      )}
    </Box>
  );
}
