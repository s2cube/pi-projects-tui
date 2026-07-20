import React, { useMemo } from "react";
import { Text } from "ink";
import type { Paths } from "../../core/paths.js";
import { seedCandidates, applySeed } from "../../core/seed.js";
import { saveCatalog } from "../../core/store.js";
import { Review } from "../components/Review.js";

/**
 * First launch: offer to import the global pi config as catalog entries.
 * Declining still writes an empty catalog so the offer is not repeated.
 */
export function FirstRun({ paths, onDone }: { paths: Paths; onDone: () => void }) {
  const candidates = useMemo(() => seedCandidates(paths, { entries: [] }), [paths]);

  React.useEffect(() => {
    if (candidates.length === 0) {
      saveCatalog(paths, { entries: [] });
      onDone();
    }
  }, [candidates.length]);

  if (candidates.length === 0) return <Text>Setting up an empty catalog…</Text>;

  return (
    <Review
      title="Welcome to pipro! Import your current global pi setup into the catalog?"
      lines={candidates.map(
        (e) => `${e.id}  (${e.type})  categories: ${e.categories.join(", ")}`,
      )}
      onConfirm={() => {
        applySeed(paths, { entries: [] }, candidates);
        onDone();
      }}
      onCancel={() => {
        saveCatalog(paths, { entries: [] });
        onDone();
      }}
    />
  );
}
