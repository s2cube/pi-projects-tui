import React, { useEffect, useState } from "react";
import { Box, Text, useInput } from "ink";
import type { Paths } from "../../core/paths.js";
import type { PiInfo } from "../../core/pi-cli.js";
import {
  applyMigration,
  listGlobalItems,
  previewMigration,
  type MigrateChoice,
  type MigrateItem,
  type MigratePlan,
} from "../../core/migrate.js";
import { loadCatalog, loadTemplates } from "../../core/store.js";
import { StepHeader, ReceiptLine, Gutter } from "../components/steps.js";
import { InlineField } from "../components/InlineField.js";
import { ConfirmLine } from "../components/ConfirmLine.js";
import { PlanLines } from "../components/PlanLines.js";

const CYCLE: MigrateChoice[] = ["keep", "local", "drop"];

type Step =
  | { name: "nothing" }
  | { name: "choose" }
  | { name: "name"; choices: MigrateChoice[] }
  | { name: "review"; plan: MigratePlan }
  | { name: "applying"; plan: MigratePlan }
  | { name: "receipt"; backupDir: string; failures: string[] }
  | { name: "aborted" };

/** Renders children, then exits the app on the next tick so the final frame stays visible. */
function ExitSoon({ children, onExit }: { children: React.ReactNode; onExit: () => void }) {
  useEffect(() => {
    const t = setTimeout(onExit, 50);
    return () => clearTimeout(t);
  }, [onExit]);
  return <Box flexDirection="column">{children}</Box>;
}

function Receipt({
  backupDir,
  failures,
  onExit,
}: {
  backupDir: string;
  failures: string[];
  onExit: (code: number) => void;
}) {
  const failed = failures.length > 0;

  useInput(() => onExit(failed ? 1 : 0));

  useEffect(() => {
    const t = setTimeout(() => onExit(failed ? 1 : 0), 50);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Box flexDirection="column">
      <StepHeader title="receipt" />
      <ReceiptLine status="done" label={`Backup saved to ${backupDir}`} />
      {failures.map((f, i) => (
        <ReceiptLine key={i} status="failed" label={f} />
      ))}
      <Text>
        {failed
          ? "Some steps failed — re-run to retry."
          : "Migration complete. Run `pipro` inside a project and pick the preset."}
      </Text>
    </Box>
  );
}

export function MigrateFlow({
  paths,
  pi,
  env,
  onExit,
}: {
  paths: Paths;
  pi: PiInfo;
  env?: Record<string, string>;
  onExit: (code: number) => void;
}) {
  const [items] = useState<MigrateItem[]>(() => listGlobalItems(paths));
  const [choices, setChoices] = useState<MigrateChoice[]>(() => items.map(() => "keep"));
  const [cursor, setCursor] = useState(0);
  const [step, setStep] = useState<Step>(() =>
    items.length === 0 ? { name: "nothing" } : { name: "choose" },
  );
  const [outputLines, setOutputLines] = useState<string[]>([]);

  useInput(
    (input, key) => {
      if (key.upArrow) setCursor((c) => Math.max(0, c - 1));
      else if (key.downArrow) setCursor((c) => Math.min(items.length - 1, c + 1));
      else if (input === " ")
        setChoices((prev) =>
          prev.map((choice, i) =>
            i === cursor ? CYCLE[(CYCLE.indexOf(choice) + 1) % CYCLE.length] : choice,
          ),
        );
      else if (key.return) setStep({ name: "name", choices });
      else if (key.escape) setStep({ name: "aborted" });
    },
    { isActive: step.name === "choose" },
  );

  useEffect(() => {
    if (step.name !== "applying") return;
    let cancelled = false;
    (async () => {
      const result = await applyMigration({
        plan: step.plan,
        paths,
        catalog: loadCatalog(paths),
        templates: loadTemplates(paths),
        pi,
        env,
        onOutput: (line) => setOutputLines((prev) => [...prev.slice(-9), line]),
      });
      if (!cancelled)
        setStep({ name: "receipt", backupDir: result.backupDir, failures: result.failures });
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step.name === "applying" ? step : null]);

  switch (step.name) {
    case "nothing": {
      return (
        <ExitSoon onExit={() => onExit(0)}>
          <Text>Nothing to migrate — global pi config has no packages or MCP servers.</Text>
        </ExitSoon>
      );
    }

    case "aborted": {
      return (
        <ExitSoon onExit={() => onExit(0)}>
          <Text>Cancelled — nothing changed.</Text>
        </ExitSoon>
      );
    }

    case "choose": {
      return (
        <Box flexDirection="column">
          <StepHeader title="migrate" />
          <Gutter>
            <Text dimColor>space cycles keep/local/drop · enter continue · esc cancel</Text>
          </Gutter>
          {items.map((item, i) => (
            <Box key={item.kind + item.id}>
              <Text color={i === cursor ? "cyan" : undefined}>
                {i === cursor ? "❯ " : "  "}
                {item.label}{" "}
              </Text>
              <Text
                color={choices[i] === "local" ? "green" : choices[i] === "drop" ? "red" : undefined}
                dimColor={choices[i] === "keep"}
              >
                [{choices[i]}]
              </Text>
            </Box>
          ))}
        </Box>
      );
    }

    case "name": {
      return (
        <Box flexDirection="column">
          <StepHeader title="migrate" />
          <InlineField
            label="Preset name"
            initial="my-defaults"
            onSubmit={(value) => {
              const templateName = value.trim() || "my-defaults";
              const plan: MigratePlan = {
                templateName,
                items: items.map((item, i) => ({ ...item, choice: step.choices[i] })),
              };
              setStep({ name: "review", plan });
            }}
            onCancel={() => setStep({ name: "choose" })}
          />
        </Box>
      );
    }

    case "review": {
      const preview = previewMigration(step.plan, paths, loadCatalog(paths));
      const movedOrDroppedMcpItems = step.plan.items.filter(
        (i) => i.kind === "mcp" && i.choice !== "keep",
      );
      const removes = [
        ...preview.removedSources.map((s) => `pi remove ${s}`),
        ...movedOrDroppedMcpItems.map((i) =>
          i.choice === "local" ? `mcp:${i.id} (moves into preset)` : `mcp:${i.id} (dropped)`,
        ),
      ];
      const adds = [
        ...preview.newEntries.map((e) => `${e.name} → your collection`),
        `preset "${preview.template.name}" ← ${preview.template.entries.join(", ") || "(empty)"}`,
      ];
      const notes = ["backup taken first", "undo anytime: pipro undo"];
      return (
        <Box flexDirection="column">
          <StepHeader title="review" />
          <PlanLines adds={adds} removes={removes} notes={notes} />
          <ConfirmLine
            label="Apply this migration?"
            onYes={() => setStep({ name: "applying", plan: step.plan })}
            onNo={() => setStep({ name: "aborted" })}
            onEscape={() => setStep({ name: "aborted" })}
          />
        </Box>
      );
    }

    case "applying": {
      return (
        <Box flexDirection="column">
          <StepHeader title="applying" />
          {outputLines.map((line, i) => (
            <Gutter key={i}>
              <Text dimColor>{line}</Text>
            </Gutter>
          ))}
        </Box>
      );
    }

    case "receipt": {
      return <Receipt backupDir={step.backupDir} failures={step.failures} onExit={onExit} />;
    }
  }
}
