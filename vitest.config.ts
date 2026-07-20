import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
    passWithNoTests: true,
    environment: "node",
    testTimeout: 60000,
  },
  esbuild: {
    jsx: "automatic",
  },
});
