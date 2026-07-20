import { z } from "zod";

export const THINKING_LEVELS = [
  "off",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
] as const;

export const McpServerSchema = z
  .object({
    command: z.string(),
    args: z.array(z.string()).default([]),
    env: z.record(z.string()).optional(),
    directTools: z.boolean().optional(),
  })
  .passthrough();
export type McpServer = z.infer<typeof McpServerSchema>;

export const EntrySchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9._-]*$/, "id must be a lowercase slug"),
    type: z.enum(["package", "mcp", "asset"]),
    name: z.string().min(1),
    description: z.string().default(""),
    categories: z.array(z.string()).default([]),
    favourite: z.boolean().default(false),
    source: z.string().optional(),
    mcp: McpServerSchema.optional(),
    assetDir: z.string().optional(),
  })
  .superRefine((e, ctx) => {
    if (e.type === "package" && !e.source)
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "package entry requires source" });
    if (e.type === "mcp" && !e.mcp)
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "mcp entry requires mcp config" });
    if (e.type === "asset" && !e.assetDir)
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "asset entry requires assetDir" });
  });
export type CatalogEntry = z.infer<typeof EntrySchema>;
export type EntryType = CatalogEntry["type"];

export const CatalogSchema = z.object({
  entries: z.array(EntrySchema).default([]),
});
export type Catalog = z.infer<typeof CatalogSchema>;

export const ProjectSettingsSchema = z.object({
  defaultProvider: z.string().optional(),
  defaultModel: z.string().optional(),
  defaultThinkingLevel: z.enum(THINKING_LEVELS).optional(),
});
export type ProjectSettings = z.infer<typeof ProjectSettingsSchema>;

export const TemplateSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9._-]*$/, "id must be a lowercase slug"),
  name: z.string().min(1),
  description: z.string().default(""),
  entries: z.array(z.string()).default([]),
  settings: ProjectSettingsSchema.optional(),
});
export type Template = z.infer<typeof TemplateSchema>;

export const TemplatesSchema = z.object({
  templates: z.array(TemplateSchema).default([]),
});
export type Templates = z.infer<typeof TemplatesSchema>;

/** .pi/.pipro.json — files pipro owns in a project. Paths relative to .pi/ */
export const ManifestSchema = z.object({
  assets: z.record(z.array(z.string())).default({}),
  mcpKeys: z.array(z.string()).default([]),
});
export type Manifest = z.infer<typeof ManifestSchema>;

/** pi's settings.json — read/merge only, unknown keys preserved. */
export const PiSettingsSchema = z
  .object({
    packages: z
      .array(z.union([z.string(), z.object({ source: z.string() }).passthrough()]))
      .default([]),
    defaultProvider: z.string().optional(),
    defaultModel: z.string().optional(),
    defaultThinkingLevel: z.string().optional(),
  })
  .passthrough();
export type PiSettings = z.infer<typeof PiSettingsSchema>;

/** mcp.json (global or project) — unknown keys preserved. */
export const McpFileSchema = z
  .object({
    mcpServers: z.record(McpServerSchema).default({}),
  })
  .passthrough();
export type McpFile = z.infer<typeof McpFileSchema>;
