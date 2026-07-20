import React from "react";
import { Box, Text } from "ink";

export function StepHeader({ title }: { title: string }) {
  return (
    <Box>
      <Text>┌  </Text>
      <Text bold>pipro</Text>
      <Text dimColor> · {title}</Text>
    </Box>
  );
}

export function StepDone({ label, value }: { label: string; value: string }) {
  return (
    <Box>
      <Text>◇  {label}  · </Text>
      <Text dimColor>{value}</Text>
    </Box>
  );
}

export function ReceiptLine({
  status,
  label,
  message,
}: {
  status: "done" | "failed" | "skipped";
  label: string;
  message?: string;
}) {
  return (
    <Box>
      {status === "done" ? (
        <Text color="green">✓ </Text>
      ) : status === "failed" ? (
        <Text color="red">✗ </Text>
      ) : (
        <Text dimColor>○ </Text>
      )}
      <Text>{label}</Text>
      {message ? <Text dimColor>  {message}</Text> : null}
    </Box>
  );
}

export function FooterHints({ hints }: { hints: string[] }) {
  return (
    <Box>
      <Text dimColor>│  {hints.join(" · ")}</Text>
    </Box>
  );
}

export function Gutter({ children }: { children: React.ReactNode }) {
  return (
    <Box>
      <Text>│  </Text>
      {children}
    </Box>
  );
}
