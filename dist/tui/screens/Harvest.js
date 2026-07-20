import { jsxs as _jsxs, jsx as _jsx } from "react/jsx-runtime";
import React, { useMemo, useState } from "react";
import { Box, Text } from "ink";
import path from "node:path";
import { findHarvestCandidates, harvestCandidate, } from "../../core/harvest.js";
import { loadCatalog, saveCatalog } from "../../core/store.js";
import { Picker } from "../components/Picker.js";
import { Form } from "../components/Form.js";
import { StatusList } from "../components/StatusList.js";
const SLUG = /^[a-z0-9][a-z0-9._-]*$/;
function suggestId(candidate) {
    const base = path.basename(candidate.relPath).replace(/\.(ts|js|md|json)$/, "");
    return (base
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, "-")
        .replace(/^[-.]+|[-.]+$/g, "") || "asset");
}
export function HarvestScreen({ paths, projectDir, onExit, }) {
    const candidates = useMemo(() => findHarvestCandidates(projectDir), [projectDir]);
    const [step, setStep] = useState({ name: "pick" });
    if (candidates.length === 0) {
        return (_jsx(ExitSoon, { onExit: onExit, children: _jsxs(Text, { children: ["Nothing to harvest \u2014 no unmanaged files under ", projectDir, "/.pi resource dirs."] }) }));
    }
    switch (step.name) {
        case "pick":
            return (_jsx(Picker, { title: `Harvest from ${projectDir}/.pi — pick what to save to your catalog`, items: candidates.map((c) => ({
                    id: c.relPath,
                    name: c.relPath,
                    note: c.resourceDir + (c.isDir ? "/" : ""),
                })), onCancel: onExit, onSubmit: (relPaths) => {
                    const queue = candidates.filter((c) => relPaths.includes(c.relPath));
                    if (queue.length === 0)
                        return onExit();
                    setStep({
                        name: "meta",
                        queue,
                        index: 0,
                        results: [],
                        catalog: loadCatalog(paths),
                    });
                } }));
        case "meta": {
            const candidate = step.queue[step.index];
            return (_jsx(Form, { title: `Harvest ${candidate.relPath} (${step.index + 1}/${step.queue.length})`, fields: [
                    {
                        key: "id",
                        label: "Id (slug)",
                        initial: suggestId(candidate),
                        validate: (v) => SLUG.test(v) ? undefined : "must be a lowercase slug (a-z, 0-9, ., _, -)",
                    },
                    { key: "name", label: "Name", initial: suggestId(candidate) },
                    { key: "description", label: "Description" },
                    { key: "categories", label: "Categories (comma-separated)", initial: candidate.resourceDir },
                ], onCancel: onExit, onDone: (v) => {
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
                    const { catalog, changed } = harvestCandidate(projectDir, candidate, meta, paths, step.catalog);
                    const results = [
                        ...step.results,
                        {
                            label: `${candidate.relPath} → catalog "${meta.id}"`,
                            status: "done",
                            message: changed ? "library updated" : "unchanged",
                        },
                    ];
                    if (step.index + 1 < step.queue.length) {
                        setStep({ ...step, index: step.index + 1, results, catalog });
                    }
                    else {
                        saveCatalog(paths, catalog);
                        setStep({ name: "done", results });
                    }
                } }));
        }
        case "done":
            return (_jsxs(ExitSoon, { onExit: onExit, children: [_jsx(StatusList, { items: step.results }), _jsxs(Text, { children: ["Harvested ", step.results.length, " item", step.results.length === 1 ? "" : "s", ". They are now available in `pipro new` / `pipro add`."] })] }));
    }
}
function ExitSoon({ children, onExit }) {
    React.useEffect(() => {
        const t = setTimeout(onExit, 50);
        return () => clearTimeout(t);
    }, [onExit]);
    return _jsx(Box, { flexDirection: "column", children: children });
}
