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
  hint,
}: {
  label: string;
  onYes: () => void;
  onNo: () => void;
  /** Fires on esc specifically; defaults to onNo when omitted (back-compat). */
  onEscape?: () => void;
  yesHint?: string;
  noHint?: string;
  extraKeys?: Record<string, () => void>;
  /** Optional dim hint text rendered after the yes/no words (e.g. extra key bindings). */
  hint?: string;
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
        {hint ? `  ·  ${hint}` : ""}
      </Text>
    </Box>
  );
}
