/** Shared by the test files: the real data, and a way to compare two drawings. */
import { parseIconDatasetBytes } from "@oddy-ink/icons/engine";
import type { IconLibraryIndex } from "@oddy-ink/icons/engine";

export const VARIANTS = ["outline", "filled", "duotone", "duo-stroke", "frost"] as const;
export const CORNERS = ["rounded", "sharp"] as const;

let library: Promise<IconLibraryIndex> | undefined;

/** The icon data the package was built from, read through `@oddy-ink/icons`. */
export function loadLibrary(): Promise<IconLibraryIndex> {
  library ??= Bun.file(Bun.fileURLToPath(import.meta.resolve("@oddy-ink/icons/icons.bin.gz")))
    .bytes()
    .then(parseIconDatasetBytes);
  return library;
}

export interface Drawn {
  /** Attributes of the root `<svg>`. */
  root: Record<string, string>;
  /** Everything inside the root, in a form where two equal drawings give equal text. */
  body: string;
  ids: string[];
  /** Ids that `url(#...)` points at. */
  references: string[];
}

const ELEMENT = /<(\/?)([A-Za-z]+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>/y;

/**
 * Reads one `<svg>` written by the engine or by React. Attribute order, `<a/>`
 * against `<a></a>` and the start of every id (`idStart`) do not count.
 */
export function readSvg(svg: string, idStart: string): Drawn {
  const out: string[] = [];
  const ids: string[] = [];
  const references: string[] = [];
  let root: Record<string, string> | undefined;
  let at = 0;
  while (at < svg.length) {
    ELEMENT.lastIndex = at;
    const match = ELEMENT.exec(svg);
    if (!match) {
      // The only text an icon may hold is its title.
      const end = svg.indexOf("<", at);
      if (end <= at || !out.at(-1)?.startsWith("<title")) throw new Error(`Unexpected text at ${at}: ${svg.slice(at, at + 40)}`);
      out.push(svg.slice(at, end));
      at = end;
      continue;
    }
    at = ELEMENT.lastIndex;
    const [, closing, tag, attributeText, selfClosing] = match;
    if (closing) {
      if (tag !== "svg") out.push(`</${tag}>`);
      continue;
    }
    const attributes: Record<string, string> = {};
    for (const [, name, value] of attributeText!.matchAll(/([\w:-]+)="([^"]*)"/g)) {
      if (name! in attributes) throw new Error(`Attribute ${name} is written twice on <${tag}>`);
      if (name === "id") ids.push(value!);
      for (const [, id] of value!.matchAll(/url\(#([^)]*)\)/g)) references.push(id!);
      attributes[name!] = idStart ? value!.split(idStart).join("ID") : value!;
    }
    if (tag === "svg") {
      if (root) throw new Error("More than one <svg>");
      root = attributes;
      continue;
    }
    const sorted = Object.keys(attributes).sort();
    out.push(`<${tag}${sorted.map((name) => ` ${name}="${attributes[name]}"`).join("")}>`);
    if (selfClosing) out.push(`</${tag}>`);
  }
  if (!root) throw new Error("No <svg>");
  return { root, body: out.join(""), ids, references };
}

/** The start that the ids of one rendered icon share: everything before `-<part><n>`. */
export function idStartOf(svg: string): string {
  return /\sid="([^"]*)-[a-z]+\d*"/.exec(svg)?.[1] ?? "";
}

/** Splits markup that holds several icons into one string per `<svg>`. */
export function splitSvgs(markup: string): string[] {
  return markup.match(/<svg\b[\s\S]*?<\/svg>/g) ?? [];
}

/** Collects what React prints to `console.error` while `run` is going. */
export async function captureErrors(run: () => unknown): Promise<string[]> {
  const seen: string[] = [];
  const original = console.error;
  console.error = (...parts: unknown[]) => void seen.push(parts.map(String).join(" "));
  try {
    await run();
  } finally {
    console.error = original;
  }
  return seen;
}
