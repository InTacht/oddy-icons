import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const app = process.env.ODDY_CASE ?? "ten-mixed";

export default defineConfig({
  // One app per build. See scripts/verify-treeshake.ts.
  resolve: { alias: { "#app": fileURLToPath(new URL(`./src/cases/${app}.tsx`, import.meta.url)) } },
  oxc: { jsx: { runtime: "automatic" } },
});
