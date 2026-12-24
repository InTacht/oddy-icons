/**
 * Drawing code for the updated (v2) artwork, used by Outline, Filled, Duotone
 * and Duo Stroke. Frost never comes here: it draws from the original layers.
 */
import type { MakeId } from "./id";
import type { IconV2Data, IconV2Style } from "./types";

const RM = '<rect width="24" height="24" fill="#fff" stroke="none"/>';
const MA = 'maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"';
const ROUND = 'stroke-linecap="round" stroke-linejoin="round"';

/** Rounds to a fixed number of decimals without trailing zeros. */
const num = (n: number, digits = 2): number => Number(n.toFixed(digits));

const paths = (s?: string): string[] => (s || "").match(/<path[^>]*\/>/g) || [];

/** Content seen through a mask that starts white: black parts of `shape` hide it. */
function masked(id: string, shape: string, content: string): string {
  return `<mask id="${id}" ${MA}>${RM}${shape}</mask><g mask="url(#${id})">${content}</g>`;
}

/* Bodies joined across a hidden seam carry their real open stroke in data-o. */

/** Line version: every path follows its real open stroke. */
const ln = (s?: string): string => (s || "").replace(/d="[^"]*" data-o="([^"]*)"/g, 'd="$1"');
/** Closed version: every path keeps its joined shape. */
const stripO = (s?: string): string => (s || "").replace(/ data-o="[^"]*"/g, "");
/** Fills the joined shape and strokes the real line. */
const bp = (s?: string): string =>
  s ? (s.includes("data-o") ? `<g stroke="none">${s}</g><g fill="none">${ln(s)}</g>` : s) : "";
const bpf = (d: IconV2Data, s?: string): string => ((d.full || d.cutX) && s ? stripO(s) : bp(s));

/* -------------------------------------------------------------------------- */
/* Badges, lenses and slashes                                                 */
/* -------------------------------------------------------------------------- */

/** Width of the gap around an accent badge that sits in front of the body. */
const badgeGap = (d: IconV2Data, w: number): number => num(w * (d.crispA ? 1.9 : d.hb ? 2.6 : 3.0));

const accFill = (d: IconV2Data): string => (d.crispA ? d.A || "" : bp(d.A));

const haloCutR = (d: IconV2Data, w: number): string =>
  `<g stroke-width="${num(w * (d.hb ? 2.5 : 2.8))}" ${ROUND}>${d.X}</g>`;

function slashCutShape(d: IconV2Data, w: number): string {
  if (!d.slash || !d.X) return "";
  const off = num(w * 0.74);
  return `<g transform="translate(${d.slash === -1 ? -off : off} ${-off})" stroke-width="${num(w * 1.15)}" stroke-linecap="butt">${d.X}</g>`;
}

const lens = (s?: string): string => (s ? `<g fill="none" stroke="currentColor">${s}</g>` : "");

const kfEl = (d: IconV2Data, s: string, color: string): string =>
  d.lensKf
    ? `<g fill="none" stroke="${color}">${s}</g>`
    : `<g fill="${color}"${d.kfNS ? ' stroke="none"' : ""}>${s}</g>`;

/** The badge with its gap, as cut out of whatever sits behind it. */
function badgeCutShape(d: IconV2Data, w: number): string {
  if (d.occA && d.A) {
    return `<g fill="#000" stroke="#000" stroke-width="${badgeGap(d, w)}" ${ROUND}>${d.A}${d.lensA ? d.Ou || "" : ""}</g>`;
  }
  return d.halo && d.X ? haloCutR(d, w) : "";
}

function behindBadge(d: IconV2Data, content: string, w: number, part: string, id: MakeId): string {
  const shape = content ? badgeCutShape(d, w) : "";
  return shape ? masked(id(part), shape, content) : content;
}

/** Inner details (K paths) of either the badge or the body behind it. */
function detailsOf(
  d: IconV2Data,
  badge: boolean,
  K: string | undefined,
  outer: boolean,
  w: number,
  id: MakeId
): string {
  const own = new Set(d.occA ? d.bk || [] : []);
  const cb = new Set(d.cb || []);
  const ps = paths(K)
    .map((p, i) => ({ p, i }))
    .filter(({ i }) => own.has(i) === badge);
  const pick = (clipped: boolean) =>
    ps
      .filter(({ i }) => cb.has(i) === clipped)
      .map(({ p }) => p)
      .join("");
  const sil = (d.F || "") + (d.A || "");
  return pick(false) + (outer ? clipWrapOuter(pick(true), sil, w, id) : clipWrap(pick(true), sil, id));
}

/* -------------------------------------------------------------------------- */
/* Layered bodies                                                             */
/* -------------------------------------------------------------------------- */

/** Outline and Duo Stroke: a rear outline stops at the edge of every shape in front. */
function layLines(d: IconV2Data, w: number, id: MakeId): string {
  if (!d.lay) return ln(d.F);
  const fs = paths(d.F);
  const aFront = d.A && !d.occF ? d.A : "";
  return fs
    .map((p, k) => {
      const front = stripO(fs.slice(k + 1).join("") + aFront);
      if (!front) return ln(p);
      const shape = `<g fill="#000" stroke="#000" stroke-width="${num(w * 0.92, 3)}">${front}</g>`;
      return masked(id("yq"), shape, ln(p));
    })
    .join("");
}

/** Filled and Duotone: a rear body keeps an even gap from every shape in front. */
function layStack(d: IconV2Data, w: number, wrap: (s: string) => string, id: MakeId): string {
  const fs = paths(d.F);
  const aFront = d.A && !d.occF ? d.A : "";
  return fs
    .map((p, k) => {
      const front = fs.slice(k + 1).join("") + aFront;
      const body = wrap(stripO(p));
      return front ? masked(id("yl"), wideShape(front, w), body) : body;
    })
    .join("");
}

/* -------------------------------------------------------------------------- */
/* Clips and masks                                                            */
/* -------------------------------------------------------------------------- */

/** A shape grown by the standard gap. */
const wideShape = (s: string, w: number): string =>
  `<g fill="#000" stroke="#000" stroke-width="${num(w * 3.0)}" ${ROUND}>${s}</g>`;

/** Outer strokes stop at the body's edge, as if tucked behind it. */
function tuckOuter(d: IconV2Data, id: MakeId): string {
  if (!d.O) return "";
  if (!d.F || d.tuck === false) return d.O;
  return masked(id("yk"), `<g fill="#000" stroke="#000">${d.F}${d.A || ""}</g>`, d.O);
}

/** Filled and Duotone: as `tuckOuter`, or with a full gap for `occO`. */
function outerStrokes(d: IconV2Data, w: number, part: string, id: MakeId): string {
  return d.occO && d.O ? masked(id(part), wideShape((d.F || "") + (d.A || ""), w), d.O) : tuckOuter(d, id);
}

function splitPaths(s: string | undefined, positions: number[] | undefined): { in: string; out: string } {
  const ps = paths(s);
  const set = new Set(positions || []);
  return {
    in: ps.filter((_, i) => set.has(i)).join(""),
    out: ps.filter((_, i) => !set.has(i)).join(""),
  };
}

/** Clips to the fill of the silhouette. */
function clipWrap(content: string, sil: string, id: MakeId): string {
  if (!content) return "";
  const u = id("yi");
  return `<clipPath id="${u}">${sil}</clipPath><g clip-path="url(#${u})">${content}</g>`;
}

/** Clips to the outer edge of the stroked silhouette. */
function clipWrapOuter(content: string, sil: string, w: number, id: MakeId): string {
  if (!content) return "";
  const u = id("yx");
  return `<mask id="${u}" ${MA}><g fill="#fff" stroke="#fff" stroke-width="${w}" ${ROUND}>${sil}</g></mask><g mask="url(#${u})">${content}</g>`;
}

/** Keeps only the part of the content that lies outside the body's fill. */
function outsideBody(d: IconV2Data, content: string, part: string, id: MakeId): string {
  const u = id(part);
  const hole = ((d.F || "").match(/\sd="([^"]*)"/g) || []).map((s) => s.slice(4, -1)).join(" ");
  return `<defs><clipPath id="${u}" clipPathUnits="userSpaceOnUse"><path clip-rule="evenodd" d="M-4 -4H28V28H-4Z ${hole}"/></clipPath></defs><g clip-path="url(#${u})">${content}</g>`;
}

function outerDetails(d: IconV2Data, w: number, id: MakeId): string {
  const K = d.Ke || d.K || "";
  if (!d.cb || !d.cb.length || !K) return K;
  const s = splitPaths(K, d.cb);
  return s.out + clipWrapOuter(s.in, (d.F || "") + (d.A || ""), w, id);
}

function bodyDetails(d: IconV2Data, id: MakeId): string {
  if (!d.cb || !d.cb.length || !d.K) return d.K || "";
  const s = splitPaths(d.K, d.cb);
  return s.out + clipWrap(s.in, (d.F || "") + (d.A || ""), id);
}

/** Duo Stroke: inner strokes stop at the inner edge of the lighter body stroke. */
function duoInnerMask(content: string, sil: string, w: number, part: string, id: MakeId): string {
  if (!content) return "";
  const u = id(part);
  return `<mask id="${u}" ${MA}><g fill="#fff" stroke="#000" stroke-width="${w}" ${ROUND}>${sil}</g></mask><g mask="url(#${u})">${content}</g>`;
}

/** Removes the exact stroked footprint of `blocker`, so meeting strokes never overlap. */
function strokeExclude(content: string, blocker: string, w: number, part: string, id: MakeId): string {
  if (!content || !blocker) return content;
  return masked(id(part), `<g fill="none" stroke="#000" stroke-width="${w}" ${ROUND}>${blocker}</g>`, content);
}

/** Two tones for icons without a body, shared by Duotone and Duo Stroke. */
function renderPureTwoTone(d: IconV2Data, w: number, id: MakeId): string {
  const join = (lo: string, hi: string) => `<g opacity=".4">${strokeExclude(lo, hi, w, "yt", id)}</g>${hi}`;
  if (d.T) {
    const ps = paths(d.T);
    const hi = ps.filter((p) => !p.includes("opacity=")).join("");
    const lo = ps
      .filter((p) => p.includes("opacity="))
      .map((p) => p.replace(/ opacity="[^"]*"/, ""))
      .join("");
    if (hi && lo) return join(lo, hi);
  }
  const ps = paths(d.inner);
  return ps.length > 1 ? join(ps[0]!, ps.slice(1).join("")) : d.inner || "";
}

/** Line finishes: a front shape hides the line of the shape behind it. */
function applyHide(d: IconV2Data, markup: string, id: MakeId): string {
  let defs = "";
  let s = markup;
  for (const [behind, front] of d.hide || []) {
    const open = `<path d="${behind}"`;
    if (!s.includes(open)) continue;
    const u = id("yh");
    defs += `<mask id="${u}" ${MA}>${RM}<path d="${front}" fill="#000" stroke="#000"/></mask>`;
    s = s
      .split(open)
      .map((part, k) => {
        if (!k) return part;
        const end = part.indexOf("/>") + 2;
        return `<g mask="url(#${u})">${open}${part.slice(0, end)}</g>${part.slice(end)}`;
      })
      .join("");
  }
  return defs + s;
}

/* -------------------------------------------------------------------------- */
/* Finishes                                                                   */
/* -------------------------------------------------------------------------- */

function renderOutline(d: IconV2Data, w: number, id: MakeId): string {
  let details: string;
  if (d.bh) {
    const kf = splitPaths(d.Kf, d.bkf);
    details =
      behindBadge(d, detailsOf(d, false, d.K, false, w, id), w, "yhp", id) +
      detailsOf(d, true, d.K, false, w, id) +
      behindBadge(d, kf.out, w, "yhq", id) +
      kf.in;
  } else {
    details = bodyDetails(d, id) + (d.Kf || "");
  }
  const fLine = d.haloF ? behindBadge(d, ln(d.F), w, "yhf", id) : layLines(d, w, id);
  const s = fLine + ln(d.A) + details + (d.X || "") + tuckOuter(d, id) + (d.Ou || "") + lens(d.lensS);
  return applyHide(d, s, id);
}

function renderFilled(d: IconV2Data, w: number, id: MakeId): string {
  const F = d.F || "";
  const slashCut = slashCutShape(d, w);
  let xCut = d.X || "";
  if (d.X && !d.cutX) {
    if (d.halo) {
      xCut = d.haloR
        ? haloCutR(d, w)
        : `<g stroke-width="${num(w * 2.6)}" stroke-linecap="butt">${d.X}</g>`;
    } else if (slashCut) {
      xCut = slashCut;
    }
  }
  const cfCut = (d.C || "") + (d.Cf ? `<g stroke-linecap="butt">${d.Cf}</g>` : "");
  const cut = outerDetails(d, w, id) + cfCut + xCut + (d.Kf ? kfEl(d, d.Kf, "#000") : "");

  let mask = "";
  let mAttr = "";
  if (cut) {
    const u = id("ya");
    mask = `<mask id="${u}" ${MA}>${RM}<g stroke="#000">${cut}</g></mask>`;
    mAttr = ` mask="url(#${u})"`;
  }
  const fill = (s: string) => `<g${mAttr} fill="currentColor">${s}</g>`;

  let body: string;
  if (d.occF && d.A) {
    body =
      masked(id("yof"), wideShape(F, w), fill(bp(d.A))) +
      (d.lay ? layStack(d, w, fill, id) : fill(bpf(d, d.F)));
  } else if (d.lay) {
    body = layStack(d, w, fill, id) + (d.A ? fill(stripO(d.A)) : "");
  } else if (d.occA && d.A) {
    let badgeMask = "";
    let bAttr = mAttr;
    if (d.bh) {
      const kfOwn = splitPaths(d.Kf, d.bkf).in;
      const own =
        detailsOf(d, true, d.Ke || d.K, true, w, id) + cfCut + (kfOwn ? kfEl(d, kfOwn, "#000") : "");
      bAttr = "";
      if (own) {
        const u = id("yab");
        badgeMask = `<mask id="${u}" ${MA}>${RM}<g stroke="#000">${own}</g></mask>`;
        bAttr = ` mask="url(#${u})"`;
      }
    }
    body =
      badgeMask +
      masked(id("yoa"), badgeCutShape(d, w), fill(bpf(d, d.F))) +
      (d.lensA
        ? lens(d.A)
        : `<g${bAttr} fill="currentColor"${d.crispA ? ' stroke="none"' : ""}>${accFill(d)}</g>`);
  } else {
    body = fill(bpf(d, d.F) + bp(d.A));
  }

  const s = mask + body + outerStrokes(d, w, "yoo", id) + (d.Ou || "") + lens(d.lensS);
  if (!d.X) return s;
  if (d.cutX) return s + outsideBody(d, d.X, "yob", id);
  if (d.halo || d.slash) return s + d.X;
  return s + masked(id("yb"), `<g fill="#000" stroke="#000">${F}${d.A || ""}</g>`, d.X);
}

function renderDuotone(d: IconV2Data, w: number, id: MakeId): string {
  const slashCut = slashCutShape(d, w);
  const haloCut = d.X ? (d.cutX ? d.X : d.haloR && d.halo ? haloCutR(d, w) : "") : "";
  const ownBadge = d.bh && d.occA && d.A;

  // The body, at 40%.
  const fCut = (d.C || "") + slashCut + haloCut;
  let bodyMask = "";
  let bodyAttr = "";
  if (fCut) {
    const u = id("yc");
    bodyMask = `<mask id="${u}" ${MA}>${RM}<g stroke="#000">${fCut}</g></mask>`;
    bodyAttr = ` mask="url(#${u})"`;
  }
  let fPart = `${bodyMask}<g${bodyAttr}><g opacity=".4" fill="currentColor">${d.lay ? layStack(d, w, (s) => s, id) : bpf(d, d.F)}</g></g>`;

  // The accent, at full strength.
  let accPart = "";
  if (d.A) {
    const accCut =
      (ownBadge ? detailsOf(d, true, d.Ke || d.K, true, w, id) : outerDetails(d, w, id)) +
      (d.C || "") +
      slashCut +
      haloCut +
      (d.kfCutA && d.Kf ? `<g fill="#000">${d.Kf}</g>` : "");
    const accBody = d.lay ? stripO(d.A) : accFill(d);
    const accAttr = `fill="currentColor"${d.crispA ? ' stroke="none"' : ""}`;
    if (accCut) {
      const u = id("yd");
      accPart = `<mask id="${u}" ${MA}>${RM}<g stroke="#000">${accCut}</g></mask><g mask="url(#${u})" ${accAttr}>${accBody}</g>`;
    } else {
      accPart = d.lensA ? lens(d.A) : `<g ${accAttr}>${accBody}</g>`;
    }
    if (d.occD || d.occD3) {
      const gap = d.occD3 ? num(w * 3.0) : w;
      const shape = `<g fill="#000" stroke="#000" stroke-width="${gap}" ${ROUND}>${bpf(d, d.F)}</g>`;
      accPart = masked(id("ydf"), shape, accPart);
    } else if (d.occA && !d.lay) {
      const shape = d.bh
        ? badgeCutShape(d, w)
        : `<g fill="#000" stroke="#000" stroke-width="${d.occA1 ? w : badgeGap(d, w)}" ${ROUND}>${d.hb ? d.A : bp(d.A)}</g>`;
      fPart = masked(id("yda"), shape, fPart);
    }
  }

  // The inner details.
  let mid: string;
  if (ownBadge) {
    const body = detailsOf(d, false, d.Ke || d.K, true, w, id);
    const bodyNoA = body ? masked(id("yep"), `<g fill="#000" stroke="#000">${bp(d.A)}</g>`, body) : "";
    const kfBody = d.kfCutA ? "" : splitPaths(d.Kf, d.bkf).out;
    mid = behindBadge(d, bodyNoA + (kfBody ? kfEl(d, kfBody, "currentColor") : ""), w, "yhd", id);
  } else {
    const details = outerDetails(d, w, id);
    const accShape = d.lay ? wideShape(stripO(d.A), w) : `<g fill="#000" stroke="#000">${bp(d.A)}</g>`;
    mid =
      (details && d.A ? masked(id("ye"), accShape, details) : details) +
      (d.Kf && !d.kfCutA ? kfEl(d, d.Kf, "currentColor") : "");
    if (d.bh) mid = behindBadge(d, mid, w, "yhd", id);
  }
  if (slashCut && mid) mid = masked(id("yz"), `<g stroke="#000">${slashCut}</g>`, mid);

  const x = d.cutX && d.X ? outsideBody(d, d.X, "yod", id) : d.X || "";
  return fPart + accPart + mid + x + outerStrokes(d, w, "ydo", id) + (d.Ou || "") + lens(d.lensS);
}

function renderDuoStroke(d: IconV2Data, w: number, id: MakeId): string {
  if (!(d.K || d.Kf || d.X)) {
    const aLine = d.A ? (d.lay ? ln(d.A) : strokeExclude(ln(d.A), ln(d.F), w, "ys", id)) : "";
    const s = `<g opacity=".4">${layLines(d, w, id)}</g>${aLine}${tuckOuter(d, id)}${d.Ou || ""}`;
    return applyHide(d, s, id) + lens(d.lensS);
  }

  const sil = (d.F || "") + (d.A || "");
  const innerA = d.innerA && d.A;
  const outer = tuckOuter(d, id) + (d.Ou || "");
  const inkO = d.halo || d.inkO;
  const core =
    (d.haloF ? behindBadge(d, ln(d.F), w, "yhf", id) : layLines(d, w, id)) +
    (innerA ? "" : ln(d.A)) +
    (inkO ? "" : outer);
  const light = d.X ? strokeExclude(core, d.X, w, "yf", id) : core;

  const inner = (k: string, kf: string) =>
    duoInnerMask(k, sil, w, "yn", id) + duoInnerMask(kf, sil, w, "ym", id);
  const K = d.Ke || d.K;
  let details: string;
  if (d.bh) {
    const kf = splitPaths(d.Kf, d.bkf);
    details =
      behindBadge(d, inner(detailsOf(d, false, K, false, w, id), kf.out), w, "yhs", id) +
      inner(detailsOf(d, true, K, false, w, id), kf.in);
  } else {
    details = inner((d.lay ? d.K : K) || "", d.Kf || "");
  }
  if (innerA) details += ln(d.A);

  const s = `<g opacity=".4">${light}</g>${details}${d.X || ""}${inkO ? outer : ""}`;
  return applyHide(d, s, id) + lens(d.lensS);
}

/** Complete drawing for a finish the shared layers cannot express. */
function renderRaw(src: string, w: number, id: MakeId): string {
  const renamed = new Map<string, string>();
  return src
    .split("@@HW@@")
    .join(String(num(w * 3.0, 3)))
    .split("@@SW@@")
    .join(String(w))
    .replace(/ id="([^"]+)"/g, (_m, old: string) => {
      const next = id("yr");
      renamed.set(old, next);
      return ` id="${next}"`;
    })
    .replace(/url\(#([^)]+)\)/g, (_m, old: string) => `url(#${renamed.get(old) ?? old})`);
}

/** Returns the inner SVG markup of one icon in one of the four line finishes. */
export function renderIconV2Body(
  d: IconV2Data,
  style: IconV2Style,
  strokeWidth: number,
  id: MakeId
): string {
  const w = strokeWidth;
  const raw = d.raw?.[style];
  if (raw) return renderRaw(raw, w, id);

  if (style === "duostroke" && d.dsp) return d.inner || "";
  if (!d.F || d.ps) {
    return style === "duotone" || style === "duostroke" ? renderPureTwoTone(d, w, id) : d.inner || "";
  }
  if (style === "linear") return renderOutline(d, w, id);
  if (style === "filled") return renderFilled(d, w, id);

  // A single body with no details at all.
  if (!(d.K || d.Kf || d.X || d.O || d.Ou || d.A)) {
    if (style === "duotone") {
      return `<g opacity=".4" fill="currentColor" stroke="none">${d.F}</g>${ln(d.F)}`;
    }
    const ps = paths(ln(d.F));
    if (ps.length < 2) return ln(d.F);
    const lo = ps.filter((_, k) => k % 2 === 1).join("");
    const hi = ps.filter((_, k) => k % 2 === 0).join("");
    return `<g opacity=".4">${strokeExclude(lo, hi, w, "yp", id)}</g>${hi}`;
  }
  return style === "duotone" ? renderDuotone(d, w, id) : renderDuoStroke(d, w, id);
}
