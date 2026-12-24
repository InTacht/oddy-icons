import { fileURLToPath } from "node:url";

/** @type {import("next").NextConfig} */
export default {
  // For "use cache", so a page can hold a cached part and a fresh part.
  cacheComponents: true,
  partialPrefetching: true,
  // The React package's README tells Next.js users to set this.
  experimental: { optimizePackageImports: ["@oddy-ink/react"] },
  turbopack: { root: fileURLToPath(new URL(".", import.meta.url)) },
};
