import { fileURLToPath } from "node:url";
import { parseIconDatasetBytes, type IconRecord } from "@oddy-ink/icons/engine";

const dataFile = fileURLToPath(import.meta.resolve("@oddy-ink/icons/icons.bin.gz"));

export const library = await parseIconDatasetBytes(await Bun.file(dataFile).bytes());

export function icon(name: string): IconRecord {
  const index = library.nameToIndex.get(name);
  if (index === undefined) throw new Error(`No icon called ${name}`);
  return library.getRecord(index);
}
