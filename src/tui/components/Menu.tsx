import React, { useState } from "react";
import { Box, Text, useInput } from "ink";

export interface MenuItem {
  id: string;
  label: string;
  description?: string;
}

export function Menu({
  title,
  items,
  onSelect,
  onCancel,
}: {
  title?: string;
  items: MenuItem[];
  onSelect: (id: string) => void;
  onCancel?: () => void;
}) {
  const [index, setIndex] = useState(0);

  useInput((_input, key) => {
    if (key.upArrow) setIndex((i) => (i - 1 + items.length) % items.length);
    else if (key.downArrow) setIndex((i) => (i + 1) % items.length);
    else if (key.return) onSelect(items[index].id);
    else if (key.escape) onCancel?.();
  });

  return (
    <Box flexDirection="column">
      {title ? (
        <Box marginBottom={1}>
          <Text bold>{title}</Text>
        </Box>
      ) : null}
      {items.map((item, i) => (
        <Box key={item.id}>
          <Text color={i === index ? "cyan" : undefined}>
            {i === index ? "❯ " : "  "}
            {item.label}
          </Text>
          {item.description ? <Text dimColor>  {item.description}</Text> : null}
        </Box>
      ))}
      <Box marginTop={1}>
        <Text dimColor>↑/↓ move · enter select{onCancel ? " · esc back" : ""}</Text>
      </Box>
    </Box>
  );
}
