/**
 * The drawing code behind both runtimes of `@oddy-ink/react`. The two runtimes
 * differ only in where the unique part of an icon's ids comes from, so each one
 * passes its own source of ids to `iconFactory()`.
 *
 * Nothing here has `"use client"` or uses state or effects, so icons render in
 * Server Components as they are and ship no JavaScript to the browser there.
 */
import { createElement, forwardRef, memo, type ForwardedRef } from "react";
import { buildIconIndex, frostPair, renderIconBody } from "@oddy-ink/icons/engine";
import type { IconRecord, IconV2Data, RawIconField } from "@oddy-ink/icons/engine";
import { FACE_MARK, ID_MARK, PLATE_MARK, parseMarkup, reactName, toElement, type TemplateNode } from "./svg-to-react";
import type { IconCorner, IconVariant, OddyIcon, OddyIconProps } from "./types";

/** The original layers of one icon, as path lists. A layer the icon lacks is left out. */
export type IconLayers = Partial<Record<RawIconField, string[]>>;

const VARIANTS: readonly string[] = ["outline", "filled", "duotone", "duo-stroke", "frost"];
const STROKE_WIDTH = 1.25;
export const CACHE_LIMIT = 512;

interface Drawing {
  /** Props of the root element that the drawing decides, such as the line ends. */
  root: Record<string, string>;
  body: TemplateNode[];
  /** Short text that differs between drawings. Part of every id. */
  mark: string;
}

/** Recently used drawings, oldest first. Colour, size and ids are not part of a drawing. */
export const drawings = new Map<string, Drawing>();

/**
 * Warnings are for development. Each call is behind the same written-out check of
 * `process.env.NODE_ENV`, which bundlers replace and then drop from production builds.
 */
const warned = new Set<string>();
function warn(message: string): void {
  if (warned.has(message)) return;
  warned.add(message);
  console.error(`@oddy-ink/react: ${message}`);
}

/** Leaves only what is valid in an id, in CSS and inside `url(#...)`. */
const clean = (id: string): string => id.replace(/[^\w-]/g, "_");

function hash(text: string): string {
  let h = 2166136261;
  for (let k = 0; k < text.length; k++) h = Math.imul(h ^ text.charCodeAt(k), 16777619);
  return (h >>> 0).toString(36);
}

function decode(name: string, layers: IconLayers, v2: IconV2Data | undefined): IconRecord {
  const fields = Object.keys(layers) as RawIconField[];
  const cells = fields.map((field) => layers[field]!);
  return buildIconIndex({ C: ["All", ""], F: fields, D: [[name, 1, ...cells]], V: v2 ? { 0: v2 } : {} }).getRecord(0);
}

function draw(icon: IconRecord, variant: IconVariant, corner: IconCorner, strokeWidth: number): Drawing {
  const key = `${icon.name}|${variant}|${corner}|${strokeWidth}`;
  let drawing = drawings.get(key);
  if (drawing) {
    // Move to the newest end.
    drawings.delete(key);
    drawings.set(key, drawing);
    return drawing;
  }
  // Only fixed markers, a checked finish and corner, and a finite number go into
  // the engine, which writes its options into markup without escaping them.
  const { attrs, body } = renderIconBody(icon, {
    style: variant,
    corner,
    strokeWidth,
    idPrefix: ID_MARK,
    plate: PLATE_MARK,
    face: FACE_MARK,
  });
  const root: Record<string, string> = {};
  for (const name in attrs) {
    if (name !== "class" && name !== "aria-hidden") root[reactName(name)] = attrs[name]!;
  }
  drawing = { root, body: parseMarkup(body), mark: hash(key) };
  if (drawings.size >= CACHE_LIMIT) drawings.delete(drawings.keys().next().value!);
  drawings.set(key, drawing);
  return drawing;
}

export type CreateIcon = (name: string, layers: IconLayers, v2?: IconV2Data) => OddyIcon;

/**
 * Returns the function that makes the component of one icon. `uniqueId` is called
 * once in every render of an icon and returns text no other icon on the page has.
 * It may call hooks. A component does no work until it is first rendered.
 */
export function iconFactory(uniqueId: () => string): CreateIcon {
  return (name, layers, v2) => component(uniqueId, name, layers, v2);
}

function component(uniqueId: () => string, name: string, layers: IconLayers, v2: IconV2Data | undefined): OddyIcon {
  const hasFrost = layers.Rc != null;
  let icon: IconRecord | undefined;

  function Icon(props: OddyIconProps, ref: ForwardedRef<SVGSVGElement>) {
    const {
      variant: wantedVariant = "outline",
      corner: wantedCorner = "rounded",
      size = 24,
      color,
      strokeWidth: wantedWidth = STROKE_WIDTH,
      absoluteStrokeWidth,
      plate,
      face,
      title,
      // Not on the type, and never passed on: the drawing is the only content.
      children: _children,
      ...rest
    } = props as OddyIconProps & { children?: unknown };
    const unique = uniqueId();

    let variant = wantedVariant;
    if (!VARIANTS.includes(variant)) {
      if (typeof process !== "undefined" && process.env.NODE_ENV !== "production") {
        warn(`unknown variant "${variant}" on ${name}, drawing outline`);
      }
      variant = "outline";
    }
    if (variant === "frost" && !hasFrost) variant = "outline";
    const frost = variant === "frost";

    let corner = wantedCorner;
    if (corner !== "rounded" && corner !== "sharp") {
      if (typeof process !== "undefined" && process.env.NODE_ENV !== "production") {
        warn(`unknown corner "${corner}" on ${name}, drawing rounded`);
      }
      corner = "rounded";
    }

    // Frost has one corner style and one line weight.
    let strokeWidth = STROKE_WIDTH;
    if (frost) {
      corner = "rounded";
    } else {
      strokeWidth = Number(wantedWidth);
      if (!(strokeWidth >= 0 && strokeWidth < Infinity)) {
        if (typeof process !== "undefined" && process.env.NODE_ENV !== "production") {
          warn(`strokeWidth must be a number, got "${wantedWidth}" on ${name}`);
        }
        strokeWidth = STROKE_WIDTH;
      }
      const pixels = Number(size);
      if (absoluteStrokeWidth && pixels > 0 && pixels < Infinity) {
        strokeWidth = Number(((strokeWidth * 24) / pixels).toFixed(4));
      }
    }

    icon ??= decode(name, layers, v2);
    const drawing = draw(icon, variant, corner, strokeWidth);

    // The drawing's mark is added so that, if two icons ever did get the same
    // unique part (two React roots on one page, say), they would share ids only
    // when they are the same drawing. An `id` prop replaces both.
    const id = rest.id ? `o-${clean(String(rest.id))}` : `o${clean(unique)}${drawing.mark}`;

    let plateColor = "";
    let faceColor = "";
    if (frost) {
      const pair = frostPair(typeof color === "string" ? color : undefined);
      plateColor = plate ?? pair[0];
      faceColor = face ?? pair[1];
    }

    const named = rest["aria-label"] != null || rest["aria-labelledby"] != null;
    const titleId = `${id}-t`;
    return createElement(
      "svg",
      {
        ...drawing.root,
        width: size,
        height: size,
        color,
        focusable: "false",
        ...(title || named ? { role: "img" } : { "aria-hidden": "true" }),
        ...(title && !named ? { "aria-labelledby": titleId } : null),
        ...rest,
        ref,
      },
      title ? createElement("title", { id: titleId }, title) : null,
      ...drawing.body.map((node) => toElement(node, id, plateColor, faceColor)),
    );
  }

  const made = memo(forwardRef(Icon));
  if (typeof process !== "undefined" && process.env.NODE_ENV !== "production") {
    // A name for React DevTools.
    const pascal = name.replace(/(^|-)(\w)/g, (_, _dash, letter: string) => letter.toUpperCase());
    made.displayName = /^\d/.test(pascal) ? `Icon${pascal}` : pascal;
  }
  return Object.assign(made, { hasFrost, iconName: name });
}
