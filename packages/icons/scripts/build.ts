/**
 * Builds everything `@oddy-ink/icons` publishes into `packages/icons/dist/`:
 *
 * - `icons.bin.gz`              icon data, written by `scripts/strip-data.ts`
 * - `icons.json`                names, categories, aliases, finishes and counts
 * - `engine.js`, `engine.d.ts`  drawing engine
 * - `index.js`, `index.d.ts`    counts, category names and types
 *
 * The same input always gives the same bytes, wherever the repo is checked out.
 *
 *   bun run build
 */
import { rm } from "node:fs/promises";
import { resolve } from "node:path";
import { generateDtsBundle } from "dts-bundle-generator";
import { version } from "../package.json";
import { parseIconDatasetBytes } from "../src/engine";
import type { IconCounts, IconLibraryMetadata } from "../src/index";
import type { IconLibraryIndex, IconVariant } from "../src/types";

const PACKAGE = resolve(import.meta.dir, "..");
const DIST = resolve(PACKAGE, "dist");
const STRIPPER = resolve(PACKAGE, "../../scripts/strip-data.ts");
const ENTRIES = ["engine", "index"] as const;

const LINE_FINISHES: readonly IconVariant[] = ["outline", "filled", "duotone", "duo-stroke"];

function describeLibrary(library: IconLibraryIndex): IconLibraryMetadata {
  // Index 0 is `All`, a filter label that no icon belongs to.
  if (library.categories[0] !== "All" || library.catBaseCounts[0] !== 0) {
    throw new Error('Expected the first category to be the empty filter label "All"');
  }
  const categories = library.categories.slice(1).map((name, k) => ({
    name,
    icons: library.catBaseCounts[k + 1]!,
    frost: library.catFrostCounts[k + 1]!,
  }));
  if (library.nameToIndex.size !== library.totalBase) throw new Error("Two icons share a name");
  return {
    version,
    counts: {
      icons: library.totalBase,
      frost: library.totalFrost,
      roundedVariants: library.totalVariants,
      sharpVariants: LINE_FINISHES.length * library.totalBase,
      categories: categories.length,
    },
    categories,
    icons: Array.from({ length: library.totalBase }, (_, i) => {
      const { name, category, aliases, hasFrost } = library.getRecord(i);
      return { name, category, aliases, finishes: hasFrost ? [...LINE_FINISHES, "frost"] : [...LINE_FINISHES] };
    }),
  };
}

/** Compact JSON with one category or icon per line, so it can be searched and compared. */
function formatMetadata({ version, counts, categories, icons }: IconLibraryMetadata): string {
  const list = (items: object[]) => `[\n${items.map((item) => JSON.stringify(item)).join(",\n")}\n]`;
  return `{"version":${JSON.stringify(version)},"counts":${JSON.stringify(counts)},"categories":${list(categories)},"icons":${list(icons)}}\n`;
}

async function buildScripts(counts: IconCounts, categories: string[]): Promise<void> {
  const result = await Bun.build({
    entrypoints: ENTRIES.map((name) => resolve(PACKAGE, `src/${name}.ts`)),
    root: resolve(PACKAGE, "src"),
    outdir: DIST,
    target: "browser",
    format: "esm",
    define: {
      __ICON_COUNTS__: JSON.stringify(counts),
      __ICON_CATEGORIES__: JSON.stringify(categories),
    },
  });
  if (!result.success) throw new AggregateError(result.logs, "Bundling failed");
}

/** Replaces `type <name> = string;`, which must appear exactly once, with a union of literals. */
function fillUnion(types: string, name: string, members: string[]): string {
  const placeholder = `type ${name} = string;`;
  const parts = types.split(placeholder);
  if (parts.length !== 2) throw new Error(`Expected one "${placeholder}", found ${parts.length - 1}`);
  return parts.join(`type ${name} =\n${members.map((member) => `\t| ${JSON.stringify(member)}`).join("\n")};`);
}

async function buildTypes(names: string[], categories: string[]): Promise<void> {
  const [engine, index] = generateDtsBundle(
    ENTRIES.map((name) => ({ filePath: resolve(PACKAGE, `src/${name}.ts`), output: { noBanner: true } })),
    { preferredConfigPath: resolve(PACKAGE, "tsconfig.build.json") },
  );
  if (!engine || !index) throw new Error("The declaration bundler returned no output");
  const filled = fillUnion(fillUnion(index, "IconName", names), "IconCategory", categories);
  await Promise.all([
    Bun.write(resolve(DIST, "engine.d.ts"), engine),
    Bun.write(resolve(DIST, "index.d.ts"), filled),
  ]);
}

await rm(DIST, { recursive: true, force: true });

const strip = Bun.spawnSync([process.execPath, "run", STRIPPER], { stdout: "ignore", stderr: "inherit" });
if (!strip.success) throw new Error("scripts/strip-data.ts failed");

const library = await parseIconDatasetBytes(await Bun.file(resolve(DIST, "icons.bin.gz")).bytes());
const metadata = describeLibrary(library);
const categories = metadata.categories.map(({ name }) => name);

await Promise.all([
  Bun.write(resolve(DIST, "icons.json"), formatMetadata(metadata)),
  buildScripts(metadata.counts, categories),
  buildTypes(metadata.icons.map(({ name }) => name), categories),
]);

for (const file of ["icons.bin.gz", "icons.json", "engine.js", "engine.d.ts", "index.js", "index.d.ts"]) {
  const bytes = await Bun.file(resolve(DIST, file)).bytes();
  const gzipped = file.endsWith(".gz") ? "" : `, ${Bun.gzipSync(bytes, { level: 9 }).byteLength} gzipped`;
  console.log(`${file}: ${bytes.byteLength} bytes${gzipped}`);
}
