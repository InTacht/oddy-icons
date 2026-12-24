import { describe, expect, test } from "bun:test";
import { drawIcon } from "../src/draw";
import { layerBlurRadius, restoreFrostBlur, svgBlurDeviation } from "../src/frost";
import { DEFAULT_SETTINGS } from "../src/settings";
import { icon } from "./library";

/** The parts of a Figma layer that the blur restore reads and writes. */
interface Layer {
  type: string;
  width: number;
  isMask?: boolean;
  effects: { type: string; radius?: number; visible?: boolean }[];
  children?: Layer[];
  findAll(test: (node: Layer) => boolean): Layer[];
}

function layer(type: string, children?: Layer[], extra: Partial<Layer> = {}): Layer {
  const node: Layer = {
    type,
    width: 0,
    effects: [],
    ...(children ? { children } : {}),
    findAll(test) {
      const all: Layer[] = [];
      const walk = (n: Layer) => n.children?.forEach((c) => (all.push(c), walk(c)));
      walk(node);
      return all.filter(test);
    },
    ...extra,
  };
  return node;
}

/** The layer tree Figma builds from a Frost drawing: rear, face, clip group, details. */
function importedFrost(width: number) {
  const mask = layer("GROUP", [layer("VECTOR")], { isMask: true });
  const glow = layer("GROUP", [layer("GROUP", [layer("VECTOR")])]);
  const rear = layer("GROUP", [layer("VECTOR")]);
  const face = layer("GROUP", [layer("VECTOR")]);
  const details = layer("GROUP", [layer("VECTOR")]);
  const root = layer("FRAME", [rear, face, layer("GROUP", [mask, glow]), details], { width });
  return { root, mask, glow, rear, face, details };
}

const frostSvg = (size: number) =>
  drawIcon(icon("wallet"), { ...DEFAULT_SETTINGS, finish: "frost", size }).svg;
const restore = (root: Layer, svg: string) => restoreFrostBlur(root as unknown as FrameNode, svg);

describe("Frost blur restore", () => {
  test("reads the blur from a real Frost drawing", () => {
    expect(svgBlurDeviation(frostSvg(24))).toBe(1.5);
    expect(svgBlurDeviation(drawIcon(icon("wallet"), { ...DEFAULT_SETTINGS, finish: "filled" }).svg)).toBe(0);
    expect(svgBlurDeviation("<svg></svg>")).toBe(0);
  });

  test("the radius follows the icon size", () => {
    expect(layerBlurRadius(1.5, 24)).toBe(3);
    expect(layerBlurRadius(1.5, 120)).toBe(15);
    expect(layerBlurRadius(1.5, 240)).toBe(30);
  });

  test("blurs only the layer beside the clip mask", () => {
    const { root, mask, glow, rear, face, details } = importedFrost(120);
    expect(restore(root, frostSvg(120))).toBe(1);
    expect(glow.effects).toEqual([{ type: "LAYER_BLUR", radius: 15, visible: true }]);
    for (const untouched of [mask, rear, face, details, root]) expect(untouched.effects).toEqual([]);
  });

  test("running it twice does not blur twice", () => {
    const { root, glow } = importedFrost(24);
    restore(root, frostSvg(24));
    expect(restore(root, frostSvg(24))).toBe(0);
    expect(glow.effects).toHaveLength(1);
  });

  test("leaves the icon alone when the drawing has no blur or the import has no clip mask", () => {
    const withMask = importedFrost(24);
    expect(restore(withMask.root, "<svg></svg>")).toBe(0);
    expect(withMask.glow.effects).toEqual([]);
    const flat = layer("FRAME", [layer("GROUP", [layer("VECTOR")])], { width: 24 });
    expect(restore(flat, frostSvg(24))).toBe(0);
  });
});
