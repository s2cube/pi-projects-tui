import React from "react";
import { Box, Text, useInput } from "ink";

export function ConfirmLine({
  label,
  onYes,
  onNo,
  onEscape,
  yesHint,
  noHint,
  extraKeys,
}: {
  label: string;
  onYes: () => void;
  onNo: () => void;
  /** Fires on esc specifically; defaults to onNo when omitted (back-compat). */
  onEscape?: () => void;
  yesHint?: string;
  noHint?: string;
  extraKeys?: Record<string, () => void>;
}) {
  useInput((input, key) => {
    if (input === "y" || key.return) onYes();
    else if (key.escape) (onEscape ?? onNo)();
    else if (input === "n") onNo();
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
