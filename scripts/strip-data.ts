/**
 * Builds `packages/icons/dist/icons.bin.gz` from `data/source.bin.gz` by
 * emptying the original (v1) layers that nothing draws any more.
 *
 * The JSON keeps its shape: same keys, same row lengths, same cell positions.
 * A stripped cell becomes `null`. Prints a `StripReport` as JSON.
 *
 *   bun run scripts/strip-data.ts
 */
import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import type {
  RawIconCell,
  RawIconDataset,
  RawIconField,
  RawIconRow,
  StripReport,
} from "../packages/icons/src/types";

export const SOURCE_PATH = resolve(import.meta.dir, "../data/source.bin.gz");
export const OUTPUT_PATH = resolve(import.meta.dir, "../packages/icons/dist/icons.bin.gz");

/**
 * The v1 layers still drawn on icons that also have v2 artwork.
 *
 * Only Frost draws v1 layers on those icons, so this applies to Frost icons and
 * the others keep none. It must list every layer the engine's Frost drawing
 * reads: `scripts/verify-strip-parity.ts` fails when one is missing.
 */
export const FROST_LAYERS: readonly RawIconField[] = ["F", "K", "Kf", "Rc", "Ro", "A"];

/** Cells before the first layer: name and category index. */
const LAYER_START = 2;

/** Decompresses a data file and parses its JSON. */
export function decodeDataset(gzipped: Uint8Array<ArrayBuffer>): {
  data: RawIconDataset;
  jsonBytes: number;
} {
  const json = Bun.gunzipSync(gzipped);
  return { data: JSON.parse(new TextDecoder().decode(json)), jsonBytes: json.byteLength };
}

/** Position in a row of the named layer. Throws when the data has no such layer. */
export function layerCell(data: RawIconDataset, layer: RawIconField): number {
  const position = data.F.indexOf(layer);
  if (position < 0) throw new Error(`The data file has no "${layer}" layer. It lists: ${data.F.join(", ")}`);
  return LAYER_START + position;
}

/** Returns a stripped copy. The input is not changed. */
export function stripDataset(data: RawIconDataset): {
  data: RawIconDataset;
  counts: Pick<
    StripReport,
    "iconsTotal" | "iconsWithV2" | "iconsWithFrost" | "rowsStripped" | "rowsKeptFull"
  >;
} {
  const frostCell = layerCell(data, "Rc");
  const kept = new Set(FROST_LAYERS.map((layer) => layerCell(data, layer)));
  const layerEnd = LAYER_START + data.F.length;
  let iconsWithV2 = 0;
  let iconsWithFrost = 0;
  let rowsStripped = 0;
  let rowsKeptFull = 0;

  const rows = data.D.map((row, index): RawIconRow => {
    if (row.length !== layerEnd && row.length !== layerEnd + 1) {
      throw new Error(`Row ${index} (${row[0]}) has ${row.length} cells, expected ${layerEnd} or ${layerEnd + 1}`);
    }
    // An empty list still means "has Frost", so compare with null only.
    const hasFrost = row[frostCell] !== null;
    if (hasFrost) iconsWithFrost++;
    if (!data.V?.[String(index)]) {
      rowsKeptFull++;
      return row;
    }
    iconsWithV2++;

    let lostLayer = false;
    const [name, category, ...cells] = row;
    const strippedCells = cells.map((cell, k): RawIconCell => {
      const position = LAYER_START + k;
      const isLayer = position < layerEnd;
      if (!isLayer || cell === null || (hasFrost && kept.has(position))) return cell;
      lostLayer = true;
      return null;
    });
    if (lostLayer) rowsStripped++;
    return [name, category, ...strippedCells];
  });

  return {
    // Spreading keeps the key order of the input, and any key added later.
    data: { ...data, D: rows },
    counts: { iconsTotal: rows.length, iconsWithV2, iconsWithFrost, rowsStripped, rowsKeptFull },
  };
}

/** Level 9 gzip whose header holds no time and no operating system. */
function gzipRepeatable(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(gzipSync(bytes, { level: 9, memLevel: 9 }));
  out.fill(0, 4, 8); // modification time: none
  out[9] = 255; // operating system: unknown
  return out;
}

async function main(): Promise<void> {
  const source = await Bun.file(SOURCE_PATH).bytes();
  const { data, jsonBytes } = decodeDataset(source);
  const stripped = stripDataset(data);
  const json = new TextEncoder().encode(JSON.stringify(stripped.data));
  const output = gzipRepeatable(json);

  await mkdir(dirname(OUTPUT_PATH), { recursive: true });
  await Bun.write(OUTPUT_PATH, output);

  const report: StripReport = {
    rawBytesBefore: jsonBytes,
    rawBytesAfter: json.byteLength,
    gzipBytesBefore: source.byteLength,
    gzipBytesAfter: output.byteLength,
    ...stripped.counts,
  };
  console.log(JSON.stringify(report, null, 2));
}

if (import.meta.main) await main();
