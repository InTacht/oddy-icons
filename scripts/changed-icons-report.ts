/**
 * Prints a Markdown report of the icons that differ between a base data file and
 * the current `data/source.bin.gz`.
 *
 *   bun run scripts/changed-icons-report.ts                    compare with origin/main
 *   bun run scripts/changed-icons-report.ts path/to/old.bin.gz compare with a file
 */
import { resolve } from "node:path";
import type { RawIconDataset } from "../packages/icons/src/types";
import { SOURCE_PATH, decodeDataset } from "./strip-data";

const DEFAULT_BASE = "origin/main:data/source.bin.gz";
/** Longest list per section. Keeps the report inside GitHub's job summary limit. */
const MAX_LISTED = 2000;
/** Longer lists start folded. */
const FOLD_ABOVE = 50;

interface Icon {
  name: string;
  /** Category and aliases, for spotting changes that are not artwork. */
  details: string;
  /** Artwork by part: `v1 F`, `v2 Kf` and so on. Empty parts are left out. */
  parts: Map<string, string>;
  /** Equal for two icons exactly when all their artwork is equal. */
  artwork: string;
}

/** JSON with sorted object keys, so key order never counts as a change. */
function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) =>
    inner !== null && typeof inner === "object" && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1)))
      : inner,
  );
}

function readIcons(data: RawIconDataset): Map<string, Icon> {
  const icons = new Map<string, Icon>();
  data.D.forEach((row, index) => {
    const parts = new Map<string, string>();
    data.F.forEach((layer, k) => {
      const cell = row[2 + k];
      if (cell != null) parts.set(`v1 ${layer}`, JSON.stringify(cell));
    });
    for (const [key, value] of Object.entries(data.V?.[String(index)] ?? {})) {
      parts.set(`v2 ${key}`, stableJson(value));
    }
    icons.set(row[0], {
      name: row[0],
      details: JSON.stringify([data.C[row[1]], row[2 + data.F.length] ?? []]),
      parts,
      artwork: JSON.stringify([...parts].sort(([a], [b]) => (a < b ? -1 : 1))),
    });
  });
  return icons;
}

function changedParts(before: Icon, after: Icon): string[] {
  const names = new Set([...before.parts.keys(), ...after.parts.keys()]);
  return [...names].flatMap((name) => {
    const old = before.parts.get(name);
    const now = after.parts.get(name);
    if (old === now) return [];
    if (old === undefined) return [`${name} (added)`];
    if (now === undefined) return [`${name} (removed)`];
    return [name];
  });
}

function section(title: string, lines: string[]): string[] {
  if (lines.length === 0) return [];
  const shown = lines.slice(0, MAX_LISTED).map((line) => `- ${line}`);
  if (lines.length > MAX_LISTED) shown.push(`- and ${lines.length - MAX_LISTED} more`);
  const body =
    lines.length > FOLD_ABOVE
      ? [`<details><summary>Show ${lines.length}</summary>`, "", ...shown, "", "</details>"]
      : shown;
  return [`### ${title} (${lines.length})`, "", ...body, ""];
}

function compare(before: Map<string, Icon>, after: Map<string, Icon>): string {
  const removed = new Map([...before].filter(([name]) => !after.has(name)));
  const added: string[] = [];
  const renamed: string[] = [];
  const changed: string[] = [];
  const details: string[] = [];

  const removedByArtwork = new Map<string, string[]>();
  for (const icon of removed.values()) {
    const names = removedByArtwork.get(icon.artwork);
    if (names) names.push(icon.name);
    else removedByArtwork.set(icon.artwork, [icon.name]);
  }

  for (const icon of after.values()) {
    const old = before.get(icon.name);
    if (!old) {
      const oldName = removedByArtwork.get(icon.artwork)?.shift();
      if (oldName === undefined) {
        added.push(`\`${icon.name}\``);
      } else {
        removed.delete(oldName);
        renamed.push(`\`${oldName}\` to \`${icon.name}\``);
      }
      continue;
    }
    if (old.artwork !== icon.artwork) changed.push(`\`${icon.name}\`: ${changedParts(old, icon).join(", ")}`);
    if (old.details !== icon.details) details.push(`\`${icon.name}\``);
  }

  const totals = [
    ["Added", added.length],
    ["Removed", removed.size],
    ["Renamed", renamed.length],
    ["Artwork changed", changed.length],
    ["Category or aliases changed", details.length],
  ] as const;
  return [
    `Icons before: ${before.size}. Icons now: ${after.size}.`,
    "",
    "| Change | Icons |",
    "| --- | ---: |",
    ...totals.map(([label, total]) => `| ${label} | ${total} |`),
    "",
    ...section("Added", added),
    ...section("Removed", [...removed.keys()].map((name) => `\`${name}\``)),
    ...section("Renamed", renamed),
    ...section("Artwork changed", changed),
    ...section("Category or aliases changed", details),
  ].join("\n");
}

async function readBase(path: string | undefined): Promise<Uint8Array<ArrayBuffer> | null> {
  if (path !== undefined) {
    const file = Bun.file(resolve(path));
    return (await file.exists()) ? file.bytes() : null;
  }
  const shown = Bun.spawnSync(["git", "show", DEFAULT_BASE], { cwd: resolve(import.meta.dir, "..") });
  return shown.success ? new Uint8Array(shown.stdout) : null;
}

const basePath = process.argv[2];
const base = await readBase(basePath);
const current = await Bun.file(SOURCE_PATH).bytes();

console.log("## Changed icons\n");
if (base === null) {
  console.log(`No base to compare with: \`${basePath ?? DEFAULT_BASE}\` was not found.`);
} else if (Buffer.from(base).equals(current)) {
  console.log(`No changes: the icon data is the same file as \`${basePath ?? DEFAULT_BASE}\`.`);
} else {
  console.log(compare(readIcons(decodeDataset(base).data), readIcons(decodeDataset(current).data)));
}
