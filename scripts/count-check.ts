/**
 * Checks that every icon count quoted in this repo matches the data.
 *
 * Counts come from `data/source.bin.gz`. Quotes are searched in the tracked
 * text files listed below. A wrong or stale number fails with file and line.
 *
 *   bun run scripts/count-check.ts
 */
import { resolve } from "node:path";
import type { RawIconDataset } from "../packages/icons/src/types";
import { SOURCE_PATH, decodeDataset, layerCell } from "./strip-data";

const ROOT = resolve(import.meta.dir, "..");

/** Tracked files that may quote a count (git path patterns). */
const CHECKED_FILES = [
  "*.md",
  "*.txt",
  "package.json",
  "*/package.json",
  "*/manifest.json",
  ".github/ISSUE_TEMPLATE/*",
];

interface Counts {
  icons: number;
  frost: number;
  rounded: number;
  sharp: number;
  categories: number;
}

function countIcons(data: RawIconDataset): Counts {
  const frostCell = layerCell(data, "Rc");
  const icons = data.D.length;
  const frost = data.D.filter((row) => row[frostCell] !== null).length;
  // `All` is a filter label. Counting the categories in use leaves it out.
  const categories = new Set(data.D.map((row) => row[1])).size;
  if (data.C[0] !== "All" || categories !== data.C.length - 1) {
    throw new Error(`Expected "All" plus ${data.C.length - 1} used categories, found ${categories} in use`);
  }
  return { icons, frost, rounded: 4 * icons + frost, sharp: 4 * icons, categories };
}

const { data } = decodeDataset(await Bun.file(SOURCE_PATH).bytes());
const counts = countIcons(data);

/** 7,712 or 7712, also in bold or code. */
const N = String.raw`(?<![\d.,])[*_\x60]*(\d{1,3}(?:,\d{3})+|\d{4,})[*_\x60]*`;

/**
 * What each phrase must say. The first rule that matches a number decides, so
 * the more specific phrases come first.
 */
const RULES: Array<{ what: string; pattern: RegExp; allowed: number[] }> = [
  {
    what: "icons with Frost",
    pattern: new RegExp(String.raw`${N}(?:\s+icons)?\s+(?:(?:also|come|have|in|support|with)\s+){0,3}Frost\b`, "gi"),
    allowed: [counts.frost],
  },
  {
    what: "icons with Frost",
    pattern: new RegExp(String.raw`\bFrost\s+(?:(?:is|available|covers|exists|for|has|on)\s+){1,3}${N}`, "gi"),
    allowed: [counts.frost],
  },
  {
    what: "Rounded variants",
    pattern: new RegExp(String.raw`${N}\s+Rounded\b`, "gi"),
    allowed: [counts.rounded],
  },
  {
    what: "Sharp variants",
    pattern: new RegExp(String.raw`${N}\s+Sharp\b`, "gi"),
    allowed: [counts.sharp],
  },
  {
    what: "variants (Rounded, Sharp or both)",
    pattern: new RegExp(String.raw`${N}\s+(?:icon\s+|SVG\s+)?(?:variants|files|SVGs)\b`, "gi"),
    allowed: [counts.rounded, counts.sharp, counts.rounded + counts.sharp],
  },
  {
    what: "icons",
    pattern: new RegExp(String.raw`${N}(?:\s+|-)(?:(?:free|open[- ]source|SVG)\s+){0,3}icons?\b`, "gi"),
    allowed: [counts.icons],
  },
  {
    what: "categories",
    pattern: /(?<![\d.,])[*_`]*(\d{2,})[*_`]*\s+(?:icon\s+)?categories\b/gi,
    allowed: [counts.categories],
  },
];

/** Any other number this close to a real count is treated as a stale quote. */
const NEAR = 0.05;
const KNOWN = [counts.icons, counts.frost, counts.rounded, counts.sharp, counts.rounded + counts.sharp];

interface Quote {
  at: number;
  text: string;
  ok: boolean;
  what: string;
  allowed: number[];
}

function findQuotes(text: string): Quote[] {
  const quotes = new Map<number, Quote>();
  const add = (match: RegExpMatchArray, what: string, allowed: number[]): void => {
    const digits = match[1] ?? "";
    const at = (match.index ?? 0) + match[0].indexOf(digits);
    if (quotes.has(at)) return;
    const ok = allowed.includes(Number(digits.replaceAll(",", "")));
    quotes.set(at, { at, text: match[0].replace(/\s+/g, " "), ok, what, allowed });
  };
  for (const { what, pattern, allowed } of RULES) {
    for (const match of text.matchAll(pattern)) add(match, what, allowed);
  }
  // Numbers in no known phrase, such as "32,648 in total".
  for (const match of text.matchAll(/(?<![\d.,])(\d{1,3}(?:,\d{3})+)(?![\d,])/g)) {
    const value = Number((match[1] ?? "").replaceAll(",", ""));
    const near = KNOWN.filter((known) => Math.abs(value - known) <= known * NEAR);
    if (near.length > 0) add(match, "a count close to this number", near);
  }
  return [...quotes.values()].sort((a, b) => a.at - b.at);
}

/** Released changelog sections are history, so only the part above them is checked. */
function checkedPart(file: string, text: string): string {
  if (!file.endsWith("CHANGELOG.md")) return text;
  const firstRelease = text.search(/^## (?!\[?Unreleased)/im);
  return firstRelease < 0 ? text : text.slice(0, firstRelease);
}

const listed = Bun.spawnSync(["git", "ls-files", "-z", "--", ...CHECKED_FILES], { cwd: ROOT });
if (!listed.success) throw new Error(`git ls-files failed: ${listed.stderr.toString()}`);
const files = listed.stdout.toString().split("\0").filter(Boolean);

const format = (n: number): string => n.toLocaleString("en-US");
console.log(
  `Data: ${format(counts.icons)} icons, ${format(counts.frost)} with Frost, ${format(counts.rounded)} Rounded variants, ` +
    `${format(counts.sharp)} Sharp variants, ${counts.categories} categories`,
);

let wrong = 0;
let total = 0;
for (const file of files) {
  const text = checkedPart(file, await Bun.file(resolve(ROOT, file)).text());
  for (const quote of findQuotes(text)) {
    total++;
    const line = text.slice(0, quote.at).split("\n").length;
    if (quote.ok) {
      console.log(`ok    ${file}:${line}  "${quote.text}"`);
    } else {
      wrong++;
      console.error(`WRONG ${file}:${line}  "${quote.text}" should be ${quote.allowed.map(format).join(" or ")} (${quote.what})`);
    }
  }
}
console.log(`${files.length} files checked, ${total} quoted counts, ${wrong} wrong`);
if (wrong > 0) process.exit(1);
