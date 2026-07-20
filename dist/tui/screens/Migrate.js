import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React, { useMemo, useState } from "react";
import { Box, Text, useInput } from "ink";
import { applyMigration, listGlobalItems, previewMigration, } from "../../core/migrate.js";
import { loadCatalog, loadTemplates } from "../../core/store.js";
import { Form } from "../components/Form.js";
import { Review } from "../components/Review.js";
import { StatusList } from "../components/StatusList.js";
const CYCLE = ["keep", "local", "drop"];
export function MigrateScreen({ paths, pi, env, onExit, }) {
    const items = useMemo(() => listGlobalItems(paths), [paths]);
    const [choices, setChoices] = useState(() => items.map(() => "keep"));
    const [cursor, setCursor] = useState(0);
    const [step, setStep] = useState({ name: "choose" });
    const [outputLines, setOutputLines] = useState([]);
    useInput((input, key) => {
        if (step.name !== "choose")
            return;
        if (key.upArrow)
            setCursor((c) => Math.max(0, c - 1));
        else if (key.downArrow)
            setCursor((c) => Math.min(items.length - 1, c + 1));
        else if (input === " ")
            setChoices((prev) => prev.map((choice, i) => i === cursor ? CYCLE[(CYCLE.indexOf(choice) + 1) % CYCLE.length] : choice));
        else if (key.return)
            setStep({ name: "template-name", choices });
        else if (key.escape)
            onExit();
    }, { isActive: step.name === "choose" });
    React.useEffect(() => {
        if (step.name !== "applying")
            return;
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
        return (_jsx(ExitSoon, { onExit: onExit, children: _jsx(Text, { children: "Nothing to migrate \u2014 global pi config has no packages or MCP servers." }) }));
    }
    switch (step.name) {
        case "choose":
            return (_jsxs(Box, { flexDirection: "column", children: [_jsx(Box, { marginBottom: 1, children: _jsx(Text, { bold: true, children: "Migrate global config \u2014 space cycles keep/local/drop" }) }), items.map((item, i) => (_jsxs(Box, { children: [_jsxs(Text, { color: i === cursor ? "cyan" : undefined, children: [i === cursor ? "❯ " : "  ", item.label, " "] }), _jsxs(Text, { color: choices[i] === "local" ? "green" : choices[i] === "drop" ? "red" : undefined, dimColor: choices[i] === "keep", children: ["[", choices[i], "]"] })] }, item.id + item.kind))), _jsxs(Box, { marginTop: 1, children: [_jsx(Text, { dimColor: true, children: "keep = stays global \u00B7 local = moves into a template \u00B7 drop = removed entirely" }), _jsx(Text, { dimColor: true, children: " \u00B7 enter continue \u00B7 esc back" })] })] }));
        case "template-name":
            return (_jsx(Form, { title: "Name for the template holding the per-project items", fields: [
                    {
                        key: "name",
                        label: "Template name",
                        initial: "my-defaults",
                        validate: (v) => (v.trim() ? undefined : "name is required"),
                    },
                ], onCancel: onExit, onDone: (v) => {
                    const plan = {
                        templateName: v.name.trim(),
                        items: items.map((item, i) => ({ ...item, choice: step.choices[i] })),
                    };
                    setStep({ name: "review", plan });
                } }));
        case "review": {
            const preview = previewMigration(step.plan, paths, loadCatalog(paths));
            const localItems = step.plan.items.filter((i) => i.choice === "local");
            const dropItems = step.plan.items.filter((i) => i.choice === "drop");
            return (_jsx(Review, { title: "Migration plan (a backup is taken first):", lines: [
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
                ], onConfirm: () => setStep({ name: "applying", plan: step.plan }), onCancel: onExit }));
        }
        case "applying":
            return (_jsxs(Box, { flexDirection: "column", children: [_jsx(Text, { children: "Migrating\u2026" }), outputLines.map((line, i) => (_jsx(Text, { dimColor: true, children: line }, i)))] }));
        case "done":
            return (_jsxs(ExitSoon, { onExit: onExit, children: [_jsx(StatusList, { items: [
                            { label: `Backup saved to ${step.backupDir}`, status: "done" },
                            ...step.failures.map((f) => ({ label: f, status: "failed" })),
                        ] }), _jsx(Text, { children: step.failures.length === 0
                            ? "Migration complete. Run `pipro add` inside each project and pick the template."
                            : "Migration finished with failures — backup is intact, `pipro migrate --undo` restores it." })] }));
    }
}
function ExitSoon({ children, onExit }) {
    React.useEffect(() => {
        const t = setTimeout(onExit, 50);
        return () => clearTimeout(t);
    }, [onExit]);
    return _jsx(Box, { flexDirection: "column", children: children });
}
