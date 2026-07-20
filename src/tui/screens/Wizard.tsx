import React, { useEffect, useMemo, useState } from "react";
import { Box, Text } from "ink";
import type { Paths } from "../../core/paths.js";
import type { PiInfo } from "../../core/pi-cli.js";
import { loadCatalog, loadTemplates } from "../../core/store.js";
import { readProjectState } from "../../core/project.js";
import {
  computePlan,
  describeAction,
  matchProjectToCatalog,
  type PlanAction,
} from "../../core/plan.js";
import { applyPlan, type ApplyReport } from "../../core/apply.js";
import type { ProjectSettings, Template } from "../../core/schemas.js";
import { Menu } from "../components/Menu.js";
import { Picker, type PickerItem } from "../components/Picker.js";
import { Review } from "../components/Review.js";
import { StatusList } from "../components/StatusList.js";
import { SettingsForm } from "./SettingsForm.js";

type Step =
  | { name: "template" }
  | { name: "pick"; template?: Template }
  | { name: "settings"; entryIds: string[]; template?: Template }
  | { name: "review"; plan: PlanAction[] }
  | { name: "applying"; plan: PlanAction[] }
  | { name: "done"; reports: ApplyReport[] }
  | { name: "nothing" };

export function Wizard({
  mode,
  projectDir,
  paths,
  pi,
  env,
  onExit,
}: {
  mode: "new" | "add";
  projectDir: string;
  paths: Paths;
  pi: PiInfo;
  env?: Record<string, string>;
  onExit: () => void;
}) {
  const catalog = useMemo(() => loadCatalog(paths), [paths]);
  const templates = useMemo(() => loadTemplates(paths), [paths]);
  const initialState = useMemo(() => readProjectState(projectDir), [projectDir]);
  const match = useMemo(
    () => matchProjectToCatalog(catalog, initialState),
    [catalog, initialState],
  );

  const [step, setStep] = useState<Step>(() =>
    mode === "new" && templates.templates.length > 0 ? { name: "template" } : { name: "pick" },
  );
  const [outputLines, setOutputLines] = useState<string[]>([]);

  const pickerItems: PickerItem[] = useMemo(
    () =>
      catalog.entries.map((e) => ({
        id: e.id,
        name: e.name,
        description: e.description,
        categories: e.categories,
        favourite: e.favourite,
        note: e.type,
      })),
    [catalog],
  );

  useEffect(() => {
    if (step.name !== "applying") return;
    let cancelled = false;
    (async () => {
      const reports = await applyPlan({
        projectDir,
        plan: step.plan,
        paths,
        pi,
        env,
        onOutput: (line) => setOutputLines((prev) => [...prev.slice(-9), line]),
      });
      if (!cancelled) setStep({ name: "done", reports });
    })();
    return () => {
      cancelled = true;
    };
  }, [step.name]);

  if (catalog.entries.length === 0) {
    return (
      <ExitMessage onExit={onExit}>
        <Text>
          Your catalog is empty. Run <Text bold>pipro catalog</Text> to add entries first.
        </Text>
      </ExitMessage>
    );
  }

  switch (step.name) {
    case "template":
      return (
        <Menu
          title={`Create project: ${projectDir}`}
          items={[
            { id: "", label: "À la carte", description: "pick everything by hand" },
            ...templates.templates.map((t) => ({
              id: t.id,
              label: t.name,
              description: t.description || `${t.entries.length} entries`,
            })),
          ]}
          onSelect={(id) =>
            setStep({
              name: "pick",
              template: templates.templates.find((t) => t.id === id),
            })
          }
          onCancel={onExit}
        />
      );
    case "pick": {
      const initialChecked = step.template ? step.template.entries : match.checkedIds;
      return (
        <Box flexDirection="column">
          {match.unmanaged.packages.length > 0 || match.unmanaged.mcpKeys.length > 0 ? (
            <Box flexDirection="column" marginBottom={1}>
              <Text dimColor>
                Unmanaged (not in catalog, left untouched):{" "}
                {[...match.unmanaged.packages, ...match.unmanaged.mcpKeys.map((k) => `mcp:${k}`)].join(", ")}
              </Text>
              <Text dimColor>Tip: run `pipro harvest` to import project-born files.</Text>
            </Box>
          ) : null}
          <Picker
            title={mode === "new" ? `New project: ${projectDir}` : `Update project: ${projectDir}`}
            items={pickerItems}
            initialChecked={initialChecked}
            onSubmit={(entryIds) =>
              setStep({ name: "settings", entryIds, template: step.template })
            }
            onCancel={onExit}
          />
        </Box>
      );
    }
    case "settings":
      return (
        <SettingsForm
          initial={step.template?.settings ?? initialState.settings}
          onCancel={onExit}
          onDone={(settings: ProjectSettings) => {
            const merged = { ...step.template?.settings, ...settings };
            const state = readProjectState(projectDir);
            const plan = computePlan(
              catalog,
              state,
              { entryIds: step.entryIds, settings: merged },
              paths,
            );
            setStep(plan.length === 0 ? { name: "nothing" } : { name: "review", plan });
          }}
        />
      );
    case "review":
      return (
        <Review
          title={`About to change ${projectDir}:`}
          lines={step.plan.map(describeAction)}
          onConfirm={() => setStep({ name: "applying", plan: step.plan })}
          onCancel={onExit}
        />
      );
    case "applying":
      return (
        <Box flexDirection="column">
          <Text>Applying…</Text>
          {outputLines.map((line, i) => (
            <Text key={i} dimColor>
              {line}
            </Text>
          ))}
        </Box>
      );
    case "done": {
      const failed = step.reports.filter((r) => r.status === "failed").length;
      return (
        <ExitMessage onExit={onExit}>
          <StatusList
            items={step.reports.map((r) => ({
              label: describeAction(r.action),
              status: r.status,
              message: r.message,
            }))}
          />
          <Text>
            {failed === 0
              ? `Done. Project configured at ${projectDir}/.pi`
              : `Finished with ${failed} failure${failed === 1 ? "" : "s"} — re-run to retry.`}
          </Text>
        </ExitMessage>
      );
    }
    case "nothing":
      return (
        <ExitMessage onExit={onExit}>
          <Text>Nothing to do — project already matches your selection.</Text>
        </ExitMessage>
      );
  }
}

/** Renders children, then exits the app on the next tick so the final frame stays visible. */
function ExitMessage({ children, onExit }: { children: React.ReactNode; onExit: () => void }) {
  useEffect(() => {
    const t = setTimeout(onExit, 50);
    return () => clearTimeout(t);
  }, [onExit]);
  return <Box flexDirection="column">{children}</Box>;
}
