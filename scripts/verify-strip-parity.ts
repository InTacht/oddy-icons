/**
 * Proves that stripping the data changes no drawing.
 *
 * Draws every icon from `data/source.bin.gz` and from the generated
 * `packages/icons/dist/icons.bin.gz`, in every finish it has, Rounded and Sharp,
 * at every stroke weight, and compares the SVG text exactly. Also compares names,
 * categories and aliases. Exits 1 on any difference.
 *
 *   bun run scripts/strip-data.ts && bun run scripts/verify-strip-parity.ts
 */
import type { IconRecord, IconVariant } from "../packages/icons/src/types";
import { loadEngine } from "./engine";
import { OUTPUT_PATH, SOURCE_PATH } from "./strip-data";

const LINE_FINISHES: readonly IconVariant[] = ["outline", "filled", "duotone", "duo-stroke"];
const STROKE_WEIGHTS = [1.25, 1, 1.5, 1.75] as const;
const MAX_PRINTED = 10;

const started = performance.now();
const engine = await loadEngine();
const [source, stripped] = await Promise.all(
  [SOURCE_PATH, OUTPUT_PATH].map(async (path) =>
    engine.parseIconDatasetBytes(await Bun.file(path).bytes()),
  ),
);

const compared = { rounded: 0, sharp: 0, frostFallback: 0 };
let differences = 0;
const differingIcons = new Set<string>();

function fail(icon: string, what: string, detail = ""): void {
  differences++;
  differingIcons.add(icon);
  if (differences <= MAX_PRINTED) console.error(`DIFF ${icon}: ${what}${detail && `\n  ${detail}`}`);
}

/** Shows both texts around the first character that differs. */
function firstDifference(a: string, b: string): string {
  let at = 0;
  while (at < a.length && a[at] === b[at]) at++;
  const from = Math.max(0, at - 30);
  return `at character ${at}\n    source:   ${a.slice(from, at + 70)}\n    stripped: ${b.slice(from, at + 70)}`;
}

/** Draws from both files. A drawing that throws counts as a difference. */
function compare(a: IconRecord, b: IconRecord, what: string, draw: (icon: IconRecord) => string): void {
  try {
    const before = draw(a);
    const after = draw(b);
    if (before !== after) fail(a.name, what, firstDifference(before, after));
  } catch (error) {
    fail(a.name, what, `threw ${error}`);
  }
}

const describeIcon = (icon: IconRecord): string =>
  JSON.stringify([icon.name, icon.category, icon.categoryIndex, icon.aliases, icon.hasFrost]);

if (source.totalBase !== stripped.totalBase) {
  console.error(`FAILED: ${source.totalBase} icons in the source, ${stripped.totalBase} in the stripped file.`);
  process.exit(1);
}

for (let i = 0; i < source.totalBase; i++) {
  const a = source.getRecord(i);
  const b = stripped.getRecord(i);
  if (describeIcon(a) !== describeIcon(b)) fail(a.name, "name, category, aliases or Frost flag");

  const hasFrost = source.hasFrost(i);
  if (hasFrost !== stripped.hasFrost(i)) fail(a.name, "hasFrost()");

  for (const strokeWidth of STROKE_WEIGHTS) {
    for (const style of LINE_FINISHES) {
      const draw = (icon: IconRecord): string => engine.renderIconSvg(icon, { style, strokeWidth });
      compare(a, b, `${style}, Rounded, stroke ${strokeWidth}`, draw);
      compare(a, b, `${style}, Sharp, stroke ${strokeWidth}`, (icon) => engine.toSharpSvg(draw(icon)));
      compared.rounded++;
      compared.sharp++;
    }
    // Icons without Frost fall back to Outline, which must not need a v1 layer.
    compare(a, b, `frost${hasFrost ? "" : " (fallback)"}, stroke ${strokeWidth}`, (icon) =>
      engine.renderIconSvg(icon, { style: "frost", strokeWidth }),
    );
    if (hasFrost) compared.rounded++;
    else compared.frostFallback++;
  }
}

const seconds = ((performance.now() - started) / 1000).toFixed(1);
const count = (n: number): string => n.toLocaleString("en-US");
const weights = STROKE_WEIGHTS.length;
console.log(
  [
    `Icons: ${count(source.totalBase)}, ${count(source.totalFrost)} with Frost`,
    `Stroke weights: ${STROKE_WEIGHTS.join(", ")}`,
    `Rounded: ${count(compared.rounded)} compared (${count(compared.rounded / weights)} per weight)`,
    `Sharp: ${count(compared.sharp)} compared (${count(compared.sharp / weights)} per weight)`,
    `Frost requested on icons without it: ${count(compared.frostFallback)} compared`,
    `Differences: ${count(differences)} in ${count(differingIcons.size)} icons`,
    `Time: ${seconds}s`,
  ].join("\n"),
);
if (differences > 0) {
  console.error(`FAILED: the stripped data does not draw the same icons (first ${MAX_PRINTED} differences above).`);
  process.exit(1);
}
