import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useMemo, useState } from "react";
import { Box, Text } from "ink";
import { loadCatalog, loadTemplates } from "../../core/store.js";
import { readProjectState } from "../../core/project.js";
import { computePlan, describeAction, matchProjectToCatalog, } from "../../core/plan.js";
import { applyPlan } from "../../core/apply.js";
import { Menu } from "../components/Menu.js";
import { Picker } from "../components/Picker.js";
import { Review } from "../components/Review.js";
import { StatusList } from "../components/StatusList.js";
import { SettingsForm } from "./SettingsForm.js";
export function Wizard({ mode, projectDir, paths, pi, env, onExit, }) {
    const catalog = useMemo(() => loadCatalog(paths), [paths]);
    const templates = useMemo(() => loadTemplates(paths), [paths]);
    const initialState = useMemo(() => readProjectState(projectDir), [projectDir]);
    const match = useMemo(() => matchProjectToCatalog(catalog, initialState), [catalog, initialState]);
    const [step, setStep] = useState(() => mode === "new" && templates.templates.length > 0 ? { name: "template" } : { name: "pick" });
    const [outputLines, setOutputLines] = useState([]);
    const pickerItems = useMemo(() => catalog.entries.map((e) => ({
        id: e.id,
        name: e.name,
        description: e.description,
        categories: e.categories,
        favourite: e.favourite,
        note: e.type,
    })), [catalog]);
    useEffect(() => {
        if (step.name !== "applying")
            return;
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
            if (!cancelled)
                setStep({ name: "done", reports });
        })();
        return () => {
            cancelled = true;
        };
    }, [step.name]);
    if (catalog.entries.length === 0) {
        return (_jsx(ExitMessage, { onExit: onExit, children: _jsxs(Text, { children: ["Your catalog is empty. Run ", _jsx(Text, { bold: true, children: "pipro catalog" }), " to add entries first."] }) }));
    }
    switch (step.name) {
        case "template":
            return (_jsx(Menu, { title: `Create project: ${projectDir}`, items: [
                    { id: "", label: "À la carte", description: "pick everything by hand" },
                    ...templates.templates.map((t) => ({
                        id: t.id,
                        label: t.name,
                        description: t.description || `${t.entries.length} entries`,
                    })),
                ], onSelect: (id) => setStep({
                    name: "pick",
                    template: templates.templates.find((t) => t.id === id),
                }), onCancel: onExit }));
        case "pick": {
            const initialChecked = step.template ? step.template.entries : match.checkedIds;
            return (_jsxs(Box, { flexDirection: "column", children: [match.unmanaged.packages.length > 0 || match.unmanaged.mcpKeys.length > 0 ? (_jsxs(Box, { flexDirection: "column", marginBottom: 1, children: [_jsxs(Text, { dimColor: true, children: ["Unmanaged (not in catalog, left untouched):", " ", [...match.unmanaged.packages, ...match.unmanaged.mcpKeys.map((k) => `mcp:${k}`)].join(", ")] }), _jsx(Text, { dimColor: true, children: "Tip: run `pipro harvest` to import project-born files." })] })) : null, _jsx(Picker, { title: mode === "new" ? `New project: ${projectDir}` : `Update project: ${projectDir}`, items: pickerItems, initialChecked: initialChecked, onSubmit: (entryIds) => setStep({ name: "settings", entryIds, template: step.template }), onCancel: onExit })] }));
        }
        case "settings":
            return (_jsx(SettingsForm, { initial: step.template?.settings ?? initialState.settings, onCancel: onExit, onDone: (settings) => {
                    const merged = { ...step.template?.settings, ...settings };
                    const state = readProjectState(projectDir);
                    const plan = computePlan(catalog, state, { entryIds: step.entryIds, settings: merged }, paths);
                    setStep(plan.length === 0 ? { name: "nothing" } : { name: "review", plan });
                } }));
        case "review":
            return (_jsx(Review, { title: `About to change ${projectDir}:`, lines: step.plan.map(describeAction), onConfirm: () => setStep({ name: "applying", plan: step.plan }), onCancel: onExit }));
        case "applying":
            return (_jsxs(Box, { flexDirection: "column", children: [_jsx(Text, { children: "Applying\u2026" }), outputLines.map((line, i) => (_jsx(Text, { dimColor: true, children: line }, i)))] }));
        case "done": {
            const failed = step.reports.filter((r) => r.status === "failed").length;
            return (_jsxs(ExitMessage, { onExit: onExit, children: [_jsx(StatusList, { items: step.reports.map((r) => ({
                            label: describeAction(r.action),
                            status: r.status,
                            message: r.message,
                        })) }), _jsx(Text, { children: failed === 0
                            ? `Done. Project configured at ${projectDir}/.pi`
                            : `Finished with ${failed} failure${failed === 1 ? "" : "s"} — re-run to retry.` })] }));
        }
        case "nothing":
            return (_jsx(ExitMessage, { onExit: onExit, children: _jsx(Text, { children: "Nothing to do \u2014 project already matches your selection." }) }));
    }
}
/** Renders children, then exits the app on the next tick so the final frame stays visible. */
function ExitMessage({ children, onExit }) {
    useEffect(() => {
        const t = setTimeout(onExit, 50);
        return () => clearTimeout(t);
    }, [onExit]);
    return _jsx(Box, { flexDirection: "column", children: children });
}
