import React from "react";
import { Box, Text, useInput } from "ink";

export function Review({
  title,
  lines,
  onConfirm,
  onCancel,
}: {
  title: string;
  lines: string[];
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useInput((input, key) => {
    if (input === "y" || key.return) onConfirm();
    else if (input === "n" || key.escape) onCancel();
  });

  return (
    <Box flexDirection="column">
      <Box marginBottom={1}>
        <Text bold>{title}</Text>
      </Box>
      {lines.map((line, i) => (
        <Text key={i}>  {line}</Text>
      ))}
      <Box marginTop={1}>
        <Text dimColor>y/enter confirm · n/esc cancel</Text>
      </Box>
    </Box>
  );
}
