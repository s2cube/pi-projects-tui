import { describe, it, expect } from "vitest";
import { searchPiPackages } from "../../src/core/npm-search.js";

const fixture = {
  objects: [
    {
      package: {
        name: "pi-subagents",
        description: "Subagents for pi",
        version: "0.35.1",
        date: "2026-06-01T00:00:00.000Z",
      },
    },
    {
      package: {
        name: "@howaboua/pi-skills",
        description: "all Howaboua Pi skills",
        version: "0.0.10",
        date: "2026-07-16T11:41:57.154Z",
      },
    },
  ],
};

describe("searchPiPackages", () => {
  it("queries the npm registry with the pi-package keyword", async () => {
    let requested = "";
    const fetchFn = (async (url: string) => {
      requested = url;
      return { ok: true, json: async () => fixture } as Response;
    }) as unknown as typeof fetch;
    const results = await searchPiPackages("skills", fetchFn);
    expect(requested).toBe(
      "https://registry.npmjs.org/-/v1/search?text=keywords%3Api-package%20skills&size=25",
    );
    expect(results).toEqual([
      {
        name: "pi-subagents",
        description: "Subagents for pi",
        version: "0.35.1",
        date: "2026-06-01T00:00:00.000Z",
      },
      {
        name: "@howaboua/pi-skills",
        description: "all Howaboua Pi skills",
        version: "0.0.10",
        date: "2026-07-16T11:41:57.154Z",
      },
    ]);
  });

  it("searches keyword-only when text is empty", async () => {
    let requested = "";
    const fetchFn = (async (url: string) => {
      requested = url;
      return { ok: true, json: async () => ({ objects: [] }) } as Response;
    }) as unknown as typeof fetch;
    await searchPiPackages("", fetchFn);
    expect(requested).toBe(
      "https://registry.npmjs.org/-/v1/search?text=keywords%3Api-package&size=25",
    );
  });

  it("throws a friendly error on network failure", async () => {
    const fetchFn = (async () => {
      throw new Error("ECONNREFUSED");
    }) as unknown as typeof fetch;
    await expect(searchPiPackages("x", fetchFn)).rejects.toThrow(/npm registry/);
  });

  it("throws a friendly error on HTTP error status", async () => {
    const fetchFn = (async () =>
      ({ ok: false, status: 503, json: async () => ({}) }) as Response) as unknown as typeof fetch;
    await expect(searchPiPackages("x", fetchFn)).rejects.toThrow(/503/);
  });
});
