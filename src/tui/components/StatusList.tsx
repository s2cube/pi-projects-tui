import React from "react";
import { Box, Text } from "ink";

export interface StatusItem {
  label: string;
  status: "done" | "failed" | "skipped";
  message?: string;
}

export function StatusList({ items }: { items: StatusItem[] }) {
  return (
    <Box flexDirection="column">
      {items.map((item, i) => (
        <Box key={i}>
          {item.status === "done" ? (
            <Text color="green">✓ </Text>
          ) : item.status === "failed" ? (
            <Text color="red">✗ </Text>
          ) : (
            <Text dimColor>○ </Text>
          )}
          <Text>{item.label}</Text>
          {item.message ? <Text dimColor>  {item.message}</Text> : null}
        </Box>
      ))}
    </Box>
  );
}
