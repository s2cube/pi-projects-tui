import React from "react";
import { Box, Text } from "ink";

export function PlanLines({
  adds,
  removes,
  notes,
}: {
  adds: string[];
  removes: string[];
  notes: string[];
}) {
  return (
    <Box flexDirection="column">
      {adds.map((x, i) => (
        <Box key={`add-${i}`}>
          <Text>│  </Text>
          <Text color="green">+ {x}</Text>
        </Box>
      ))}
      {removes.map((x, i) => (
        <Box key={`remove-${i}`}>
          <Text>│  </Text>
          <Text color="red">− {x}</Text>
        </Box>
      ))}
      {notes.map((x, i) => (
        <Box key={`note-${i}`}>
          <Text>│  </Text>
          <Text dimColor>{x}</Text>
        </Box>
      ))}
    </Box>
  );
}
