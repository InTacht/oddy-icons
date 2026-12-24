/**
 * Shared contracts for oddy icons.
 *
 * Types only: no runtime code and no imports, so any package, script or plugin
 * in this repo can depend on this file without pulling anything else in.
 */

/* -------------------------------------------------------------------------- */
/* Finishes and corners                                                       */
/* -------------------------------------------------------------------------- */

/** Public finish names, used in every package API, file path and document. */
export type IconVariant = "outline" | "filled" | "duotone" | "duo-stroke" | "frost";

/** Corner treatment. Frost has no Sharp form and always ignores this. */
export type IconCorner = "rounded" | "sharp";

/**
 * Finish keys used inside the drawing engine.
 *
 * | IconStyleKey | IconVariant  | Label      |
 * | ------------ | ------------ | ---------- |
 * | `linear`     | `outline`    | Outline    |
 * | `filled`     | `filled`     | Filled     |
 * | `duotone`    | `duotone`    | Duotone    |
 * | `duostroke`  | `duo-stroke` | Duo Stroke |
 * | `frost`      | `frost`      | Frost      |
 */
export type IconStyleKey = "linear" | "filled" | "duotone" | "duostroke" | "frost";

/** The four line finishes: the ones drawn from v2 artwork. Frost never uses it. */
export type IconV2Style = Exclude<IconStyleKey, "frost">;

/** One entry of the engine's list of finishes. */
export interface IconStyleOption {
  k: IconStyleKey;
  label: string;
  desc: string;
}

/* -------------------------------------------------------------------------- */
/* Data file                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Names of the original (v1) artwork layers, in the order the current data
 * file lists them in `RawIconDataset.F`. Always look positions up through `F`.
 *
 * - `inner`: the complete Outline drawing
 * - `F`: body, `K`: inner line details, `Kf`: inner solid details
 * - `X`: marks that cross the body, `O`: lines outside the body
 * - `T`: two-tone drawing for icons without a body
 * - `Rc`, `Ro`: rear shapes of Frost, closed and open
 * - `A`: accent shape, `C`: lines cut out of the body
 */
export type RawIconField =
  | "inner"
  | "F"
  | "K"
  | "Kf"
  | "X"
  | "O"
  | "T"
  | "Rc"
  | "Ro"
  | "A"
  | "C";

/**
 * One cell of a row after the name and category.
 *
 * A layer cell is a list of path strings, or `null` when the icon has no such
 * layer. A path string is SVG path data, optionally followed by `|` and extra
 * attributes, for example `M5.75 12h.01|stroke-width="1.75"`.
 *
 * An empty list is not the same as `null`. Most Frost icons have `Rc: []`, and
 * "`Rc` is not null" is the test for "this icon has Frost".
 */
export type RawIconCell = string[] | null;

/**
 * One icon: `[name, categoryIndex, ...layers, aliases?]`.
 *
 * - index 0: icon name in kebab case, unique
 * - index 1: position in `RawIconDataset.C`
 * - index `2 + k`: the layer named `RawIconDataset.F[k]`
 * - index `2 + F.length`: aliases as a list of names. Absent (the row is one
 *   cell shorter) when the icon has none.
 */
export type RawIconRow = [name: string, categoryIndex: number, ...cells: RawIconCell[]];

/** The decoded JSON of the icon data file. */
export interface RawIconDataset {
  /** Category names. Index 0 is `All`, a filter label that no icon belongs to. */
  C: string[];
  /** Layer names, in the order rows store them. */
  F: RawIconField[];
  /** Icons. A row's position is the icon's index everywhere else in the file. */
  D: RawIconRow[];
  /** Finer group names. Index 0 is `All`. Used for search, never for drawing. */
  G?: string[];
  /** For each row of `D`, its position in `G`. Same length as `D`. */
  GI?: number[];
  /**
   * Updated (v2) artwork, keyed by row index written as a string. Used by every
   * finish except Frost. A row without an entry is drawn from its v1 layers.
   */
  V?: Record<string, IconV2Data>;
}

/**
 * An on or off switch in v2 artwork. The data file mostly stores `1`, sometimes
 * `true` or `false`, and leaves the key out when off. Test truthiness, except
 * where a field's comment names a specific value.
 */
export type IconV2Flag = boolean | number;

/**
 * Updated (v2) artwork for one icon. Unlike v1 layers, the string layers here
 * are ready-made SVG markup, not path lists.
 */
export interface IconV2Data {
  /** Body. Paths may carry `data-o`, the real open stroke of a joined body. */
  F?: string;
  /** Inner line details. */
  K?: string;
  /** `K` extended past the body edge, for clean cuts. Falls back to `K`. */
  Ke?: string;
  /** Inner solid details. */
  Kf?: string;
  /** Marks that cross the body. */
  X?: string;
  /** Lines outside the body, tucked behind it unless `tuck` is `false`. */
  O?: string;
  /** Lines outside the body that are never tucked. */
  Ou?: string;
  /** Accent shape. */
  A?: string;
  /** Lines cut out of the body. */
  C?: string;
  /** As `C`, cut with flat line ends. */
  Cf?: string;
  /** Two-tone drawing for icons without a body. */
  T?: string;
  /** The complete Outline drawing, for icons without a body. */
  inner?: string;
  /** Positions of the `K` paths that are clipped to the body. */
  cb?: number[];
  /** Pairs of path data, `[behind, front]`: hide the first where the second covers it. */
  hide?: Array<[behind: string, front: string]>;
  /**
   * Complete drawing for a finish the layers cannot express. May contain the
   * placeholders `@@SW@@` (stroke width) and `@@HW@@` (gap width), and its own ids.
   */
  raw?: Partial<Record<IconV2Style, string>>;
  /** Pure stroke icon: ignore the body. */
  ps?: IconV2Flag;
  /** Duo Stroke: use the plain Outline drawing. */
  dsp?: IconV2Flag;
  /** Cut a gap around `X`. */
  halo?: IconV2Flag;
  /** Slash cut beside `X`. Exactly `-1` puts the cut on the other side. */
  slash?: IconV2Flag;
  /** Filled and Duotone: `X` is cut out of the body and drawn only outside it. */
  cutX?: IconV2Flag;
  /** Exactly `false` stops `O` being tucked behind the body. Absent means tuck. */
  tuck?: boolean;
  /** Filled: the body sits in front of the accent. */
  occF?: IconV2Flag;
  /** Duotone: keep the accent clear of the body in front of it. */
  occD?: IconV2Flag;
  /** Duotone: as `occD`, with a wider gap. */
  occD3?: IconV2Flag;
  /** Filled and Duotone: keep the body clear of the accent in front of it. */
  occA?: IconV2Flag;
  /** Duotone: as `occA`, with a narrow gap. */
  occA1?: IconV2Flag;
  /** Filled and Duotone: keep `O` clear of the body. */
  occO?: IconV2Flag;
  /** Duotone: cut `Kf` out of the accent instead of painting it. */
  kfCutA?: IconV2Flag;
  /** Filled and Duotone: fill and stroke the body along its whole closed outline. */
  full?: IconV2Flag;
  /** Layered body: `F` lists shapes back to front, each clear of those in front. */
  lay?: IconV2Flag;
  /** Corner badge: a tighter gap between the badge and the body. */
  hb?: IconV2Flag;
  /** The accent is a closed solid badge: no stroke, tightest gap. */
  crispA?: IconV2Flag;
  /** Fill `Kf` without a stroke. */
  kfNS?: IconV2Flag;
  /** `halo` with round ends, cut from Duotone as well as Filled. */
  haloR?: IconV2Flag;
  /** The badge gap also clears the body's inner details. */
  bh?: IconV2Flag;
  /** With `bh`: positions of the `K` paths that belong to the badge. */
  bk?: number[];
  /** With `bh`: positions of the `Kf` paths that belong to the badge. */
  bkf?: number[];
  /** Outline and Duo Stroke: the body outline also stops at the badge gap. */
  haloF?: IconV2Flag;
  /** Duo Stroke: draw the outer strokes in full ink. */
  inkO?: IconV2Flag;
  /** Duo Stroke: draw the accent with the inner details, in full ink. */
  innerA?: IconV2Flag;
  /** Hollow search lens: the accent is a line drawing. */
  lensA?: IconV2Flag;
  /** Hollow search lens: `Kf` is a line drawing. */
  lensKf?: IconV2Flag;
  /** Hollow search lens: extra line drawing on top. */
  lensS?: string;
}

/* -------------------------------------------------------------------------- */
/* Indexed library                                                            */
/* -------------------------------------------------------------------------- */

/**
 * One decoded icon. The v1 layers are SVG markup here: each path list of the
 * row joined into `<path/>` elements. A layer is `undefined` when its cell was
 * `null`, and an empty string when its cell was an empty list.
 */
export interface IconRecord extends Partial<Record<RawIconField, string>> {
  /** Row index in `RawIconDataset.D`. */
  i: number;
  name: string;
  category: string;
  categoryIndex: number;
  /** Other names for this icon. Empty when it has none. */
  aliases: string[];
  hasFrost: boolean;
  v2?: IconV2Data;
}

/** Lookup structure built once over a decoded data file. */
export interface IconLibraryIndex {
  raw: RawIconDataset;
  /** Number of icons. */
  totalBase: number;
  /** Number of icons that have Frost. */
  totalFrost: number;
  /** Rounded variants: `4 * totalBase + totalFrost`. */
  totalVariants: number;
  /** `raw.C`, including `All` at index 0. */
  categories: string[];
  /** Per category, indexed like `categories`. The `All` entry is 0. */
  catBaseCounts: number[];
  catFrostCounts: number[];
  catVariantCounts: number[];
  nameToIndex: Map<string, number>;
  getRecord: (i: number) => IconRecord;
  hasFrost: (i: number) => boolean;
}

/* -------------------------------------------------------------------------- */
/* Rendering                                                                  */
/* -------------------------------------------------------------------------- */

/** Options shared by `renderIconSvg()` and `renderIconBody()`. */
export interface RenderIconOptions {
  /**
   * Finish, as an engine key or a public name. Default `linear` (Outline).
   * Frost falls back to Outline on icons that have no Frost artwork.
   */
  style?: IconStyleKey | IconVariant;
  /** Default `rounded`. Ignored by Frost. */
  corner?: IconCorner;
  /** Width and height in pixels. Default 24. */
  size?: number;
  /** Default 1.25. Ignored by the layers of Frost. */
  strokeWidth?: number;
  /**
   * Line finishes: draws in `currentColor`, and this colour is written into the
   * markup only with `forExport`. Frost: the plate and face pair is derived
   * from this colour. Not escaped, so validate untrusted input first.
   */
  color?: string;
  /** Frost only: rear plate colour. Overrides the one derived from `color`. */
  plate?: string;
  /** Frost only: front face colour. Overrides the one derived from `color`. */
  face?: string;
  /**
   * Start of every id inside the SVG. Ids are `<idPrefix>-<part><n>`, with `n`
   * counting from the start of each call, so equal input gives equal output.
   * Default `oddy-<name>-<variant>`, using the public name of the finish drawn.
   *
   * The default does not vary with corner, stroke width or colour. Pass a unique
   * prefix when drawing the same icon more than once in one document.
   */
  idPrefix?: string;
  /**
   * Standalone file output: writes `color` in place of `currentColor` and leaves
   * out the `class` and `aria-hidden` attributes of the root element.
   */
  forExport?: boolean;
}

/** Return value of `renderIconBody()`: an icon without its `<svg>` wrapper. */
export interface RenderedIconBody {
  /** Attributes for the root `<svg>`, under their SVG names (`stroke-width`). */
  attrs: Record<string, string>;
  /** Markup that goes inside the root `<svg>`. */
  body: string;
  /** True when Frost was drawn, false when it fell back to Outline. */
  isFrost: boolean;
}

/* -------------------------------------------------------------------------- */
/* Build output                                                               */
/* -------------------------------------------------------------------------- */

/** Summary printed as JSON by the data stripper. All sizes are in bytes. */
export interface StripReport {
  /** Size of the delivered file's JSON. */
  rawBytesBefore: number;
  /** Size of the generated file's JSON. */
  rawBytesAfter: number;
  /** Size of the delivered `.bin.gz`. */
  gzipBytesBefore: number;
  /** Size of the generated `.bin.gz`. */
  gzipBytesAfter: number;
  iconsTotal: number;
  /** Icons with an entry in `V`. */
  iconsWithV2: number;
  iconsWithFrost: number;
  /** Rows that lost at least one v1 layer. */
  rowsStripped: number;
  /** Rows kept in full because they have no v2 artwork. */
  rowsKeptFull: number;
}

/** Public description of one icon, as listed in `icons.json`. */
export interface IconMetadata {
  name: string;
  category: string;
  aliases: string[];
  /** Finishes this icon really has. Only some icons list `frost`. */
  finishes: IconVariant[];
}
