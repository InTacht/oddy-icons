import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { Sharp, sharpBody, sharpPath, sharpRootAttrs, toSharpSvg } from "./sharp";
import type { IconLibraryIndex, IconRecord, RenderedIconBody, RenderIconOptions } from "./types";

/* Expected values come from the original Sharp code of the oddy landing page. */

const PATHS: Array<[name: string, rounded: string, sharp: string]> = [
  [
    "cubic corners of a rounded rectangle",
    "M9 2H15C19.9 2 22 4.1 22 9V15C22 19.9 19.9 22 15 22H9C4.1 22 2 19.9 2 15V9C2 4.1 4.1 2 9 2Z",
    "M9 2L22 2L22 22L2 22L2 2L9 2Z",
  ],
  [
    "cubic corners written as absolute lines",
    "M7 6.5L17 6.5C20.5 6.5 22 8 22 11.5L22 16.5C22 20 20.5 21.5 17 21.5L7 21.5C3.5 21.5 2 20 2 16.5L2 11.5C2 8 3.5 6.5 7 6.5",
    "M7 6.5L22 6.5L22 21.5L2 21.5L2 11.5C2 8 3.5 6.5 7 6.5",
  ],
  [
    "circular arc corners",
    "M6 4H18A2 2 0 0 1 20 6V18A2 2 0 0 1 18 20H6A2 2 0 0 1 4 18V6A2 2 0 0 1 6 4Z",
    "M6 4L20 4L20 20L4 20L4 4L6 4Z",
  ],
  [
    "relative arc corners with packed flags",
    "m6 4h12a2 2 0 012 2v12a2 2 0 01-2 2h-12a2 2 0 01-2-2v-12a2 2 0 012-2z",
    "M6 4L20 4L20 20L4 20L4 4L6 4Z",
  ],
  ["quadratic corner of an open line", "M4 12V8Q4 4 8 4H12", "M4 12L4 4L12 4"],
  [
    "smooth cubic and smooth quadratic commands",
    "M4 12C4 8 8 8 8 12S12 16 12 12Q14 8 16 12T20 12",
    "M4 12C4 8 8 8 8 12S12 16 12 12Q14 8 16 12T20 12",
  ],
  [
    "pill ends stay round",
    "M8 7H16A5 5 0 0 1 16 17H8A5 5 0 0 1 8 7Z",
    "M8 7H16A5 5 0 0 1 16 17H8A5 5 0 0 1 8 7Z",
  ],
  ["circle stays round", "M21 12A9 9 0 1 1 3 12A9 9 0 0 1 21 12Z", "M21 12A9 9 0 1 1 3 12A9 9 0 0 1 21 12Z"],
  [
    "open arc is untouched",
    "M21.45 10.89L21.45 11.97A9.73 9.73 0 1 1 15.72 3.11",
    "M21.45 10.89L21.45 11.97A9.73 9.73 0 1 1 15.72 3.11",
  ],
  [
    "straight lines are untouched",
    "M7.94 10.89L11.72 14.68L21.99 3.87",
    "M7.94 10.89L11.72 14.68L21.99 3.87",
  ],
  [
    "corner whose tip would leave the grid stays round",
    "M0.6 12V2.6A2 2 0 0 1 2.6 0.6H12",
    "M0.6 12V2.6A2 2 0 0 1 2.6 0.6H12",
  ],
  ["one dot", "M12 16.5h.01", "M11.996 16.5A0.004 0.004 0 1 0 12.004 16.5A0.004 0.004 0 1 0 11.996 16.5Z"],
  [
    "two dots",
    "M7.14 12.17L7.15 12.17M17.7 12.17L17.71 12.17",
    "M7.136 12.17A0.004 0.004 0 1 0 7.144 12.17A0.004 0.004 0 1 0 7.136 12.17ZM17.696 12.17A0.004 0.004 0 1 0 17.704 12.17A0.004 0.004 0 1 0 17.696 12.17Z",
  ],
  [
    "dot beside a real line",
    "M12 8V13M12 16.5h.01",
    "M12 8L12 13M11.996 16.5A0.004 0.004 0 1 0 12.004 16.5A0.004 0.004 0 1 0 11.996 16.5Z",
  ],
  [
    "relative circle is sealed at its start",
    "M6.5 8.5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0Z",
    "M6.5 8.5a2 2 0 1 0 4 0A2 2 0 1 0 6.5 8.5Z",
  ],
  [
    "seam of a relative second outline",
    "M4 4h4v4h-4zm10 .1l3.1 0l0 3.1l-3.1 0l0 -3.1z",
    "M4 4h4v4h-4zM14 4.1l3.1 0l0 3.1l-3.1 0L14 4.1z",
  ],
  ["seam after a closed outline without a move", "M4 4H8V8H4ZL9 9L4 9L4 4Z", "M4 4H8V8H4ZL9 9L4 9L4 4Z"],
  ["unreadable: unknown command", "M4 4B8 8", "M4 4B8 8"],
  ["unreadable: no command", "4 4L8 8", "4 4L8 8"],
  ["unreadable: number after Z", "M4 4H8V8Z5", "M4 4H8V8Z5"],
  ["unreadable: missing number", "M4 4L8", "M4 4L8"],
  ["empty", "", ""],
];

const BODIES: Array<[name: string, rounded: string, sharp: string]> = [
  [
    "plain paths",
    '<path d="M4 12V8Q4 4 8 4H12"/><path d="M7.94 10.89L11.72 14.68L21.99 3.87"/>',
    '<path d="M4 12L4 4L12 4"/><path d="M7.94 10.89L11.72 14.68L21.99 3.87"/>',
  ],
  [
    "a dot keeps its drawing and takes round ends",
    '<path d="M12 8V13"/><path d="M12 16.5h.01"/>',
    '<path d="M12 8V13"/><path d="M12 16.5h.01" stroke-linecap="round"/>',
  ],
  [
    "a dot with its own weight",
    '<path d="M5.75 12h.01" stroke-width="1.75"/>',
    '<path d="M5.75 12h.01" stroke-linecap="round" stroke-width="1.75"/>',
  ],
  [
    "a dot that already has a cap",
    '<path d="M5.75 12h.01" stroke-linecap="round"/>',
    '<path d="M5.746 12A0.004 0.004 0 1 0 5.754 12A0.004 0.004 0 1 0 5.746 12Z" stroke-linecap="round"/>',
  ],
  [
    "a dot inside a longer path",
    '<path d="M12 8V13M12 16.5h.01"/>',
    '<path d="M12 8L12 13M11.996 16.5A0.004 0.004 0 1 0 12.004 16.5A0.004 0.004 0 1 0 11.996 16.5Z"/>',
  ],
  [
    "mask with its own round setting",
    '<mask id="m1" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff" stroke="none"/><g fill="#000" stroke="#000" stroke-width="3.75" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4H18A2 2 0 0 1 20 6V18A2 2 0 0 1 18 20H6A2 2 0 0 1 4 18V6A2 2 0 0 1 6 4Z"/></g></mask><g mask="url(#m1)"><path d="M2 12H22"/></g>',
    '<mask id="m1" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff" stroke="none"/><g fill="#000" stroke="#000" stroke-width="3.75" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4L20 4L20 20L4 20L4 4L6 4Z"/></g></mask><g mask="url(#m1)"><path d="M2 12H22"/></g>',
  ],
  [
    "clip path",
    '<clipPath id="c1"><path d="M6 4H18A2 2 0 0 1 20 6V18A2 2 0 0 1 18 20H6A2 2 0 0 1 4 18V6A2 2 0 0 1 6 4Z"/></clipPath><g clip-path="url(#c1)"><path d="M2 12H22"/></g>',
    '<clipPath id="c1"><path d="M6 4L20 4L20 20L4 20L4 4L6 4Z"/></clipPath><g clip-path="url(#c1)"><path d="M2 12H22"/></g>',
  ],
  [
    "shapes other than paths",
    '<circle cx="12" cy="12" r="4"/><rect x="4" y="4" width="16" height="16" rx="2"/>',
    '<circle cx="12" cy="12" r="4"/><rect x="4" y="4" width="16" height="16" rx="2"/>',
  ],
  [
    "attribute before the data",
    '<path opacity=".4" d="M4 12V8Q4 4 8 4H12"/>',
    '<path opacity=".4" d="M4 12L4 4L12 4"/>',
  ],
  [
    "no path data",
    '<path/><path d=""/>',
    '<path/><path d=""/>',
  ],
  [
    "empty",
    "",
    "",
  ],
];

const LINE_ROOT =
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round">';
const SHARP_ROOT =
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="square" stroke-linejoin="miter">';

/** Smallest markup with the shape of a Frost icon: clip, blur, plate, face, mark. */
const FROST =
  LINE_ROOT +
  '<clipPath id="fc1"><path d="M6 4H18A2 2 0 0 1 20 6V18A2 2 0 0 1 18 20H6A2 2 0 0 1 4 18V6A2 2 0 0 1 6 4Z"/></clipPath><filter id="ff1" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.5"/></filter><g clip-path="url(#fc1)"><g filter="url(#ff1)"><path d="M4 12V8Q4 4 8 4H12"/></g></g><g stroke="#fff" stroke-width="1.4"><path d="M12 12h.01"/></g></svg>';

describe("sharpPath", () => {
  test.each(PATHS)("%s", (_name, rounded, sharp) => {
    expect(sharpPath(rounded)).toBe(sharp);
    expect(sharpPath(rounded)).toBe(sharp);
  });

  test("odd input never throws", () => {
    const odd = ["Z", "z5", "M", "M 1", "M1 1A", "M1 1A1 1 0 2 0 3 3", "M1e999 1L2 2", "NaN", "M1 1Z Z 7", "\u0000", "M4 4\u00e98"];
    for (const d of odd) expect(typeof sharpPath(d)).toBe("string");
    expect(sharpPath(undefined as unknown as string)).toBeUndefined();
  });
});

describe("sharpBody", () => {
  test.each(BODIES)("%s", (_name, rounded, sharp) => {
    expect(sharpBody(rounded)).toBe(sharp);
    expect(sharpBody(rounded)).toBe(sharp);
  });

  test("odd input never throws", () => {
    for (const html of ["<path", '<path d="', '<path d="M4 4Z5"/>', "plain text", "</svg>", '<path d="$1$&"/>']) {
      expect(sharpBody(html)).toBe(html);
    }
  });
});

describe("sharpRootAttrs", () => {
  test("switches caps and joins, and keeps the rest, the order and the input", () => {
    const attrs = { fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round", class: "gi" };
    const before = { ...attrs };
    expect(Object.entries(sharpRootAttrs(attrs))).toEqual([
      ["fill", "none"],
      ["stroke-linecap", "square"],
      ["stroke-linejoin", "miter"],
      ["class", "gi"],
    ]);
    expect(attrs).toEqual(before);
  });
});

describe("toSharpSvg", () => {
  test.each(BODIES)("%s", (_name, rounded, sharp) => {
    expect(toSharpSvg(LINE_ROOT + rounded + "</svg>")).toBe(SHARP_ROOT + sharp + "</svg>");
  });

  test("adds the attributes when the root has none", () => {
    expect(toSharpSvg('<svg viewBox="0 0 24 24"><path d="M2 2L9 9"/></svg>')).toBe(
      '<svg viewBox="0 0 24 24" stroke-linecap="square" stroke-linejoin="miter"><path d="M2 2L9 9"/></svg>',
    );
  });

  test("leaves Frost and text without an svg untouched", () => {
    expect(toSharpSvg(FROST)).toBe(FROST);
    expect(toSharpSvg("")).toBe("");
    expect(toSharpSvg('<path d="M4 12V8Q4 4 8 4H12"/>')).toBe('<path d="M4 12V8Q4 4 8 4H12"/>');
  });
});

test("Sharp exposes the same functions and the original constants", () => {
  expect(Sharp).toMatchObject({ sharpPath, sharpBody, toSharpSvg, sharpRootAttrs, d: sharpPath, body: sharpBody });
  expect(Sharp.CFG).toEqual({
    tip: 0.75,
    maxTan: 7.2,
    minTurn: 20,
    maxTurn: 150,
    align: 7,
    ratio: 2.6,
    lo: 0.55,
    hi: 23.45,
  });
});

/* -------------------------------------------------------------------------- */
/* Full library                                                               */
/* -------------------------------------------------------------------------- */

interface Engine {
  parseIconDatasetBytes(bytes: Uint8Array): Promise<IconLibraryIndex>;
  renderIconBody(d: IconRecord, options?: RenderIconOptions): RenderedIconBody;
  renderIconSvg(d: IconRecord, options?: RenderIconOptions): string;
}

// Only a missing engine skips these tests. An engine that fails to load fails them.
const enginePath = join(import.meta.dir, "icons.ts");
const hasEngine = existsSync(enginePath);
if (!hasEngine) console.warn("Skipping the full-library Sharp tests: packages/icons/src/icons.ts does not exist yet.");

describe.skipIf(!hasEngine)("full library", () => {
  const load = async (): Promise<{ engine: Engine; lib: IconLibraryIndex }> => {
    const engine = (await import(enginePath)) as Engine;
    const data = Bun.file(join(import.meta.dir, "../../../data/source.bin.gz"));
    return { engine, lib: await engine.parseIconDatasetBytes(new Uint8Array(await data.arrayBuffer())) };
  };

  test("every line-finish variant converts, with the same result each time", async () => {
    const { engine, lib } = await load();
    expect(lib.totalBase).toBeGreaterThanOrEqual(7712);
    const holdouts = new Map([
      ["check-circle-out", 0],
      ["wood-planks", 0],
    ]);
    const problems: string[] = [];
    let variants = 0;
    let changed = 0;
    for (let i = 0; i < lib.totalBase; i++) {
      const icon = lib.getRecord(i);
      for (const style of ["linear", "filled", "duotone", "duostroke"] as const) {
        const { body } = engine.renderIconBody(icon, { style });
        // Not sharpBody(): it would hide a throw inside one path.
        for (const m of body.matchAll(/ d="([^"]+)"/g)) Sharp.convert(m[1]!);
        const sharp = sharpBody(body);
        variants++;
        if (sharp !== body) changed++;
        if (!sharp || /NaN|Infinity|undefined/.test(sharp)) problems.push(`${icon.name} ${style}: bad output`);
        if (sharpBody(body) !== sharp) problems.push(`${icon.name} ${style}: differs on the second call`);
        if (holdouts.has(icon.name) && !icon.v2) holdouts.set(icon.name, holdouts.get(icon.name)! + 1);
      }
    }
    expect(problems).toEqual([]);
    expect(variants).toBe(lib.totalBase * 4);
    expect(changed).toBeGreaterThan(variants / 2);
    expect([...holdouts.values()]).toEqual([4, 4]);
  }, 60_000);

  test("Frost is untouched", async () => {
    const { engine, lib } = await load();
    const touched: string[] = [];
    let frost = 0;
    for (let i = 0; i < lib.totalBase; i++) {
      if (!lib.hasFrost(i)) continue;
      frost++;
      const icon = lib.getRecord(i);
      const svg = engine.renderIconSvg(icon, { style: "frost" });
      if (toSharpSvg(svg) !== svg || engine.renderIconSvg(icon, { style: "frost", corner: "sharp" }) !== svg) touched.push(icon.name);
    }
    expect(frost).toBe(lib.totalFrost);
    expect(frost).toBeGreaterThan(0);
    expect(touched).toEqual([]);
  }, 60_000);
});
