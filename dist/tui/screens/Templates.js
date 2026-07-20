import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React, { useState } from "react";
import { Box, Text } from "ink";
import { loadCatalog, loadTemplates, removeTemplate, saveTemplates, templateWarnings, upsertTemplate, } from "../../core/store.js";
import { readProjectState } from "../../core/project.js";
import { matchProjectToCatalog } from "../../core/plan.js";
import { Menu } from "../components/Menu.js";
import { Form } from "../components/Form.js";
import { Picker } from "../components/Picker.js";
import { Review } from "../components/Review.js";
import { SettingsForm } from "./SettingsForm.js";
const SLUG = /^[a-z0-9][a-z0-9._-]*$/;
export function TemplatesScreen({ paths, projectDir, onExit, }) {
    const catalog = React.useMemo(() => loadCatalog(paths), [paths]);
    const [templates, setTemplates] = useState(() => loadTemplates(paths));
    const [step, setStep] = useState({ name: "list" });
    const persist = (next) => {
        saveTemplates(paths, next);
        setTemplates(next);
    };
    const pickerItems = catalog.entries.map((e) => ({
        id: e.id,
        name: e.name,
        description: e.description,
        categories: e.categories,
        favourite: e.favourite,
        note: e.type,
    }));
    switch (step.name) {
        case "list":
            return (_jsx(Menu, { title: "Templates", items: [
                    ...templates.templates.map((t) => ({
                        id: `t:${t.id}`,
                        label: t.name,
                        description: t.description ||
                            `${t.entries.length} entries` +
                                (templateWarnings(t, catalog).length > 0 ? " ⚠ has missing entries" : ""),
                    })),
                    { id: "new", label: "[ New template ]" },
                    { id: "save-current", label: "[ Save current project as template ]" },
                    { id: "back", label: "[ Back ]" },
                ], onSelect: (id) => {
                    if (id === "new")
                        setStep({ name: "new-meta" });
                    else if (id === "save-current") {
                        const state = readProjectState(projectDir);
                        const match = matchProjectToCatalog(catalog, state);
                        setStep({
                            name: "new-meta",
                            prefillEntries: match.checkedIds,
                            prefillSettings: state.settings,
                        });
                    }
                    else if (id === "back")
                        onExit();
                    else
                        setStep({ name: "template", id: id.slice(2) });
                }, onCancel: onExit }));
        case "template": {
            const t = templates.templates.find((x) => x.id === step.id);
            const warnings = templateWarnings(t, catalog);
            return (_jsxs(Box, { flexDirection: "column", children: [warnings.map((w) => (_jsxs(Text, { color: "yellow", children: ["\u26A0 ", w] }, w))), _jsx(Menu, { title: `${t.name} — ${t.entries.length} entries${t.settings ? `, defaults: ${Object.values(t.settings).join("/")}` : ""}`, items: [
                            { id: "edit", label: "Edit entries + settings" },
                            { id: "delete", label: "Delete template" },
                            { id: "back", label: "[ Back ]" },
                        ], onSelect: (id) => {
                            if (id === "edit")
                                setStep({
                                    name: "new-entries",
                                    meta: { id: t.id, name: t.name, description: t.description },
                                    prefillEntries: t.entries,
                                    prefillSettings: t.settings,
                                });
                            else if (id === "delete")
                                setStep({ name: "confirm-delete", id: t.id });
                            else
                                setStep({ name: "list" });
                        }, onCancel: () => setStep({ name: "list" }) })] }));
        }
        case "new-meta":
            return (_jsx(Form, { title: "Template details", fields: [
                    {
                        key: "id",
                        label: "Id (slug)",
                        validate: (v) => SLUG.test(v) ? undefined : "must be a lowercase slug (a-z, 0-9, ., _, -)",
                    },
                    { key: "name", label: "Name" },
                    { key: "description", label: "Description" },
                ], onCancel: () => setStep({ name: "list" }), onDone: (v) => setStep({
                    name: "new-entries",
                    meta: { id: v.id, name: v.name || v.id, description: v.description },
                    prefillEntries: step.prefillEntries,
                    prefillSettings: step.prefillSettings,
                }) }));
        case "new-entries":
            return (_jsx(Picker, { title: `Entries for template "${step.meta.name}"`, items: pickerItems, initialChecked: step.prefillEntries ?? [], onCancel: () => setStep({ name: "list" }), onSubmit: (entries) => setStep({
                    name: "new-settings",
                    meta: step.meta,
                    entries,
                    prefillSettings: step.prefillSettings,
                }) }));
        case "new-settings":
            return (_jsx(SettingsForm, { initial: step.prefillSettings ?? {}, onCancel: () => setStep({ name: "list" }), onDone: (settings) => {
                    const template = {
                        id: step.meta.id,
                        name: step.meta.name,
                        description: step.meta.description,
                        entries: step.entries,
                        settings: Object.keys(settings).length > 0 ? settings : undefined,
                    };
                    persist(upsertTemplate(templates, template));
                    setStep({ name: "list" });
                } }));
        case "confirm-delete":
            return (_jsx(Review, { title: `Delete template "${step.id}"?`, lines: ["Catalog entries are not affected."], onConfirm: () => {
                    persist(removeTemplate(templates, step.id));
                    setStep({ name: "list" });
                }, onCancel: () => setStep({ name: "template", id: step.id }) }));
    }
}
