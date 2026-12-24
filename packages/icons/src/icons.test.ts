import { describe, expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import {
  FROST_SWATCHES,
  ICON_STYLES,
  STROKE_WEIGHTS,
  buildIconIndex,
  filterIconIndicesCore,
  frostPair,
  parseIconDatasetBytes,
  renderIconBody,
  renderIconSvg,
  toStyleKey,
  toVariant,
} from "./icons";
import type { IconRecord, IconStyleKey, RawIconDataset } from "./types";

const dataFile = fileURLToPath(new URL("../../../data/source.bin.gz", import.meta.url));
const bytes = new Uint8Array(await Bun.file(dataFile).arrayBuffer());
const library = await parseIconDatasetBytes(bytes);
const STYLES = ICON_STYLES.map((s) => s.k);

const icon = (name: string): IconRecord => {
  const i = library.nameToIndex.get(name);
  if (i === undefined) throw new Error(`No icon named ${name}`);
  return library.getRecord(i);
};
const names = (indices: number[]) => indices.map((i) => library.getRecord(i).name);

function* variants(step = 1): Generator<[IconRecord, IconStyleKey]> {
  for (let i = 0; i < library.totalBase; i += step) {
    for (const style of STYLES) {
      if (style !== "frost" || library.hasFrost(i)) yield [library.getRecord(i), style];
    }
  }
}

/** Returns what is wrong with one SVG string, or null when it is sound. */
function problemWith(svg: string): string | null {
  const open: string[] = [];
  const ids = new Set<string>();
  let end = 0;
  for (const tag of svg.matchAll(/<(\/?)([A-Za-z]+)((?:\s+[\w:-]+="[^"<>]*")*)\s*(\/?)>/g)) {
    if (tag.index !== end) return `stray text at ${end}`;
    end = tag.index + tag[0].length;
    const [, closing, name, attrs, selfClosing] = tag;
    if (closing) {
      if (open.pop() !== name) return `unexpected </${name}>`;
      continue;
    }
    if (!open.length && end !== tag[0].length) return "more than one root";
    if (!selfClosing) open.push(name!);
    const seen = new Set<string>();
    for (const [, attr, value] of attrs!.matchAll(/([\w:-]+)="([^"]*)"/g)) {
      if (seen.has(attr!)) return `repeated attribute ${attr}`;
      seen.add(attr!);
      if (attr !== "id") continue;
      if (ids.has(value!)) return `repeated id ${value}`;
      ids.add(value!);
    }
  }
  if (end !== svg.length) return `stray text at ${end}`;
  if (open.length) return `unclosed <${open.pop()}>`;
  for (const [, a, b] of svg.matchAll(/url\(#([^)]+)\)|href="#([^"]+)"/g)) {
    if (!ids.has((a ?? b)!)) return `unresolved reference ${a ?? b}`;
  }
  const junk = svg.match(/undefined|NaN|null|@@/);
  return junk ? `contains ${junk[0]}` : null;
}

describe("data", () => {
  test("has the published counts", () => {
    expect(library.totalBase).toBe(7712);
    expect(library.totalFrost).toBe(1800);
    expect(library.totalVariants).toBe(32648);
    expect(library.categories[0]).toBe("All");
    expect(library.catBaseCounts[0]).toBe(0);
    expect(library.catBaseCounts.filter((n) => n > 0)).toHaveLength(25);
    expect(library.catVariantCounts.reduce((a, b) => a + b, 0)).toBe(32648);
  });

  test("reads plain JSON bytes as well as gzip", async () => {
    const plain = await parseIconDatasetBytes(new TextEncoder().encode(JSON.stringify(library.raw)));
    expect(plain.totalVariants).toBe(library.totalVariants);
  });

  test("only known icons rely on the original layers for the line finishes", () => {
    // renderOriginal() has no per-icon tuck or hide tables: neither of these icons needs one.
    // If this fails, check how the new icon should look before adding it here.
    const known = ["check-circle-out", "wood-planks"];
    const v1Only = library.raw.D.filter((_, i) => !library.raw.V?.[i]).map((row) => row[0]);
    expect(v1Only.filter((name) => !known.includes(name))).toEqual([]);
  });
});

describe("search", () => {
  test("matches aliases", () => {
    let checked = 0;
    for (let i = 0; i < library.totalBase; i++) {
      for (const alias of library.getRecord(i).aliases) {
        expect(filterIconIndicesCore(library, "outline", alias.toUpperCase())).toContain(i);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });

  test("filters by category, finish and limit", () => {
    const category = library.categories[4]!;
    const inCategory = filterIconIndicesCore(library, "linear", "", category);
    expect(inCategory).toHaveLength(library.catBaseCounts[4]!);
    expect(filterIconIndicesCore(library, "frost", "")).toHaveLength(1800);
    expect(filterIconIndicesCore(library, "linear", "", "All", 5)).toHaveLength(5);
    expect(names(filterIconIndicesCore(library, "linear", "  Wallet "))).toContain("wallet");
  });
});

describe("rendering", () => {
  test("every icon draws sound SVG in every finish", () => {
    const problems: string[] = [];
    let count = 0;
    for (const [d, style] of variants()) {
      count++;
      const problem = problemWith(renderIconSvg(d, { style }));
      if (problem) problems.push(`${d.name} ${style}: ${problem}`);
    }
    expect(problems).toEqual([]);
    expect(count).toBe(32648);
  });

  test("output does not depend on what was drawn before", async () => {
    const forward = new Map<string, string>();
    for (const [d, style] of variants()) forward.set(`${d.name} ${style}`, renderIconSvg(d, { style }));

    const fresh = await parseIconDatasetBytes(bytes);
    const changed: string[] = [];
    for (const [d, style] of [...variants()].reverse()) {
      const again = renderIconSvg(fresh.getRecord(d.i), { style });
      if (again !== forward.get(`${d.name} ${style}`)) changed.push(`${d.name} ${style}`);
    }
    expect(changed).toEqual([]);
  });

  test("every stroke weight draws", () => {
    const problems: string[] = [];
    for (const strokeWidth of STROKE_WEIGHTS) {
      for (const [d, style] of variants(3)) {
        const svg = renderIconSvg(d, { style, strokeWidth });
        const problem = svg.includes(` stroke-width="${strokeWidth}"`) ? problemWith(svg) : "wrong weight";
        if (problem) problems.push(`${d.name} ${style} ${strokeWidth}: ${problem}`);
      }
    }
    expect(problems).toEqual([]);
  });

  test("gaps scale with the stroke weight", () => {
    const badge = library.raw.D.findIndex((_, i) => {
      const v2 = library.raw.V?.[i];
      return v2?.occA && v2.A && v2.hb && !v2.crispA && !v2.raw;
    });
    const d = library.getRecord(badge);
    expect(renderIconBody(d, { style: "filled", strokeWidth: 1 }).body).toContain('stroke-width="2.6"');
    expect(renderIconBody(d, { style: "filled", strokeWidth: 1.5 }).body).toContain('stroke-width="3.9"');
  });

  test("ids follow the prefix, including in complete drawings", () => {
    const idsOf = (svg: string) => [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]!);
    for (const [d, style] of variants(7)) {
      for (const id of idsOf(renderIconSvg(d, { style }))) {
        expect(id).toMatch(new RegExp(`^oddy-${d.name}-${toVariant(style)}-[a-z]+\\d+$`));
      }
    }
    const raw = icon("santa-hat");
    expect(raw.v2?.raw?.filled).toBeString();
    const ids = idsOf(renderIconSvg(raw, { style: "filled", idPrefix: ":r$&1:" }));
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.every((id) => id.startsWith(":r$&1:-"))).toBeTrue();
  });

  test("public names and engine keys draw the same", () => {
    const d = icon("wallet");
    expect(renderIconSvg(d, { style: "duo-stroke" })).toBe(renderIconSvg(d, { style: "duostroke" }));
    expect(renderIconSvg(d)).toBe(renderIconSvg(d, { style: "outline" }));
    for (const style of STYLES) expect(toStyleKey(toVariant(style))).toBe(style);
    expect(() => toStyleKey("bold" as never)).toThrow(TypeError);
  });

  test("forExport writes the colour and leaves out page attributes", () => {
    const d = icon("wallet");
    const page = renderIconSvg(d, { style: "filled", color: "#123456" });
    expect(page).toContain('class="gi" aria-hidden="true"');
    expect(page).not.toContain("#123456");
    const file = renderIconSvg(d, { style: "filled", color: "#123456", forExport: true });
    expect(file).not.toMatch(/currentColor|class="gi"|aria-hidden/);
    expect(file).toContain('stroke="#123456"');
  });

  test("renderIconSvg wraps renderIconBody", () => {
    const { attrs, body, isFrost } = renderIconBody(icon("wallet"), { style: "frost", size: 48 });
    expect(isFrost).toBeTrue();
    expect(attrs).toMatchObject({ width: "48", height: "48", viewBox: "0 0 24 24" });
    expect(renderIconSvg(icon("wallet"), { style: "frost", size: 48 })).toEndWith(`>${body}</svg>`);
  });
});

describe("frost", () => {
  test("falls back to Outline, ids included, on icons without it", () => {
    for (const [d, style] of variants()) {
      if (style !== "linear" || d.hasFrost) continue;
      expect(renderIconBody(d, { style: "frost" })).toEqual(renderIconBody(d));
    }
  });

  test("plate and face override the pair derived from the colour", () => {
    const d = icon("wallet");
    const draw = (options: object) => renderIconBody(d, { style: "frost", ...options }).body;
    expect(draw({ color: "#663DEC" })).toBe(draw({ plate: "#663DEC", face: "#CBBCFF" }));
    const plateOnly = draw({ color: "#663DEC", plate: "#111111" });
    expect(plateOnly).toContain('fill="#111111"');
    expect(plateOnly).toContain('fill="#CBBCFF"');
    expect(plateOnly).not.toContain("#663DEC");
  });

  test("ignores the stroke weight inside the drawing", () => {
    const d = icon("wallet");
    expect(renderIconBody(d, { style: "frost", strokeWidth: 1 }).body).toBe(
      renderIconBody(d, { style: "frost", strokeWidth: 1.75 }).body
    );
  });

  test("frostPair uses swatches, derives other hues and never shares its result", () => {
    for (const [, plate, face] of FROST_SWATCHES) {
      expect(frostPair(plate.toLowerCase())).toEqual([plate, face]);
    }
    expect(frostPair("#FF0000")).toEqual(["hsl(0 100% 42%)", "hsl(0 100% 80%)"]);
    const first = frostPair();
    expect(frostPair("currentColor")).toEqual(first);
    first[0] = "changed";
    expect(frostPair()[0]).not.toBe("changed");
  });

  test("an empty Rc cell means Frost, a null cell does not", () => {
    const data: RawIconDataset = {
      C: ["All", "Test"],
      F: ["inner", "F", "Rc"],
      D: [
        ["with", 1, ["M1 1"], ["M1 1"], []],
        ["without", 1, ["M1 1"], ["M1 1"], null, ["other"]],
      ],
    };
    const small = buildIconIndex(data);
    expect([small.hasFrost(0), small.hasFrost(1)]).toEqual([true, false]);
    expect([small.getRecord(0).Rc, small.getRecord(1).Rc]).toEqual(["", undefined]);
    expect(small.getRecord(1).aliases).toEqual(["other"]);
    expect(small.totalVariants).toBe(9);
  });
});
