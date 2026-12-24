/**
 * The oddy icons drawing engine: decodes the data file, searches it and draws
 * SVG. No dependencies and no DOM, so it runs in Node, Bun, Workers, browsers
 * and design tool plugins.
 */
import { sharpBody, sharpRootAttrs } from "./sharp";
import { renderIconV2Body } from "./icons-v2";
import { createIdFactory, type MakeId } from "./id";
import type {
  IconLibraryIndex,
  IconRecord,
  IconStyleKey,
  IconStyleOption,
  IconVariant,
  RawIconDataset,
  RawIconField,
  RenderedIconBody,
  RenderIconOptions,
} from "./types";

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

export const ICON_STYLES: IconStyleOption[] = [
  { k: "linear", label: "Outline", desc: "Clean single-weight 24px strokes." },
  { k: "filled", label: "Filled", desc: "Solid silhouettes with crisp cutouts." },
  { k: "duotone", label: "Duotone", desc: "40% tinted body with solid accents." },
  { k: "duostroke", label: "Duo Stroke", desc: "Two-tone line hierarchy in one stroke." },
  { k: "frost", label: "Frost", desc: "Three-layer frosted glass with soft glow." },
];

export const STROKE_WEIGHTS = [1, 1.25, 1.5, 1.75] as const;
export const DEFAULT_STROKE_WEIGHT = 1.25;
export const SIZE_PRESETS = [16, 20, 24, 32, 48, 64, 128, 256, 512, 1024] as const;

export const LINE_SWATCHES: Array<{ name: string; hex: string }> = [
  { name: "Default", hex: "currentColor" },
  { name: "Violet", hex: "#663DEC" },
  { name: "Blue", hex: "#2563EB" },
  { name: "Amber", hex: "#D97706" },
  { name: "Coral", hex: "#E5484D" },
  { name: "Green", hex: "#12A150" },
];

export const FROST_SWATCHES: Array<[name: string, plate: string, face: string]> = [
  ["Graphite", "#4A5163", "#C9CEDA"],
  ["Violet", "#663DEC", "#CBBCFF"],
  ["Blue", "#0B5CFF", "#B3CBFF"],
  ["Purple", "#8F1CFF", "#DBB6FF"],
  ["Red", "#F0183C", "#FAB3BF"],
  ["Orange", "#FF6400", "#FFB687"],
  ["Green", "#00A650", "#8AD6AF"],
];

/** Plate and face used when no colour is given. */
const FROST_DEFAULT: readonly [string, string] = ["#0B5CFF", "#B3CBFF"];

/* -------------------------------------------------------------------------- */
/* Finish names                                                               */
/* -------------------------------------------------------------------------- */

const VARIANT_OF: Record<IconStyleKey, IconVariant> = {
  linear: "outline",
  filled: "filled",
  duotone: "duotone",
  duostroke: "duo-stroke",
  frost: "frost",
};

/** Turns a public finish name into its engine key. Engine keys pass through. */
export function toStyleKey(style: IconStyleKey | IconVariant): IconStyleKey {
  if (style === "outline") return "linear";
  if (style === "duo-stroke") return "duostroke";
  if (!Object.hasOwn(VARIANT_OF, style)) throw new TypeError(`Unknown icon finish: ${style}`);
  return style;
}

/** Turns an engine key into its public finish name. */
export function toVariant(key: IconStyleKey): IconVariant {
  return VARIANT_OF[key];
}

/* -------------------------------------------------------------------------- */
/* Data                                                                       */
/* -------------------------------------------------------------------------- */

function pathsToMarkup(list: string[]): string {
  return list
    .map((p) => {
      const pipe = p.indexOf("|");
      return pipe < 0 ? `<path d="${p}"/>` : `<path d="${p.slice(0, pipe)}" ${p.slice(pipe + 1)}/>`;
    })
    .join("");
}

/** Builds a lookup structure over a decoded data file. Icons are decoded on first use. */
export function buildIconIndex(data: RawIconDataset): IconLibraryIndex {
  const rcPos = 2 + data.F.indexOf("Rc");
  const aliasPos = 2 + data.F.length;
  const nameToIndex = new Map<string, number>();
  const catBaseCounts = new Array<number>(data.C.length).fill(0);
  const catFrostCounts = new Array<number>(data.C.length).fill(0);
  let totalFrost = 0;

  data.D.forEach((row, i) => {
    const category = row[1];
    nameToIndex.set(row[0], i);
    catBaseCounts[category]!++;
    // An empty list still means "has Frost": only null means it does not.
    if (row[rcPos] != null) {
      catFrostCounts[category]!++;
      totalFrost++;
    }
  });

  const totalBase = data.D.length;
  const records = new Map<number, IconRecord>();

  const getRecord = (i: number): IconRecord => {
    const hit = records.get(i);
    if (hit) return hit;
    const row = data.D[i];
    if (!row) throw new RangeError(`No icon at index ${i}`);
    const aliases = row[aliasPos];
    const rec: IconRecord = {
      i,
      name: row[0],
      category: data.C[row[1]] ?? "",
      categoryIndex: row[1],
      aliases: Array.isArray(aliases) ? aliases : [],
      hasFrost: row[rcPos] != null,
    };
    data.F.forEach((field: RawIconField, k) => {
      const cell = row[2 + k];
      if (Array.isArray(cell)) rec[field] = pathsToMarkup(cell);
    });
    const v2 = data.V?.[String(i)];
    if (v2) rec.v2 = v2;
    records.set(i, rec);
    return rec;
  };

  return {
    raw: data,
    totalBase,
    totalFrost,
    totalVariants: 4 * totalBase + totalFrost,
    categories: data.C,
    catBaseCounts,
    catFrostCounts,
    catVariantCounts: catBaseCounts.map((n, c) => 4 * n + catFrostCounts[c]!),
    nameToIndex,
    getRecord,
    hasFrost: (i) => data.D[i]?.[rcPos] != null,
  };
}

/** Decodes the bytes of a data file, gzipped or plain JSON, into an indexed library. */
export async function parseIconDatasetBytes(bytes: Uint8Array): Promise<IconLibraryIndex> {
  let text: string;
  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream("gzip"));
    text = await new Response(stream).text();
  } else {
    text = new TextDecoder().decode(bytes);
  }
  return buildIconIndex(JSON.parse(text) as RawIconDataset);
}

/**
 * Finds icons whose name, category or an alias contains the query. Returns row
 * indices in data order. For Frost, only icons that have it are returned.
 */
export function filterIconIndicesCore(
  library: IconLibraryIndex,
  style: IconStyleKey | IconVariant,
  query: string,
  category = "All",
  limit = Infinity
): number[] {
  const q = query.trim().toLowerCase();
  const frostOnly = toStyleKey(style) === "frost";
  const categoryIndex = library.categories.indexOf(category);
  const aliasPos = 2 + library.raw.F.length;
  const results: number[] = [];

  for (let i = 0; i < library.totalBase && results.length < limit; i++) {
    if (frostOnly && !library.hasFrost(i)) continue;
    const row = library.raw.D[i]!;
    if (categoryIndex > 0 && row[1] !== categoryIndex) continue;
    if (q) {
      const aliases = row[aliasPos];
      const hit =
        row[0].toLowerCase().includes(q) ||
        library.categories[row[1]]?.toLowerCase().includes(q) ||
        (Array.isArray(aliases) && aliases.some((a) => a.toLowerCase().includes(q)));
      if (!hit) continue;
    }
    results.push(i);
  }
  return results;
}

/* -------------------------------------------------------------------------- */
/* Frost colours                                                              */
/* -------------------------------------------------------------------------- */

/**
 * Plate and face colours of Frost for one chosen colour: a hand-picked pair for
 * the swatches, otherwise a pair of the same hue. Reads six-digit hex; anything
 * else gives the default pair.
 */
export function frostPair(col?: string): [string, string] {
  const key = (col ?? "").toUpperCase();
  const swatch = FROST_SWATCHES.find(([, plate]) => plate === key);
  if (swatch) return [swatch[1], swatch[2]];
  const m = key.match(/^#?([0-9A-F]{2})([0-9A-F]{2})([0-9A-F]{2})$/);
  if (!m) return [...FROST_DEFAULT];
  const r = parseInt(m[1]!, 16) / 255;
  const g = parseInt(m[2]!, 16) / 255;
  const b = parseInt(m[3]!, 16) / 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  const dl = mx - mn;
  let h = 0;
  let s = 0;
  if (dl) {
    s = dl / (1 - Math.abs(2 * l - 1));
    h = mx === r ? ((g - b) / dl) % 6 : mx === g ? (b - r) / dl + 2 : (r - g) / dl + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const hsl = (L: number) => `hsl(${h.toFixed(0)} ${(s * 100).toFixed(0)}% ${(L * 100).toFixed(0)}%)`;
  return [hsl(Math.min(Math.max(l - 0.22, 0.42), 0.58)), hsl(Math.min(Math.max(l + 0.12, 0.8), 0.86))];
}

/* -------------------------------------------------------------------------- */
/* Drawing from the original (v1) layers                                      */
/* -------------------------------------------------------------------------- */

const RM = '<rect width="24" height="24" fill="#fff" stroke="none"/>';
const MA = 'maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"';

/** Icons whose layers do not trace their outline, so Duo Stroke keeps the plain line. */
const DS_PLAIN = new Set([
  "zen-stones-stack",
  "meadow-grass",
  "mind-spark",
  "bridge",
  "sprout-pair",
  "tic-tac-toe",
]);

const splitMarkup = (s?: string): string[] => (s || "").match(/<path[^>]*\/>/g) || [];

/* Bodies joined across a hidden seam carry their real open stroke in data-o. */
const openLine = (s?: string): string =>
  (s || "").replace(/d="[^"]*" data-o="([^"]*)"/g, 'd="$1"');
const bodyFill = (s?: string): string =>
  s
    ? s.includes("data-o")
      ? `<g stroke="none">${s}</g><g fill="none">${openLine(s)}</g>`
      : s
    : "";

/** Frost: a coloured plate, a milky face with the plate glowing through, white details. */
function renderFrost(d: IconRecord, plate: string, face: string, id: MakeId): string {
  const clip = id("fc");
  const blur = id("ff");
  const front = (d.F || "") + (d.A || "");
  const rear = (closedWidth: string, openWidth: number) =>
    `<g class="fr"><g fill="${plate}" stroke="${plate}"${closedWidth}>${d.Rc || ""}</g><g stroke="${plate}" stroke-width="${openWidth}">${d.Ro || ""}</g></g>`;
  return `<clipPath id="${clip}">${front}</clipPath><filter id="${blur}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.5"/></filter>${rear("", 1.5)}<g fill="${face}" stroke="${face}">${front}</g><g clip-path="url(#${clip})"><g filter="url(#${blur})">${rear(' stroke-width="1.9"', 2.3)}</g></g><g stroke="#fff" stroke-width="1.25">${d.K || ""}<g fill="#fff">${d.Kf || ""}</g></g>`;
}

/** The four line finishes, for icons that have no v2 artwork. */
function renderOriginal(
  d: IconRecord,
  style: Exclude<IconStyleKey, "frost">,
  w: number,
  id: MakeId
): string {
  const inner = d.inner || "";
  const lite = (s: string) => `<g opacity=".4">${s}</g>`;

  if (style === "linear") return inner;

  if (style === "filled") {
    if (!d.F) return `<g stroke-width="${Number((w * 1.6).toFixed(2))}">${inner}</g>`;
    const cut = id("ya");
    let s = `<mask id="${cut}" ${MA}>${RM}<g stroke="#000">${d.K || ""}${d.C || ""}${d.X || ""}<g fill="#000">${d.Kf || ""}</g></g></mask><g mask="url(#${cut})" fill="currentColor">${bodyFill(d.F)}${bodyFill(d.A)}</g>${d.O || ""}`;
    if (d.X) {
      const outside = id("yb");
      s += `<mask id="${outside}" ${MA}>${RM}<g fill="#000" stroke="#000">${d.F}</g></mask><g mask="url(#${outside})">${d.X}</g>`;
    }
    return s;
  }

  const hasDetails = Boolean(d.K || d.Kf || d.X || d.O || d.A);

  if (style === "duotone") {
    if (!d.F) return d.T || inner;
    if (!hasDetails) {
      return `<g opacity=".4" fill="currentColor" stroke="none">${d.F}</g>${openLine(d.F)}`;
    }
    let channelMask = "";
    let channelAttr = "";
    if (d.C) {
      const u = id("yc");
      channelMask = `<mask id="${u}" ${MA}>${RM}<g stroke="#000">${d.C}</g></mask>`;
      channelAttr = ` mask="url(#${u})"`;
    }
    let accent = "";
    if (d.A) {
      const u = id("yd");
      accent = `<mask id="${u}" ${MA}>${RM}<g stroke="#000">${d.K || ""}${d.C || ""}</g></mask><g mask="url(#${u})" fill="currentColor">${bodyFill(d.A)}</g>`;
    }
    return `${channelMask}<g${channelAttr}><g opacity=".4" fill="currentColor">${bodyFill(d.F)}</g></g>${accent}${d.K || ""}<g fill="currentColor">${d.Kf || ""}</g>${d.X || ""}${d.O || ""}`;
  }

  // Duo Stroke: the lines of Outline, with the body line at 40%.
  if (DS_PLAIN.has(d.name)) return inner;
  if (d.F) {
    if (hasDetails) {
      return lite(openLine(d.F)) + openLine(d.A) + (d.K || "") + (d.Kf || "") + (d.X || "") + (d.O || "");
    }
    const ps = splitMarkup(d.F);
    if (ps.length < 2) return inner;
    return (
      lite(ps.filter((_, k) => k % 2 === 1).join("")) + ps.filter((_, k) => k % 2 === 0).join("")
    );
  }
  if (d.T) {
    const ps = splitMarkup(d.T);
    const a = ps.filter((p) => !p.includes("opacity="));
    const b = ps.filter((p) => p.includes("opacity="));
    const bare = (p: string) => p.replace(/ opacity="[^"]*"/, "");
    if (a.length && b.length) {
      const [lo, hi] = a.length < b.length ? [a, b] : [b, a];
      return lite(lo.map(bare).join("")) + hi.map(bare).join("");
    }
  }
  // Line-only icons: the first stroke, the main shape, goes light.
  const ps = splitMarkup(inner);
  return ps.length > 1 ? lite(ps[0]!) + ps.slice(1).join("") : inner;
}

/* -------------------------------------------------------------------------- */
/* Rendering                                                                  */
/* -------------------------------------------------------------------------- */

/** Draws one icon as root attributes plus inner markup, without the `<svg>` element. */
export function renderIconBody(d: IconRecord, options: RenderIconOptions = {}): RenderedIconBody {
  const size = options.size ?? 24;
  const strokeWidth = options.strokeWidth ?? DEFAULT_STROKE_WEIGHT;
  const requested = toStyleKey(options.style ?? "linear");
  const style: IconStyleKey = requested === "frost" && !d.hasFrost ? "linear" : requested;
  const id = createIdFactory(options.idPrefix ?? `oddy-${d.name}-${toVariant(style)}`);
  const ink = (options.forExport && options.color) || "currentColor";

  let body: string;
  if (style === "frost") {
    const [plate, face] = frostPair(options.color);
    body = renderFrost(d, options.plate ?? plate, options.face ?? face, id);
  } else {
    body = d.v2
      ? renderIconV2Body(d.v2, style, strokeWidth, id)
      : renderOriginal(d, style, strokeWidth, id);
  }

  const attrs: Record<string, string> = {
    xmlns: "http://www.w3.org/2000/svg",
    width: String(size),
    height: String(size),
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: ink,
    "stroke-width": String(strokeWidth),
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  };

  // Sharp corners are a transform of the finished Rounded drawing, applied once. Frost has no
  // Sharp form, so it is left as drawn.
  if (options.corner === "sharp" && style !== "frost") {
    body = sharpBody(body);
    Object.assign(attrs, sharpRootAttrs(attrs));
  }

  if (ink !== "currentColor") body = body.split("currentColor").join(ink);
  if (!options.forExport) {
    attrs.class = "gi";
    attrs["aria-hidden"] = "true";
  }
  return { attrs, body, isFrost: style === "frost" };
}

/** Draws one icon as a complete `<svg>` element. */
export function renderIconSvg(d: IconRecord, options: RenderIconOptions = {}): string {
  const { attrs, body } = renderIconBody(d, options);
  const attrText = Object.entries(attrs)
    .map(([name, value]) => ` ${name}="${value}"`)
    .join("");
  return `<svg${attrText}>${body}</svg>`;
}
