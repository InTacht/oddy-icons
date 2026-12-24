/**
 * Builds everything `@oddy-ink/static` publishes into `packages/static/dist/`:
 *
 * - `svg/<finish>/<name>.svg`  one file for every Rounded variant
 * - `icons.json`               copied from `@oddy-ink/icons`
 *
 * The files come from the built `@oddy-ink/icons`, and the same input always
 * gives the same bytes.
 *
 *   bun run build
 */
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { ICON_STYLES, parseIconDatasetBytes, renderIconSvg, toVariant } from "@oddy-ink/icons/engine";

const started = performance.now();
const DIST = resolve(import.meta.dir, "../dist");
const fromIcons = (file: string): string => Bun.fileURLToPath(import.meta.resolve(`@oddy-ink/icons/${file}`));

const library = await parseIconDatasetBytes(await Bun.file(fromIcons("icons.bin.gz")).bytes());
const finishes = ICON_STYLES.map(({ k }) => ({ style: k, folder: join(DIST, "svg", toVariant(k)) }));

rmSync(DIST, { recursive: true, force: true });
for (const { folder } of finishes) mkdirSync(folder, { recursive: true });

// One file at a time: for this many small files it is quicker than writing them in parallel.
let files = 0;
for (let index = 0; index < library.totalBase; index++) {
  const icon = library.getRecord(index);
  // The name becomes a file name, so it must not be able to leave its folder.
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(icon.name)) throw new Error(`Not a safe file name: "${icon.name}"`);
  for (const { style, folder } of finishes) {
    // Without this check, icons with no Frost would get an Outline drawing under `frost/`.
    if (style === "frost" && !icon.hasFrost) continue;
    const svg = renderIconSvg(icon, { style, size: 24, strokeWidth: 1.25, forExport: true });
    writeFileSync(join(folder, `${icon.name}.svg`), `${svg}\n`, { flag: "wx" }); // fails if two icons share a name
    files++;
  }
}

copyFileSync(fromIcons("icons.json"), join(DIST, "icons.json"));

console.log(`${files} SVG files and icons.json in ${((performance.now() - started) / 1000).toFixed(1)}s`);
