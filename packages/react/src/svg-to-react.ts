/**
 * Turns the markup the drawing engine writes into React elements, so nothing is
 * ever injected as HTML.
 *
 * The markup is read once into a template. Ids and the two Frost colours are left
 * as markers in the template and filled in for each rendered icon, so one template
 * serves every copy of a drawing, whatever its ids and colours.
 */
import { createElement, type ReactElement } from "react";

/** Stands in the template for the start of every id. */
export const ID_MARK = "@I";
/** Stand in the template for the Frost plate and face colours. */
export const PLATE_MARK = "@P";
export const FACE_MARK = "@F";

export type TemplateNode = [
  tag: string,
  props: Record<string, string>,
  children: TemplateNode[] | undefined,
  /** Names of the props whose value holds a marker. */
  marked: string[] | undefined,
];

const TAG = /<(\/)?([A-Za-z]+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/)?>/y;
const ATTRIBUTE = /([\w:-]+)="([^"]*)"/g;

/**
 * The React name of an SVG attribute: `stroke-width` becomes `strokeWidth` and
 * `class` becomes `className`. Names in camel case (`maskUnits`) and `data-` and
 * `aria-` names stay as they are.
 */
export function reactName(name: string): string {
  if (name === "class") return "className";
  if (/^(data|aria)-/.test(name)) return name;
  return name.replace(/[-:](\w)/g, (_, letter: string) => letter.toUpperCase());
}

/** Reads engine markup: elements with double-quoted attributes and no text. */
export function parseMarkup(markup: string): TemplateNode[] {
  const top: TemplateNode[] = [];
  const open: TemplateNode[][] = [top];
  let at = 0;
  while (at < markup.length) {
    TAG.lastIndex = at;
    const match = TAG.exec(markup);
    if (!match) throw new Error("@oddy-ink/react: cannot read drawing");
    at = TAG.lastIndex;
    const [, closing, tag, attributes, selfClosing] = match;
    if (closing) {
      open.pop();
      continue;
    }
    const props: Record<string, string> = {};
    let marked: string[] | undefined;
    for (const [, name, value] of attributes!.matchAll(ATTRIBUTE)) {
      const prop = reactName(name!);
      props[prop] = value!;
      if (value!.includes("@")) (marked ??= []).push(prop);
    }
    const node: TemplateNode = [tag!, props, undefined, marked];
    open[open.length - 1]!.push(node);
    if (!selfClosing) open.push((node[2] = []));
  }
  return top;
}

/** Makes the element of one template node, with its markers filled in. */
export function toElement(node: TemplateNode, id: string, plate: string, face: string): ReactElement {
  const [tag, template, children, marked] = node;
  let props = template;
  if (marked) {
    props = { ...template };
    for (const name of marked) {
      const value = props[name]!;
      props[name] = value === PLATE_MARK ? plate : value === FACE_MARK ? face : value.replace(ID_MARK, id);
    }
  }
  return children
    ? createElement(tag, props, ...children.map((child) => toElement(child, id, plate, face)))
    : createElement(tag, props);
}
