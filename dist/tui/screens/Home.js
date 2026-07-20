import { jsx as _jsx } from "react/jsx-runtime";
import { useState } from "react";
import path from "node:path";
import { Menu } from "../components/Menu.js";
import { TextField } from "../components/TextField.js";
import { Wizard } from "./Wizard.js";
import { CatalogScreen } from "./Catalog.js";
import { TemplatesScreen } from "./Templates.js";
import { HarvestScreen } from "./Harvest.js";
import { MigrateScreen } from "./Migrate.js";
export function Home({ paths, pi, cwd, env, onQuit, }) {
    const [screen, setScreen] = useState({ name: "menu" });
    const backHome = () => setScreen({ name: "menu" });
    switch (screen.name) {
        case "menu":
            return (_jsx(Menu, { title: "pipro \u2014 pi project config manager", items: [
                    { id: "new", label: "New project", description: "create a dir with a .pi config" },
                    { id: "add", label: "Add to current project", description: cwd },
                    { id: "harvest", label: "Harvest", description: "save project-born files to catalog" },
                    { id: "catalog", label: "Catalog", description: "browse & edit entries" },
                    { id: "templates", label: "Templates", description: "manage presets" },
                    { id: "migrate", label: "Migrate", description: "move global config per-project" },
                    { id: "quit", label: "Quit" },
                ], onSelect: (id) => {
                    if (id === "new")
                        setScreen({ name: "new-dir" });
                    else if (id === "add")
                        setScreen({ name: "wizard", mode: "add", projectDir: cwd });
                    else if (id === "harvest")
                        setScreen({ name: "harvest" });
                    else if (id === "catalog")
                        setScreen({ name: "catalog" });
                    else if (id === "templates")
                        setScreen({ name: "templates" });
                    else if (id === "migrate")
                        setScreen({ name: "migrate" });
                    else
                        onQuit();
                }, onCancel: onQuit }));
        case "new-dir":
            return (_jsx(TextField, { label: "Project directory", placeholder: "./my-project", onCancel: backHome, onSubmit: (dir) => {
                    if (!dir.trim())
                        return;
                    setScreen({
                        name: "wizard",
                        mode: "new",
                        projectDir: path.resolve(cwd, dir.trim()),
                    });
                } }));
        case "wizard":
            return (_jsx(Wizard, { mode: screen.mode, projectDir: screen.projectDir, paths: paths, pi: pi, env: env, onExit: backHome }));
        case "catalog":
            return _jsx(CatalogScreen, { paths: paths, onExit: backHome });
        case "templates":
            return _jsx(TemplatesScreen, { paths: paths, projectDir: cwd, onExit: backHome });
        case "harvest":
            return _jsx(HarvestScreen, { paths: paths, projectDir: cwd, onExit: backHome });
        case "migrate":
            return _jsx(MigrateScreen, { paths: paths, pi: pi, env: env, onExit: backHome });
    }
}
