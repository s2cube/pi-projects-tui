import React, { useMemo, useState } from "react";
import { Box, Text, useInput } from "ink";
import type { Paths } from "../../core/paths.js";
import type { PiInfo } from "../../core/pi-cli.js";
import {
  applyMigration,
  listGlobalItems,
  previewMigration,
  type MigrateChoice,
  type MigratePlan,
} from "../../core/migrate.js";
import { loadCatalog, loadTemplates } from "../../core/store.js";
import { Form } from "../components/Form.js";
import { Review } from "../components/Review.js";
import { StatusList } from "../components/StatusList.js";

const CYCLE: MigrateChoice[] = ["keep", "local", "drop"];

type Step =
  | { name: "choose" }
  | { name: "template-name"; choices: MigrateChoice[] }
  | { name: "review"; plan: MigratePlan }
  | { name: "applying"; plan: MigratePlan }
  | { name: "done"; backupDir: string; failures: string[] };

export function MigrateScreen({
  paths,
  pi,
  env,
  onExit,
}: {
  paths: Paths;
  pi: PiInfo;
  env?: Record<string, string>;
  onExit: () => void;
}) {
  const items = useMemo(() => listGlobalItems(paths), [paths]);
  const [choices, setChoices] = useState<MigrateChoice[]>(() => items.map(() => "keep"));
  const [cursor, setCursor] = useState(0);
  const [step, setStep] = useState<Step>({ name: "choose" });
  const [outputLines, setOutputLines] = useState<string[]>([]);

  useInput(
    (input, key) => {
      if (step.name !== "choose") return;
      if (key.upArrow) setCursor((c) => Math.max(0, c - 1));
      else if (key.downArrow) setCursor((c) => Math.min(items.length - 1, c + 1));
      else if (input === " ")
        setChoices((prev) =>
          prev.map((choice, i) =>
            i === cursor ? CYCLE[(CYCLE.indexOf(choice) + 1) % CYCLE.length] : choice,
          ),
        );
      else if (key.return) setStep({ name: "template-name", choices });
      else if (key.escape) onExit();
    },
    { isActive: step.name === "choose" },
  );

  React.useEffect(() => {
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
        setStep({ name: "done", backupDir: result.backupDir, failures: result.failures });
    })();
    return () => {
      cancelled = true;
    };
  }, [step.name]);

  if (items.length === 0) {
    return (
      <ExitSoon onExit={onExit}>
        <Text>Nothing to migrate — global pi config has no packages or MCP servers.</Text>
      </ExitSoon>
    );
  }

  switch (step.name) {
    case "choose":
      return (
        <Box flexDirection="column">
          <Box marginBottom={1}>
            <Text bold>Migrate global config — space cycles keep/local/drop</Text>
          </Box>
          {items.map((item, i) => (
            <Box key={item.id + item.kind}>
              <Text color={i === cursor ? "cyan" : undefined}>
                {i === cursor ? "❯ " : "  "}
                {item.label}{" "}
              </Text>
              <Text
                color={
                  choices[i] === "local" ? "green" : choices[i] === "drop" ? "red" : undefined
                }
                dimColor={choices[i] === "keep"}
              >
                [{choices[i]}]
              </Text>
            </Box>
          ))}
          <Box marginTop={1}>
            <Text dimColor>
              keep = stays global · local = moves into a template · drop = removed entirely
            </Text>
            <Text dimColor> · enter continue · esc back</Text>
          </Box>
        </Box>
      );

    case "template-name":
      return (
        <Form
          title="Name for the template holding the per-project items"
          fields={[
            {
              key: "name",
              label: "Template name",
              initial: "my-defaults",
              validate: (v) => (v.trim() ? undefined : "name is required"),
            },
          ]}
          onCancel={onExit}
          onDone={(v) => {
            const plan: MigratePlan = {
              templateName: v.name.trim(),
              items: items.map((item, i) => ({ ...item, choice: step.choices[i] })),
            };
            setStep({ name: "review", plan });
          }}
        />
      );

    case "review": {
      const preview = previewMigration(step.plan, paths, loadCatalog(paths));
      const localItems = step.plan.items.filter((i) => i.choice === "local");
      const dropItems = step.plan.items.filter((i) => i.choice === "drop");
      return (
        <Review
          title="Migration plan (a backup is taken first):"
          lines={[
            ...preview.removedSources.map((s) => `pi remove ${s}   (global)`),
            ...dropItems
              .filter((i) => i.kind === "mcp")
              .map((i) => `remove global MCP server "${i.id}"`),
            ...localItems
              .filter((i) => i.kind === "mcp")
              .map((i) => `move global MCP server "${i.id}" into template`),
            `template "${preview.template.name}" ← ${preview.template.entries.join(", ") || "(empty)"}`,
            ...preview.newEntries.map((e) => `new catalog entry "${e.id}"`),
            `undo anytime with: pipro migrate --undo`,
          ]}
          onConfirm={() => setStep({ name: "applying", plan: step.plan })}
          onCancel={onExit}
        />
      );
    }

    case "applying":
      return (
        <Box flexDirection="column">
          <Text>Migrating…</Text>
          {outputLines.map((line, i) => (
            <Text key={i} dimColor>
              {line}
            </Text>
          ))}
        </Box>
      );

    case "done":
      return (
        <ExitSoon onExit={onExit}>
          <StatusList
            items={[
              { label: `Backup saved to ${step.backupDir}`, status: "done" },
              ...step.failures.map((f) => ({ label: f, status: "failed" as const })),
            ]}
          />
          <Text>
            {step.failures.length === 0
              ? "Migration complete. Run `pipro add` inside each project and pick the template."
              : "Migration finished with failures — backup is intact, `pipro migrate --undo` restores it."}
          </Text>
        </ExitSoon>
      );
  }
}

function ExitSoon({ children, onExit }: { children: React.ReactNode; onExit: () => void }) {
  React.useEffect(() => {
    const t = setTimeout(onExit, 50);
    return () => clearTimeout(t);
  }, [onExit]);
  return <Box flexDirection="column">{children}</Box>;
}
