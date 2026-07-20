import React from "react";
import { Box, Text, useInput } from "ink";

export function ConfirmLine({
  label,
  onYes,
  onNo,
  yesHint,
  noHint,
  extraKeys,
}: {
  label: string;
  onYes: () => void;
  onNo: () => void;
  yesHint?: string;
  noHint?: string;
  extraKeys?: Record<string, () => void>;
}) {
  useInput((input, key) => {
    if (input === "y" || key.return) onYes();
    else if (input === "n" || key.escape) onNo();
    else if (extraKeys && extraKeys[input]) extraKeys[input]();
  });

  return (
    <Box>
      <Text>◆  {label}  </Text>
      <Text dimColor>
        {yesHint || "yes"} {noHint || "no"}
      </Text>
    </Box>
  );
}
