export interface NpmSearchResult {
  name: string;
  description: string;
  version: string;
  date: string;
}

/** Searches npm for packages carrying the pi-package keyword. Discovery only. */
export async function searchPiPackages(
  text: string,
  fetchFn: typeof fetch = fetch,
): Promise<NpmSearchResult[]> {
  const query = text.trim() ? `keywords:pi-package ${text.trim()}` : "keywords:pi-package";
  const url = `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(query)}&size=25`;
  let response: Response;
  try {
    response = await fetchFn(url);
  } catch (err) {
    throw new Error(
      `Could not reach the npm registry (${(err as Error).message}). Check your connection and try again.`,
    );
  }
  if (!response.ok) {
    throw new Error(`npm registry responded with ${response.status}. Try again later.`);
  }
  const body = (await response.json()) as {
    objects?: Array<{ package?: Partial<NpmSearchResult> }>;
  };
  return (body.objects ?? []).map((o) => ({
    name: o.package?.name ?? "",
    description: o.package?.description ?? "",
    version: o.package?.version ?? "",
    date: o.package?.date ?? "",
  }));
}
