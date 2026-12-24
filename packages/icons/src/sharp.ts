/**
 * Sharp corners: turns Rounded icon markup into its Sharp form.
 *
 * Every rounded corner between two straight edges is squared to the point where
 * the edges meet. Circles, dots, pills and arches are curves of the drawing, not
 * corner radii, and stay round.
 *
 * Apply these functions once, to Rounded line-finish markup. Frost has no Sharp
 * form: `toSharpSvg()` recognises it and returns it untouched, but `sharpBody()`
 * and `sharpRootAttrs()` cannot tell, so do not call them on a Frost body.
 */

export type SharpPoint = [x: number, y: number];
type Flags = [x: boolean, y: boolean];

/** Position of a command in the path string. `own`: it has its own letter. */
interface Source {
  a: number;
  b: number;
  own: boolean;
}

interface SegmentBase {
  p0: SharpPoint;
  p1: SharpPoint;
  src?: Source;
  /** For x and y: the end point was written as a number, not as a relative step. */
  ex?: Flags;
}
interface LineSegment extends SegmentBase {
  t: "L";
  /** The edge that `Z` draws. */
  close?: boolean;
}
interface CubicSegment extends SegmentBase {
  t: "C";
  c1: SharpPoint;
  c2: SharpPoint;
}
interface QuadraticSegment extends SegmentBase {
  t: "Q";
  c1: SharpPoint;
}
interface ArcSegment extends SegmentBase {
  t: "A";
  rx: number;
  ry: number;
  rot: number;
  large: number;
  sweep: number;
}
export type SharpSegment = LineSegment | CubicSegment | QuadraticSegment | ArcSegment;

export interface SharpSubpath {
  segs: SharpSegment[];
  closed: boolean;
  start: SharpPoint;
  ex: Flags;
  /** Text of the numbers the subpath began at, when it began at written numbers. */
  txt: [x: string, y: string] | null;
  /** Where its move command sits in the path string. */
  m: { a: number; b: number } | null;
  dot?: boolean;
  out?: SharpSegment[];
}

/** One squared corner, as collected by `Sharp.convert(d, stats)`. */
export interface SharpCornerStat {
  u: number;
  w: number;
  turn: number;
  t: SharpSegment["t"];
}

/** Limits that decide whether a curve is a corner. Lengths are in 24 grid units, angles in degrees. */
const CFG = {
  tip: 0.75,
  maxTan: 7.2,
  minTurn: 20,
  maxTurn: 150,
  align: 7,
  ratio: 2.6,
  lo: 0.55,
  hi: 23.45,
} as const;

const NUM = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
const ARGS: Record<string, number | undefined> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7 };

/** Path data made only of the pin-point circles that `convert()` writes for dots. */
const DOTS =
  /^(?:M[-\d.]+ [-\d.]+A0\.004 0\.004 0 1 0 [-\d.]+ [-\d.]+A0\.004 0\.004 0 1 0 [-\d.]+ [-\d.]+Z)+$/;

const copy = (p: SharpPoint): SharpPoint => [p[0], p[1]];
const sub = (a: SharpPoint, b: SharpPoint): SharpPoint => [a[0] - b[0], a[1] - b[1]];
const len = (v: SharpPoint): number => Math.hypot(v[0], v[1]);
const unit = (v: SharpPoint): SharpPoint | null => {
  const l = len(v);
  return l > 1e-9 ? [v[0] / l, v[1] / l] : null;
};
const cross = (a: SharpPoint, b: SharpPoint): number => a[0] * b[1] - a[1] * b[0];
const dot = (a: SharpPoint, b: SharpPoint): number => a[0] * b[0] + a[1] * b[1];
const deg = (r: number): number => (r * 180) / Math.PI;
/** Number to text with 3 decimals. */
const f = (n: number): string => {
  const s = (Math.round(n * 1000) / 1000).toString();
  return s === "-0" ? "0" : s;
};
/** Number to text with 4 decimals. */
const g4 = (n: number): string => {
  const s = (Math.round(n * 1e4) / 1e4).toString();
  return s === "-0" ? "0" : s;
};

/** Path data to subpaths in absolute coordinates, or null when it cannot be read. */
function parse(d: string): SharpSubpath[] | null {
  const subs: SharpSubpath[] = [];
  const n = d.length;
  let i = 0;
  let cur: SharpPoint = [0, 0];
  let cmd: string | null = null;
  let S: SharpSubpath | null = null;
  let lastC: SharpPoint | null = null;
  let lastQ: SharpPoint | null = null;
  // For sealing a closed outline (see convert): `ex` says, for x and for y, whether
  // the point the pen is at was written out as a number or is a sum of relative
  // steps; `stx` is the text of the numbers the current outline began at.
  let ex: Flags = [true, true];
  let stx: [string, string] | null = null;
  let first = true;
  let txt = "";

  const skip = (): void => {
    while (i < n) {
      const c = d.charCodeAt(i);
      if (c === 32 || c === 44 || c === 10 || c === 9 || c === 13) i++;
      else break;
    }
  };
  const num = (): number => {
    skip();
    NUM.lastIndex = i;
    const m = NUM.exec(d);
    if (!m) return NaN;
    i = NUM.lastIndex;
    txt = m[0];
    return +m[0];
  };
  const flag = (): number => {
    skip();
    const c = d[i];
    if (c === "0" || c === "1") {
      i++;
      return +c;
    }
    return NaN;
  };
  const open = (): SharpSubpath => {
    const s: SharpSubpath = { segs: [], closed: false, start: copy(cur), ex: [ex[0], ex[1]], txt: stx, m: null };
    subs.push(s);
    return s;
  };

  while (true) {
    skip();
    if (i >= n) break;
    const ch = d[i]!;
    const at = i;
    let own = false;
    if (/[a-zA-Z]/.test(ch)) {
      cmd = ch;
      own = true;
      i++;
      if (cmd === "Z" || cmd === "z") {
        if (S) {
          if (len(sub(cur, S.start)) > 1e-6) S.segs.push({ t: "L", p0: copy(cur), p1: copy(S.start), close: true });
          S.closed = true;
          cur = copy(S.start);
          ex = [S.ex[0], S.ex[1]];
          stx = S.txt;
          S = null;
        }
        lastC = lastQ = null;
        continue;
      }
    } else if (cmd === null) return null;
    else if (cmd === "M") cmd = "L";
    else if (cmd === "m") cmd = "l";

    const U: string = cmd.toUpperCase();
    const rel = cmd !== U;
    const k = ARGS[U];
    // Unknown letter, or a number after Z, which takes none.
    if (!k) return null;
    const a: number[] = [];
    const tx: string[] = [];
    for (let j = 0; j < k; j++) {
      const v = U === "A" && (j === 3 || j === 4) ? flag() : num();
      if (Number.isNaN(v)) return null;
      a.push(v);
      tx.push(txt);
    }
    const from: SharpPoint = cur;
    const P = (x: number, y: number): SharpPoint => (rel ? [from[0] + x, from[1] + y] : [x, y]);

    if (U === "M") {
      cur = P(a[0]!, a[1]!);
      const lit = !rel || first;
      ex = [lit, lit];
      stx = lit ? [tx[0]!, tx[1]!] : null;
      first = false;
      S = open();
      S.m = { a: at, b: i };
      lastC = lastQ = null;
      continue;
    }
    first = false;
    if (!S) S = open();

    let seg: SharpSegment;
    if (U === "L") seg = { t: "L", p0: cur, p1: P(a[0]!, a[1]!) };
    else if (U === "H") seg = { t: "L", p0: cur, p1: [rel ? cur[0] + a[0]! : a[0]!, cur[1]] };
    else if (U === "V") seg = { t: "L", p0: cur, p1: [cur[0], rel ? cur[1] + a[0]! : a[0]!] };
    else if (U === "C") seg = { t: "C", p0: cur, c1: P(a[0]!, a[1]!), c2: P(a[2]!, a[3]!), p1: P(a[4]!, a[5]!) };
    else if (U === "S") {
      const c1: SharpPoint = lastC ? [2 * cur[0] - lastC[0], 2 * cur[1] - lastC[1]] : copy(cur);
      seg = { t: "C", p0: cur, c1, c2: P(a[0]!, a[1]!), p1: P(a[2]!, a[3]!) };
    } else if (U === "Q") seg = { t: "Q", p0: cur, c1: P(a[0]!, a[1]!), p1: P(a[2]!, a[3]!) };
    else if (U === "T") {
      const c1: SharpPoint = lastQ ? [2 * cur[0] - lastQ[0], 2 * cur[1] - lastQ[1]] : copy(cur);
      seg = { t: "Q", p0: cur, c1, p1: P(a[0]!, a[1]!) };
    } else {
      seg = {
        t: "A",
        p0: cur,
        rx: Math.abs(a[0]!),
        ry: Math.abs(a[1]!),
        rot: a[2]!,
        large: a[3]!,
        sweep: a[4]!,
        p1: P(a[5]!, a[6]!),
      };
    }
    lastC = seg.t === "C" ? seg.c2 : null;
    lastQ = seg.t === "Q" ? seg.c1 : null;
    ex = U === "H" ? [!rel, ex[1]] : U === "V" ? [ex[0], !rel] : [!rel, !rel];
    seg.src = { a: at, b: i, own };
    seg.ex = ex;
    S.segs.push(seg);
    cur = copy(seg.p1);
  }
  return subs;
}

/** Unit tangents where a segment starts and ends. Arcs: circular, minor ones only. */
function tangents(s: SharpSegment): [start: SharpPoint, end: SharpPoint] | null {
  if (s.t === "L") {
    const u = unit(sub(s.p1, s.p0));
    return u ? [u, u] : null;
  }
  if (s.t === "C") {
    const a = unit(sub(s.c1, s.p0)) || unit(sub(s.c2, s.p0)) || unit(sub(s.p1, s.p0));
    const b = unit(sub(s.p1, s.c2)) || unit(sub(s.p1, s.c1)) || unit(sub(s.p1, s.p0));
    return a && b ? [a, b] : null;
  }
  if (s.t === "Q") {
    const a = unit(sub(s.c1, s.p0)) || unit(sub(s.p1, s.p0));
    const b = unit(sub(s.p1, s.c1)) || unit(sub(s.p1, s.p0));
    return a && b ? [a, b] : null;
  }
  if (s.large || s.rx < 1e-6 || Math.abs(s.rx - s.ry) > 0.02 * s.rx) return null;
  const ch = sub(s.p1, s.p0);
  const c = len(ch);
  if (c < 1e-6) return null;
  const r = Math.max(s.rx, c / 2);
  const h = Math.sqrt(Math.max(0, r * r - (c * c) / 4));
  const m: SharpPoint = [(s.p0[0] + s.p1[0]) / 2, (s.p0[1] + s.p1[1]) / 2];
  const nrm: SharpPoint = [-ch[1] / c, ch[0] / c];
  // Minor arc: the centre sits left of the chord when sweeping clockwise on screen.
  const sg = s.sweep ? 1 : -1;
  const ctr: SharpPoint = [m[0] + nrm[0] * h * sg, m[1] + nrm[1] * h * sg];
  const r0 = sub(s.p0, ctr);
  const r1 = sub(s.p1, ctr);
  const t0 = unit(s.sweep ? [-r0[1], r0[0]] : [r0[1], -r0[0]]);
  const t1 = unit(s.sweep ? [-r1[1], r1[0]] : [r1[1], -r1[0]]);
  return t0 && t1 ? [t0, t1] : null;
}

const isLine = (s: SharpSegment | null | undefined): s is LineSegment =>
  !!s && s.t === "L" && len(sub(s.p1, s.p0)) > 0.04;

/** The corner point of a fillet, or null when the curve is part of the drawing. */
function corner(
  s: SharpSegment,
  prev: SharpSegment | null | undefined,
  next: SharpSegment | null | undefined,
  stats?: SharpCornerStat[],
): SharpPoint | null {
  if (s.t === "L" || !isLine(prev) || !isLine(next)) return null;
  const tg = tangents(s);
  if (!tg) return null;
  const [t0, t1] = tg;
  // Never null: isLine() has checked both lengths.
  const dp = unit(sub(prev.p1, prev.p0))!;
  const dn = unit(sub(next.p1, next.p0))!;
  const al = Math.cos((CFG.align * Math.PI) / 180);
  if (dot(dp, t0) < al || dot(dn, t1) < al) return null;
  const turn = Math.abs(deg(Math.atan2(cross(dp, dn), dot(dp, dn))));
  if (turn < CFG.minTurn || turn > CFG.maxTurn) return null;
  const den = cross(dp, dn);
  if (Math.abs(den) < 1e-6) return null;
  // p0 + dp * u = p1 - dn * w, with w measured back from p1.
  const ab = sub(s.p1, s.p0);
  const u = cross(ab, dn) / den;
  const w = cross(dp, ab) / den;
  if (!(u > 0.02 && w > 0.02)) return null;
  if (Math.max(u, w) > CFG.maxTan || Math.max(u, w) / Math.min(u, w) > CFG.ratio) return null;
  const P: SharpPoint = [s.p0[0] + dp[0] * u, s.p0[1] + dp[1] * u];
  if (P[0] < CFG.lo || P[0] > CFG.hi || P[1] < CFG.lo || P[1] > CFG.hi) return null;
  // The mitred point must stay on the 24 grid.
  const out = unit(sub(dp, dn));
  const half = ((180 - turn) * Math.PI) / 360;
  if (out) {
    const e = CFG.tip / Math.sin(half);
    const T: SharpPoint = [P[0] + out[0] * e, P[1] + out[1] * e];
    if (T[0] < 0 || T[0] > 24 || T[1] < 0 || T[1] > 24) return null;
  }
  if (s.t === "C") {
    // Handles must sit on the two edges, between the ends and the corner.
    const h0 = sub(s.c1, s.p0);
    const h1 = sub(s.p1, s.c2);
    if (dot(h0, dp) < -1e-3 || dot(h1, dn) < -1e-3 || len(h0) > u * 1.15 + 0.05 || len(h1) > w * 1.15 + 0.05) return null;
    if (
      Math.abs(cross(h0, dp)) > 0.12 * Math.max(0.4, len(h0)) ||
      Math.abs(cross(h1, dn)) > 0.12 * Math.max(0.4, len(h1))
    )
      return null;
  }
  if (s.t === "Q") {
    if (len(sub(s.c1, P)) > 0.25 * Math.max(u, w) + 0.05) return null;
  }
  if (stats) stats.push({ u, w, turn, t: s.t });
  return P;
}

/** Path data to its Sharp form. Dots come out as pin-point circles. */
function convert(d: string, stats?: SharpCornerStat[]): string {
  const subs = parse(d);
  if (!subs) return d;
  let changed = false;
  for (const S of subs) {
    const g = S.segs;
    const n = g.length;
    if (!n) continue;
    let total = 0;
    for (const s of g) total += s.t === "L" ? len(sub(s.p1, s.p0)) : 1;
    if (total < 0.05) {
      // A dot stays a round dot under square caps.
      S.dot = true;
      changed = true;
      continue;
    }
    const out: SharpSegment[] = [];
    for (let k = 0; k < n; k++) {
      const s = g[k]!;
      const prev = k > 0 ? g[k - 1] : S.closed ? g[n - 1] : null;
      const next = k < n - 1 ? g[k + 1] : S.closed ? g[0] : null;
      const P = n > 2 ? corner(s, prev, next, stats) : null;
      if (P) {
        out.push({ t: "L", p0: s.p0, p1: P }, { t: "L", p0: P, p1: s.p1, close: false });
        changed = true;
      } else out.push(s);
    }
    // Join edges that now run straight through.
    const m: SharpSegment[] = [];
    for (const s of out) {
      const q = m[m.length - 1];
      if (q && q.t === "L" && s.t === "L" && !s.close) {
        const a = unit(sub(q.p1, q.p0));
        const b = unit(sub(s.p1, s.p0));
        if (a && b && dot(a, b) > 0.99999) {
          q.p1 = s.p1;
          continue;
        }
        if (!b) continue;
      }
      m.push(s.t === "L" ? { t: "L", p0: s.p0, p1: s.p1, close: s.close } : s);
    }
    S.out = m;
  }

  // A closed outline has to end on the very point it began at. Written in relative
  // steps it can land a hair off, and where corners are pointed a browser then draws
  // a spike at the seam. So the last step of such an outline is written in absolute
  // numbers, and its end point is the text of the point the outline began at. The
  // rest of the path stays as it was written.
  if (!changed) {
    const edits: Array<[from: number, to: number, text: string]> = [];
    let whole = false;
    for (const S of subs) {
      const n = S.segs.length;
      if (!S.closed || !n) continue;
      const z = S.segs[n - 1]!;
      // It ends away from its start: Z draws a real edge.
      if (z.t === "L" && z.close) continue;
      const lit = S.ex[0] && S.ex[1] ? S.txt : null;
      // It already ends on the number it began with.
      if (lit && z.ex![0] && z.ex![1] && z.p1[0] === S.start[0] && z.p1[1] === S.start[1]) continue;
      if (!z.src || (!lit && !S.m)) {
        whole = true;
        break;
      }
      let sx: string;
      let sy: string;
      if (lit) {
        sx = lit[0];
        sy = lit[1];
      } else {
        // The start is itself a sum: write it out, and keep the steps after it relative.
        sx = g4(S.start[0]);
        sy = g4(S.start[1]);
        const src = S.segs[0]!.src;
        edits.push([S.m!.a, S.m!.b, "M" + sx + " " + sy + (n > 1 && src && !src.own ? "l" : "")]);
      }
      const P2 = (q: SharpPoint): string => g4(q[0]) + " " + g4(q[1]);
      const end = sx + " " + sy;
      edits.push([
        z.src.a,
        z.src.b,
        z.t === "L"
          ? "L" + end
          : z.t === "C"
            ? "C" + P2(z.c1) + " " + P2(z.c2) + " " + end
            : z.t === "Q"
              ? "Q" + P2(z.c1) + " " + end
              : "A" + g4(z.rx) + " " + g4(z.ry) + " " + g4(z.rot) + " " + z.large + " " + z.sweep + " " + end,
      ]);
    }
    if (!whole) {
      if (!edits.length) return d;
      let r = d;
      edits.sort((p, q) => q[0] - p[0]);
      for (const e of edits) r = r.slice(0, e[0]) + e[2] + r.slice(e[1]);
      return r;
    }
  }

  let r = "";
  for (const S of subs) {
    const p = S.start;
    if (S.dot) {
      const e = 0.004;
      const arc = "A" + e + " " + e + " 0 1 0 ";
      r += "M" + f(p[0] - e) + " " + f(p[1]) + arc + f(p[0] + e) + " " + f(p[1]) + arc + f(p[0] - e) + " " + f(p[1]) + "Z";
      continue;
    }
    r += "M" + f(p[0]) + " " + f(p[1]);
    const segs = S.out || S.segs;
    segs.forEach((s, k) => {
      const last = k === segs.length - 1;
      // The closing edge is drawn by Z.
      if (s.t === "L" && s.close && last) return;
      // The seam: the point the outline began at.
      const e = S.closed && last ? p : s.p1;
      const end = f(e[0]) + " " + f(e[1]);
      if (s.t === "L") r += "L" + end;
      else if (s.t === "C") r += "C" + f(s.c1[0]) + " " + f(s.c1[1]) + " " + f(s.c2[0]) + " " + f(s.c2[1]) + " " + end;
      else if (s.t === "Q") r += "Q" + f(s.c1[0]) + " " + f(s.c1[1]) + " " + end;
      else r += "A" + f(s.rx) + " " + f(s.ry) + " " + f(s.rot) + " " + s.large + " " + s.sweep + " " + end;
    });
    if (S.closed) r += "Z";
  }
  return r;
}

/**
 * One SVG path data string in its Sharp form. Data that cannot be read comes back
 * as it was. A dot comes back as a pin-point circle; `sharpBody()` keeps the
 * original dot instead and gives it round ends.
 */
export function sharpPath(d: string): string {
  try {
    return convert(d);
  } catch {
    return d;
  }
}

/**
 * The inner markup of a Rounded icon in its Sharp form.
 *
 * Caps and joins come from the root element (see `sharpRootAttrs()`). The gaps cut
 * around badges and slashes keep their own round setting, so a gap stays one even
 * distance from the shape it clears. A path that is only dots keeps its own drawing
 * and takes round ends instead: every renderer draws that the same, where some drop
 * a pin-point circle.
 */
export function sharpBody(html: string): string {
  return html.replace(/<path\b[^>]*>/g, (tag) =>
    tag.replace(/ d="([^"]+)"/, (_, p: string) => {
      const v = sharpPath(p);
      return v !== p && DOTS.test(v) && !/stroke-linecap=/.test(tag)
        ? ' d="' + p + '" stroke-linecap="round"'
        : ' d="' + v + '"';
    }),
  );
}

const ROOT_ATTRS = { "stroke-linecap": "square", "stroke-linejoin": "miter" } as const;

/** Root `<svg>` attributes for the Sharp form. Returns a new map in the same order. */
export function sharpRootAttrs(attrs: Record<string, string>): Record<string, string> {
  return { ...attrs, ...ROOT_ATTRS };
}

/**
 * A complete Rounded `<svg>...</svg>` string in its Sharp form. Frost, known by the
 * blur that only Frost has, comes back untouched, as does text without an `<svg>`.
 */
export function toSharpSvg(svg: string): string {
  const root = /<svg\b(?:[^>"']|"[^"]*"|'[^']*')*>/.exec(svg);
  if (!root || /<feGaussianBlur\b/.test(svg)) return svg;
  let tag = root[0];
  for (const [name, value] of Object.entries(ROOT_ATTRS)) {
    const attr = new RegExp(`(\\s${name}=)(?:"[^"]*"|'[^']*')`);
    tag = attr.test(tag)
      ? tag.replace(attr, `$1"${value}"`)
      : tag.replace(/\s*\/?>$/, (end) => ` ${name}="${value}"${end.trim()}`);
  }
  return svg.slice(0, root.index) + tag + sharpBody(svg.slice(root.index + root[0].length));
}

/** The same functions in one object, with the internals and constants behind them. */
export const Sharp = {
  sharpPath,
  sharpBody,
  toSharpSvg,
  sharpRootAttrs,
  /** Same as `sharpPath`. */
  d: sharpPath,
  /** Same as `sharpBody`. */
  body: sharpBody,
  convert,
  parse,
  tangents,
  CFG,
  DOTS,
} as const;
