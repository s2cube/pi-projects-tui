import React, { useState } from "react";
import path from "node:path";
import type { Paths } from "../../core/paths.js";
import type { PiInfo } from "../../core/pi-cli.js";
import { Menu } from "../components/Menu.js";
import { TextField } from "../components/TextField.js";
import { Wizard } from "./Wizard.js";
import { CatalogScreen } from "./Catalog.js";
import { TemplatesScreen } from "./Templates.js";
import { HarvestScreen } from "./Harvest.js";
import { MigrateScreen } from "./Migrate.js";

type Screen =
  | { name: "menu" }
  | { name: "new-dir" }
  | { name: "wizard"; mode: "new" | "add"; projectDir: string }
  | { name: "catalog" }
  | { name: "templates" }
  | { name: "harvest" }
  | { name: "migrate" };

export function Home({
  paths,
  pi,
  cwd,
  env,
  onQuit,
}: {
  paths: Paths;
  pi: PiInfo;
  cwd: string;
  env?: Record<string, string>;
  onQuit: () => void;
}) {
  const [screen, setScreen] = useState<Screen>({ name: "menu" });
  const backHome = () => setScreen({ name: "menu" });

  switch (screen.name) {
    case "menu":
      return (
        <Menu
          title="pipro — pi project config manager"
          items={[
            { id: "new", label: "New project", description: "create a dir with a .pi config" },
            { id: "add", label: "Add to current project", description: cwd },
            { id: "harvest", label: "Harvest", description: "save project-born files to catalog" },
            { id: "catalog", label: "Catalog", description: "browse & edit entries" },
            { id: "templates", label: "Templates", description: "manage presets" },
            { id: "migrate", label: "Migrate", description: "move global config per-project" },
            { id: "quit", label: "Quit" },
          ]}
          onSelect={(id) => {
            if (id === "new") setScreen({ name: "new-dir" });
            else if (id === "add") setScreen({ name: "wizard", mode: "add", projectDir: cwd });
            else if (id === "harvest") setScreen({ name: "harvest" });
            else if (id === "catalog") setScreen({ name: "catalog" });
            else if (id === "templates") setScreen({ name: "templates" });
            else if (id === "migrate") setScreen({ name: "migrate" });
            else onQuit();
          }}
          onCancel={onQuit}
        />
      );
    case "new-dir":
      return (
        <TextField
          label="Project directory"
          placeholder="./my-project"
          onCancel={backHome}
          onSubmit={(dir) => {
            if (!dir.trim()) return;
            setScreen({
              name: "wizard",
              mode: "new",
              projectDir: path.resolve(cwd, dir.trim()),
            });
          }}
        />
      );
    case "wizard":
      return (
        <Wizard
          mode={screen.mode}
          projectDir={screen.projectDir}
          paths={paths}
          pi={pi}
          env={env}
          onExit={backHome}
        />
      );
    case "catalog":
      return <CatalogScreen paths={paths} onExit={backHome} />;
    case "templates":
      return <TemplatesScreen paths={paths} projectDir={cwd} onExit={backHome} />;
    case "harvest":
      return <HarvestScreen paths={paths} projectDir={cwd} onExit={backHome} />;
    case "migrate":
      return <MigrateScreen paths={paths} pi={pi} env={env} onExit={backHome} />;
  }
}
