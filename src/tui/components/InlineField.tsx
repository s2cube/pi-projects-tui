import React, { useState } from "react";
import { Box, Text, useInput } from "ink";
import TextInput from "ink-text-input";

export function InlineField({
  label,
  initial = "",
  placeholder,
  onSubmit,
  onCancel,
}: {
  label: string;
  initial?: string;
  placeholder?: string;
  onSubmit: (value: string) => void;
  onCancel?: () => void;
}) {
  const [value, setValue] = useState(initial);

  useInput((_input, key) => {
    if (key.escape) onCancel?.();
  });

  return (
    <Box>
      <Text>│  </Text>
      <Text bold>{label}: </Text>
      <TextInput
        value={value}
        onChange={setValue}
        onSubmit={() => onSubmit(value)}
        placeholder={placeholder}
      />
    </Box>
  );
}
