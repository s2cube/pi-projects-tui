import React, { useMemo, useState } from "react";
import { Box, Text } from "ink";
import path from "node:path";
import type { Paths } from "../../core/paths.js";
import {
  findHarvestCandidates,
  harvestCandidate,
  type HarvestCandidate,
} from "../../core/harvest.js";
import { loadCatalog, saveCatalog } from "../../core/store.js";
import type { Catalog } from "../../core/schemas.js";
import { Picker } from "../components/Picker.js";
import { Form } from "../components/Form.js";
import { StatusList, type StatusItem } from "../components/StatusList.js";

const SLUG = /^[a-z0-9][a-z0-9._-]*$/;

function suggestId(candidate: HarvestCandidate): string {
  const base = path.basename(candidate.relPath).replace(/\.(ts|js|md|json)$/, "");
  return (
    base
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^[-.]+|[-.]+$/g, "") || "asset"
  );
}

type Step =
  | { name: "pick" }
  | { name: "meta"; queue: HarvestCandidate[]; index: number; results: StatusItem[]; catalog: Catalog }
  | { name: "done"; results: StatusItem[] };

export function HarvestScreen({
  paths,
  projectDir,
  onExit,
}: {
  paths: Paths;
  projectDir: string;
  onExit: () => void;
}) {
  const candidates = useMemo(() => findHarvestCandidates(projectDir), [projectDir]);
  const [step, setStep] = useState<Step>({ name: "pick" });

  if (candidates.length === 0) {
    return (
      <ExitSoon onExit={onExit}>
        <Text>
          Nothing to harvest — no unmanaged files under {projectDir}/.pi resource dirs.
        </Text>
      </ExitSoon>
    );
  }

  switch (step.name) {
    case "pick":
      return (
        <Picker
          title={`Harvest from ${projectDir}/.pi — pick what to save to your catalog`}
          items={candidates.map((c) => ({
            id: c.relPath,
            name: c.relPath,
            note: c.resourceDir + (c.isDir ? "/" : ""),
          }))}
          onCancel={onExit}
          onSubmit={(relPaths) => {
            const queue = candidates.filter((c) => relPaths.includes(c.relPath));
            if (queue.length === 0) return onExit();
            setStep({
              name: "meta",
              queue,
              index: 0,
              results: [],
              catalog: loadCatalog(paths),
            });
          }}
        />
      );

    case "meta": {
      const candidate = step.queue[step.index];
      return (
        <Form
          title={`Harvest ${candidate.relPath} (${step.index + 1}/${step.queue.length})`}
          fields={[
            {
              key: "id",
              label: "Id (slug)",
              initial: suggestId(candidate),
              validate: (v) =>
                SLUG.test(v) ? undefined : "must be a lowercase slug (a-z, 0-9, ., _, -)",
            },
            { key: "name", label: "Name", initial: suggestId(candidate) },
            { key: "description", label: "Description" },
            { key: "categories", label: "Categories (comma-separated)", initial: candidate.resourceDir },
          ]}
          onCancel={onExit}
          onDone={(v) => {
            const meta = {
              id: v.id,
              name: v.name || v.id,
              description: v.description,
              categories: v.categories
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
              favourite: false,
            };
            const { catalog, changed } = harvestCandidate(
              projectDir,
              candidate,
              meta,
              paths,
              step.catalog,
            );
            const results: StatusItem[] = [
              ...step.results,
              {
                label: `${candidate.relPath} → catalog "${meta.id}"`,
                status: "done",
                message: changed ? "library updated" : "unchanged",
              },
            ];
            if (step.index + 1 < step.queue.length) {
              setStep({ ...step, index: step.index + 1, results, catalog });
            } else {
              saveCatalog(paths, catalog);
              setStep({ name: "done", results });
            }
          }}
        />
      );
    }

    case "done":
      return (
        <ExitSoon onExit={onExit}>
          <StatusList items={step.results} />
          <Text>
            Harvested {step.results.length} item{step.results.length === 1 ? "" : "s"}. They are
            now available in `pipro new` / `pipro add`.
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
