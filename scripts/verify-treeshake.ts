/**
 * Checks that an app bundles only the icons it imports.
 *
 * Packs the built `@oddy-ink/react`, installs it in a copy of
 * `fixtures/vite-app` outside this repo, and makes five production builds: no
 * icons, one icon, and the same ten icons imported from the main address, from
 * the per-icon addresses, and from a mix of both.
 *
 *   bun run scripts/verify-treeshake.ts [--check-setup] [--react-tarball=<path>] [--keep]
 */
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { Artwork, Checks, fixtureProblems, gzipSize, installFixture, readOptions, run } from "./verify-helpers";

const TEN = ["calendar", "camera", "gift", "home", "lock", "map", "search", "trash", "umbrella", "wallet"];
const CASES = { none: [], one: ["wallet"], "ten-main": TEN, "ten-paths": TEN, "ten-mixed": TEN } as const;
type Case = keyof typeof CASES;
const CASE_NAMES = Object.keys(CASES) as Case[];

/** 1 KB is 1,000 bytes here, as in Vite's own build output. */
const MAX_TEN_ICONS = 18_000;
/** Room for one more icon. An icon's module is about 600 bytes before compression. */
const MAX_PER_ICON = 1_000;
/** Largest difference between the main address and the per-icon addresses. */
const MAX_ADDRESS_GAP = 300;

const options = readOptions();
const checks = new Checks();
const artwork = await Artwork.load();

const setup = await fixtureProblems("vite-app", [
  "index.html",
  "vite.config.js",
  "src/main.tsx",
  ...CASE_NAMES.map((name) => `src/cases/${name}.tsx`),
]);
const caseSource = (name: Case): Promise<string> =>
  Bun.file(join(import.meta.dir, `fixtures/vite-app/src/cases/${name}.tsx`)).text();
if (setup.length === 0) {
  // The three ten-icon apps may differ in their imports and nothing else.
  const bodies = await Promise.all(
    (["ten-main", "ten-paths", "ten-mixed"] as const).map(async (name) =>
      (await caseSource(name)).replace(/^import [\s\S]*?;$/gm, "").trim(),
    ),
  );
  if (new Set(bodies).size !== 1) setup.push("The ten-icon apps differ in more than their imports");
}
const { unseen, hidden } = artwork.limits(TEN);
for (const name of unseen) setup.push(`${name} shares all its artwork with the other nine, so it cannot be looked for`);
checks.report("The Vite fixture is ready", setup);
if (hidden.length > 0) console.log(`Not covered: ${hidden.join(", ")}, drawn only from pieces of the ten icons`);

if (!options.checkSetup && setup.length === 0) {
  const { app, remove } = await installFixture("vite-app", options);
  try {
    const built = {} as Record<Case, { text: string; size: number }>;
    for (const name of CASE_NAMES) {
      const vite = join(app, "node_modules/vite/bin/vite.js");
      const { ok, output } = await run(["node", vite, "build", "--outDir", `dist/${name}`], app, { ODDY_CASE: name });
      if (!ok) throw new Error(`vite build failed for "${name}"\n${output}`);
      const assets = join(app, "dist", name, "assets");
      const scripts = (await readdir(assets)).filter((file) => file.endsWith(".js"));
      const texts = await Promise.all(scripts.map((file) => Bun.file(join(assets, file)).text()));
      built[name] = { text: texts.join("\n"), size: texts.reduce((sum, text) => sum + gzipSize(text), 0) };
    }

    for (const name of CASE_NAMES) {
      const expected: string[] = [...CASES[name]];
      const { found, foreign } = artwork.search(built[name].text, expected);
      checks.report(`"${name}" bundles ${expected.length} icons and no others`, [
        ...expected.filter((icon) => !found.has(icon)).map((icon) => `${icon} is imported but its artwork is not in the output`),
        ...[...foreign].map((icon) => `artwork of ${icon} is in the output but nothing imports it`),
      ]);
    }

    const cost = (name: Case): number => built[name].size - built.none.size;
    const bytes = (n: number): string => `${n.toLocaleString("en-US")} bytes`;
    console.log("Gzipped size over the same app without icons:");
    for (const name of CASE_NAMES.slice(1)) console.log(`        ${name.padEnd(10)} ${bytes(cost(name))}`);

    for (const name of ["ten-main", "ten-paths", "ten-mixed"] as const) {
      const over = cost(name) > MAX_TEN_ICONS;
      checks.report(
        `"${name}" costs ${bytes(cost(name))}, limit ${bytes(MAX_TEN_ICONS)}`,
        over ? [`${bytes(cost(name) - MAX_TEN_ICONS)} over the limit`] : [],
      );
    }
    const perIcon = Math.round((cost("ten-paths") - cost("one")) / (TEN.length - 1));
    checks.report(
      `Each further icon costs about ${bytes(perIcon)}, limit ${bytes(MAX_PER_ICON)}`,
      perIcon > MAX_PER_ICON ? ["Something other than the icon comes along with it"] : [],
    );
    const gap = Math.abs(cost("ten-main") - cost("ten-paths"));
    checks.report(
      `Main and per-icon addresses differ by ${bytes(gap)}, limit ${bytes(MAX_ADDRESS_GAP)}`,
      gap > MAX_ADDRESS_GAP ? ["One of the two addresses brings in more code"] : [],
    );
  } finally {
    await remove();
  }
}
checks.finish();
