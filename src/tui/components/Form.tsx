import React, { useState } from "react";
import { Box, Text } from "ink";
import { TextField } from "./TextField.js";

export interface FormField {
  key: string;
  label: string;
  initial?: string;
  placeholder?: string;
  /** Return an error string to reject the value, undefined to accept. */
  validate?: (value: string, collected: Record<string, string>) => string | undefined;
}

/** Sequential text prompts; collects all values then calls onDone. */
export function Form({
  title,
  fields,
  onDone,
  onCancel,
}: {
  title?: string;
  fields: FormField[];
  onDone: (values: Record<string, string>) => void;
  onCancel?: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const field = fields[index];

  return (
    <Box flexDirection="column">
      {title ? (
        <Box marginBottom={1}>
          <Text bold>{title}</Text>
        </Box>
      ) : null}
      {Object.entries(values).map(([k, v]) => (
        <Text key={k} dimColor>
          {fields.find((f) => f.key === k)?.label ?? k}: {v}
        </Text>
      ))}
      {error ? <Text color="red">{error}</Text> : null}
      <TextField
        key={field.key}
        label={field.label}
        initial={field.initial ?? ""}
        placeholder={field.placeholder}
        onCancel={onCancel}
        onSubmit={(value) => {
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
          } else {
            onDone(next);
          }
        }}
      />
    </Box>
  );
}
