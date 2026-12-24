/**
 * Renders the built package (`dist/`) on the server and compares what React
 * writes with what the drawing engine writes for the same icon and options.
 * Needs the build to have run.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { frostPair, renderIconBody, renderIconSvg } from "@oddy-ink/icons/engine";
import type { IconRecord, RenderIconOptions } from "@oddy-ink/icons/engine";
import * as icons from "../dist/index.js";
import { BadgeAppIcon, Card, Icon24Hours, Icon3dPrinter, IconKeylineGrid, MapIcon, Wallet, WalletIcon } from "../dist/index.js";
import WalletDefault, { Wallet as WalletAlone, WalletIcon as WalletIconAlone } from "../dist/icons/wallet.js";
import EngineDefault, { Engine } from "../dist/icons/engine.js";
// @ts-expect-error the runtimes have no types of their own: they are not part of the public package
import * as clientRuntime from "../dist/runtime.client.js";
// @ts-expect-error as above
import * as serverRuntime from "../dist/runtime.rsc.js";
import { exportNames } from "../scripts/names";
import type { CreateIcon } from "../src/runtime.shared";
import { parseMarkup, reactName } from "../src/svg-to-react";
import type { IconCorner, IconVariant, OddyIcon, OddyIconProps } from "../src/types";
import { CORNERS, VARIANTS, captureErrors, idStartOf, loadLibrary, readSvg, splitSvgs } from "./helpers";

setDefaultTimeout(120_000);

const library = await loadLibrary();
const all = icons as unknown as Record<string, OddyIcon>;
const record = (name: string): IconRecord => library.getRecord(library.nameToIndex.get(name)!);
const html = (element: ReactElement): string => renderToStaticMarkup(element);

/** What the React component adds to or leaves out of the engine's root attributes. */
function expectedRoot(engineRoot: Record<string, string>): Record<string, string> {
  const { class: _class, ...rest } = engineRoot;
  return { ...rest, focusable: "false" };
}

/** Renders with React and with the engine, and expects the same drawing. */
function expectSameDrawing(icon: string | OddyIcon, props: OddyIconProps, options: RenderIconOptions): void {
  const component = typeof icon === "string" ? all[exportNames(icon).name]! : icon;
  const name = component.iconName;
  const mine = html(createElement(component, props));
  const drawn = readSvg(mine, idStartOf(mine));
  const engine = readSvg(renderIconSvg(record(name), { ...options, idPrefix: "ID" }), "");
  if (drawn.body !== engine.body) {
    throw new Error(`${name} ${JSON.stringify(props)} draws differently:\n${drawn.body}\n${engine.body}`);
  }
  expect(drawn.root).toEqual(expectedRoot(engine.root));
  // Every reference points into the same icon.
  for (const reference of drawn.references) {
    if (!drawn.ids.includes(reference)) throw new Error(`${name}: url(#${reference}) points at nothing`);
  }
}

describe("every icon", () => {
  test("draws what the engine draws, in every finish and both corners, with no warnings", async () => {
    let drawings = 0;
    const errors = await captureErrors(() => {
      for (let i = 0; i < library.totalBase; i++) {
        const { name, hasFrost } = library.getRecord(i);
        for (const variant of VARIANTS) {
          for (const corner of CORNERS) {
            // Frost exists for some icons and has one corner style.
            if (variant === "frost" && (!hasFrost || corner === "sharp")) continue;
            expectSameDrawing(name, { variant, corner }, { style: variant, corner });
            drawings++;
          }
        }
      }
    });
    expect(errors).toEqual([]);
    expect(drawings).toBe(32648 + 30848);
  });

  test("draws what the engine draws at other line weights", async () => {
    const errors = await captureErrors(() => {
      for (let i = 0; i < library.totalBase; i += 4) {
        const { name } = library.getRecord(i);
        const strokeWidth = [1, 1.5, 1.75, 2.4][(i / 4) % 4]!;
        for (const variant of VARIANTS.slice(0, 4)) {
          const corner = CORNERS[(i / 4) % 2]!;
          expectSameDrawing(name, { variant, corner, strokeWidth }, { style: variant, corner, strokeWidth });
        }
      }
    });
    expect(errors).toEqual([]);
  });

  test("keeps the cache of drawings within its limit", () => {
    // The two tests above drew far more than the limit.
    expect(clientRuntime.CACHE_LIMIT).toBe(512);
    expect(clientRuntime.drawings.size).toBe(clientRuntime.CACHE_LIMIT);
  });

  test("Frost on an icon without it draws Outline, as the engine does", () => {
    let fallbacks = 0;
    for (let i = 0; i < library.totalBase; i++) {
      const { name, hasFrost } = library.getRecord(i);
      const component = all[exportNames(name).name]!;
      expect(component.hasFrost).toBe(hasFrost);
      if (hasFrost) continue;
      fallbacks++;
      if (fallbacks % 10 === 0) expectSameDrawing(name, { variant: "frost" }, { style: "frost" });
      if (fallbacks % 10 === 5) {
        expectSameDrawing(name, { variant: "frost", corner: "sharp", strokeWidth: 1.5 }, { corner: "sharp", strokeWidth: 1.5 });
      }
    }
    expect(fallbacks).toBe(7712 - 1800);
    expect(html(<Card variant="frost" />)).toBe(html(<Card />));
    expect(Card.hasFrost).toBe(false);
    expect(Wallet.hasFrost).toBe(true);
  });
});

describe("what the engine writes", () => {
  /** Every element the engine emits. */
  const TAGS = ["clipPath", "defs", "feGaussianBlur", "filter", "g", "mask", "path", "rect"];
  /** Every attribute the engine emits inside the root, with the name React wants. */
  const ATTRIBUTES: Record<string, string> = {
    class: "className",
    "clip-path": "clipPath",
    "clip-rule": "clipRule",
    clipPathUnits: "clipPathUnits",
    d: "d",
    "data-o": "data-o",
    fill: "fill",
    "fill-rule": "fillRule",
    filter: "filter",
    height: "height",
    id: "id",
    mask: "mask",
    maskContentUnits: "maskContentUnits",
    maskUnits: "maskUnits",
    opacity: "opacity",
    stdDeviation: "stdDeviation",
    stroke: "stroke",
    "stroke-linecap": "strokeLinecap",
    "stroke-linejoin": "strokeLinejoin",
    "stroke-width": "strokeWidth",
    transform: "transform",
    width: "width",
    x: "x",
    y: "y",
  };
  /** Every attribute the engine puts on the root. */
  const ROOT_ATTRIBUTES: Record<string, string> = {
    "aria-hidden": "aria-hidden",
    class: "className",
    fill: "fill",
    height: "height",
    stroke: "stroke",
    "stroke-linecap": "strokeLinecap",
    "stroke-linejoin": "strokeLinejoin",
    "stroke-width": "strokeWidth",
    viewBox: "viewBox",
    width: "width",
    xmlns: "xmlns",
  };

  test("is exactly the elements and attributes the converter is checked against", () => {
    const tags = new Set<string>();
    const attributes = new Set<string>();
    const rootAttributes = new Set<string>();
    for (let i = 0; i < library.totalBase; i++) {
      const icon = library.getRecord(i);
      for (const style of VARIANTS) {
        for (const corner of CORNERS) {
          if (style === "frost" && (!icon.hasFrost || corner === "sharp")) continue;
          const { attrs, body } = renderIconBody(icon, { style, corner });
          for (const name of Object.keys(attrs)) rootAttributes.add(name);
          // The converter relies on all of this: no text, no entities, double quotes
          // only, and no "@", which marks the places it fills in.
          if (/[@&']/.test(body) || body.replace(/<[^<>]*>/g, "") !== "") {
            throw new Error(`${icon.name} ${style} ${corner}: markup the converter is not written for`);
          }
          for (const [, tag, attributeText] of body.matchAll(/<([A-Za-z]+)((?:\s+[\w:-]+="[^"]*")*)\s*\/?>/g)) {
            tags.add(tag!);
            for (const [, name] of attributeText!.matchAll(/([\w:-]+)="/g)) attributes.add(name!);
          }
        }
      }
    }
    expect([...tags].sort()).toEqual(TAGS);
    expect([...attributes].sort()).toEqual(Object.keys(ATTRIBUTES).sort());
    expect([...rootAttributes].sort()).toEqual(Object.keys(ROOT_ATTRIBUTES).sort());
  });

  test("gets the React name of every attribute", () => {
    for (const [name, wanted] of Object.entries({ ...ATTRIBUTES, ...ROOT_ATTRIBUTES })) {
      expect([name, reactName(name)]).toEqual([name, wanted]);
    }
    // Not emitted today, and still handled.
    expect(reactName("stroke-dasharray")).toBe("strokeDasharray");
    expect(reactName("xlink:href")).toBe("xlinkHref");
    expect(reactName("aria-label")).toBe("aria-label");
  });

  test("is read into nested elements, and anything else is refused", () => {
    expect(parseMarkup('<g fill="@P" class="fr"><path d="M0 0"/><mask id="@I-ya1"></mask></g><rect width="24"/>')).toEqual([
      [
        "g",
        { fill: "@P", className: "fr" },
        [
          ["path", { d: "M0 0" }, undefined, undefined],
          ["mask", { id: "@I-ya1" }, [], ["id"]],
        ],
        ["fill"],
      ],
      ["rect", { width: "24" }, undefined, undefined],
    ]);
    expect(parseMarkup("")).toEqual([]);
    for (const bad of ["text", "<g>text</g>", "<g onload='x'/>", '<g a="1"', "<!-- x -->", "<g a=1/>"]) {
      expect(() => parseMarkup(bad)).toThrow("cannot read drawing");
    }
  });

  test("never goes into the page as HTML, and no file is client-only", async () => {
    for (const file of ["runtime.client.js", "runtime.rsc.js", "index.js", "icons/wallet.js"]) {
      const text = await Bun.file(new URL(`../dist/${file}`, import.meta.url)).text();
      expect(text).not.toContain("dangerouslySetInnerHTML");
      expect(text).not.toContain("innerHTML");
      expect(text).not.toContain("use client");
    }
  });
});

describe("ids", () => {
  test("two copies of one icon share no id, in all five finishes", () => {
    for (const variant of VARIANTS) {
      for (const Icon of [Wallet, all.ShieldCheck!, all.CardLock!]) {
        const svgs = splitSvgs(
          html(
            <div>
              <Icon variant={variant} />
              <div style={{ display: "none" }}>
                <Icon variant={variant} />
              </div>
              <Icon variant={variant} corner="sharp" />
            </div>,
          ),
        );
        const drawn = svgs.map((svg) => readSvg(svg, ""));
        expect(drawn).toHaveLength(3);
        const ids = drawn.flatMap((icon) => icon.ids);
        expect(new Set(ids).size).toBe(ids.length);
        for (const icon of drawn) {
          for (const reference of icon.references) expect(icon.ids).toContain(reference);
        }
        // The first two are the same drawing under different ids.
        expect(readSvg(svgs[0]!, idStartOf(svgs[0]!)).body).toBe(readSvg(svgs[1]!, idStartOf(svgs[1]!)).body);
      }
    }
    // Wallet needs ids in every finish, so the check above was not empty.
    for (const variant of VARIANTS) {
      expect(readSvg(html(<Wallet variant={variant} />), "").ids.length).toBeGreaterThan(0);
    }
  });

  test("are valid as HTML ids, in CSS and inside url()", () => {
    const markup = renderToString(
      <div>
        <Wallet variant="filled" title="Pay" />
        <Wallet variant="frost" />
        <Wallet variant="duotone" id="a b:c" />
      </div>,
    );
    const ids = splitSvgs(markup).flatMap((svg) => readSvg(svg, "").ids.filter((id) => id !== "a b:c"));
    expect(ids.length).toBeGreaterThan(6);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z][\w-]*$/);
  });

  test("differ between drawings even when React hands out the same id", () => {
    // Separate React roots restart React's ids, so only the drawing's own mark
    // keeps these apart.
    const idsOf = (element: ReactElement) => readSvg(html(element), "").ids;
    const filled = idsOf(<Wallet variant="filled" />);
    const duotone = idsOf(<Wallet variant="duotone" />);
    const sharp = idsOf(<Wallet variant="filled" corner="sharp" />);
    const heavy = idsOf(<Wallet variant="filled" strokeWidth={2} />);
    const shield = idsOf(createElement(all.ShieldCheck!, { variant: "filled" }));
    for (const ids of [duotone, sharp, heavy, shield]) {
      expect(ids.length).toBeGreaterThan(0);
      for (const id of ids) expect(filled).not.toContain(id);
    }
  });

  test("an id prop names the icon and starts every id inside it", () => {
    const markup = html(<Wallet variant="filled" id="pay" title="Pay" />);
    const { root, ids, references } = readSvg(markup, "");
    expect(root.id).toBe("pay");
    expect(root["aria-labelledby"]).toBe("o-pay-t");
    expect(ids.length).toBeGreaterThan(2);
    for (const id of ids.filter((id) => id !== "pay")) expect(id).toStartWith("o-pay-");
    for (const reference of references) expect(ids).toContain(reference);
    // Characters that would break out of url(#...) are replaced.
    const odd = html(<Wallet variant="filled" id="x) y(" />);
    for (const id of readSvg(odd, "").ids.filter((id) => id !== "x) y(")) expect(id).toMatch(/^o-x__y_-[a-z]+\d+$/);
  });
});

describe("the Server Component runtime", () => {
  const createIcon = serverRuntime.createIcon as CreateIcon;
  /** An icon made the way its module makes it, on the server runtime. */
  function serverIcon(name: string): OddyIcon {
    const index = library.nameToIndex.get(name)!;
    const row = library.raw.D[index]!;
    const layers: Record<string, string[]> = {};
    library.raw.F.forEach((field, k) => {
      const cell = row[2 + k];
      if (Array.isArray(cell)) layers[field] = cell;
    });
    return createIcon(name, layers, library.raw.V?.[String(index)]);
  }

  test("calls no hooks, so it also runs outside a React render", () => {
    const ServerWallet = serverIcon("wallet") as unknown as { type: { render: (props: OddyIconProps, ref: null) => ReactElement } };
    const element = ServerWallet.type.render({ variant: "filled" }, null);
    expect(element.type).toBe("svg");
    expect(html(element)).toContain("<mask ");
  });

  test("draws what the engine draws", () => {
    for (let i = 0; i < library.totalBase; i += 9) {
      const { name, hasFrost } = library.getRecord(i);
      const icon = serverIcon(name);
      expect(icon.hasFrost).toBe(hasFrost);
      for (const variant of VARIANTS) {
        if (variant === "frost" && !hasFrost) continue;
        const corner = variant === "frost" ? "rounded" : CORNERS[i % 2]!;
        expectSameDrawing(icon, { variant, corner }, { style: variant, corner });
      }
    }
  });

  test("gives every rendered icon its own ids, across separate renders too", () => {
    const ServerWallet = serverIcon("wallet");
    const seen = new Set<string>();
    let total = 0;
    // Each call is a render of its own, as a cached part of a page and a fresh one are.
    for (let render = 0; render < 50; render++) {
      for (const variant of VARIANTS) {
        const markup = html(
          <div>
            <ServerWallet variant={variant} title="Pay" />
            <ServerWallet variant={variant} />
          </div>,
        );
        for (const svg of splitSvgs(markup)) {
          const { ids, references } = readSvg(svg, "");
          for (const reference of references) expect(ids).toContain(reference);
          for (const id of ids) {
            expect(id).toMatch(/^o[a-z0-9]+-[a-z0-9]+-[a-z0-9]+-[a-z]+\d*$/);
            seen.add(id);
            total++;
          }
        }
      }
    }
    expect(total).toBeGreaterThan(1000);
    expect(seen.size).toBe(total);
  });

  test("starts its ids with a word that differs each time the module loads", async () => {
    const words = new Set<string>();
    for (let load = 0; load < 5; load++) {
      const fresh = await import(`../dist/runtime.rsc.js?load=${load}`);
      const Icon = (fresh.createIcon as CreateIcon)("wallet", { F: ["M2 2H22V22H2Z"], K: ["M6 12H18"] }, undefined);
      const markup = html(<Icon variant="filled" />);
      words.add(/id="o([a-z0-9]+)-0-/.exec(markup)![1]!);
    }
    expect(words.size).toBe(5);
    for (const word of words) expect(word.length).toBeGreaterThanOrEqual(6);
  });
});

describe("props", () => {
  const root = (element: ReactElement) => readSvg(html(element), "").root;

  test("defaults", () => {
    expect(root(<Wallet />)).toEqual({
      xmlns: "http://www.w3.org/2000/svg",
      width: "24",
      height: "24",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.25",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      focusable: "false",
      "aria-hidden": "true",
    });
    expect(html(<Wallet />)).toBe(html(<Wallet variant="outline" corner="rounded" size={24} strokeWidth={1.25} />));
  });

  test("size takes a number or a CSS length, and never changes the drawing", () => {
    expect(root(<Wallet size={32} />)).toMatchObject({ width: "32", height: "32", viewBox: "0 0 24 24" });
    expect(root(<Wallet size="1em" />)).toMatchObject({ width: "1em", height: "1em", viewBox: "0 0 24 24" });
    expect(root(<Wallet size="2.5rem" />)).toMatchObject({ width: "2.5rem", height: "2.5rem" });
    expect(root(<Wallet size={32} width={40} />)).toMatchObject({ width: "40", height: "32" });
    const body = (element: ReactElement) => readSvg(html(element), idStartOf(html(element))).body;
    expect(body(<Wallet variant="filled" size="1em" />)).toBe(body(<Wallet variant="filled" />));
  });

  test("strokeWidth goes to the root and into the drawing", () => {
    expect(root(<Wallet strokeWidth={2} />)["stroke-width"]).toBe("2");
    expectSameDrawing("wallet", { variant: "filled", strokeWidth: 2 }, { style: "filled", strokeWidth: 2 });
  });

  test("absoluteStrokeWidth keeps the line the same thickness at any numeric size", () => {
    expect(root(<Wallet size={48} strokeWidth={2} absoluteStrokeWidth />)["stroke-width"]).toBe("1");
    expect(root(<Wallet size={12} absoluteStrokeWidth />)["stroke-width"]).toBe("2.5");
    expect(root(<Wallet size="48" strokeWidth={2} absoluteStrokeWidth />)["stroke-width"]).toBe("1");
    expect(root(<Wallet size={32} strokeWidth={1.5} absoluteStrokeWidth />)["stroke-width"]).toBe("1.125");
    expect(root(<Wallet size={36} absoluteStrokeWidth />)["stroke-width"]).toBe("0.8333");
    expect(root(<Wallet absoluteStrokeWidth />)["stroke-width"]).toBe("1.25");
    // A CSS length has no pixel size to work from, so the weight is left alone.
    expect(root(<Wallet size="1em" strokeWidth={2} absoluteStrokeWidth />)["stroke-width"]).toBe("2");
    expectSameDrawing(
      "wallet",
      { variant: "duotone", size: 48, strokeWidth: 2, absoluteStrokeWidth: true },
      { style: "duotone", size: 48, strokeWidth: 1 },
    );
  });

  test("color is set on the root and the drawing stays in currentColor", () => {
    const markup = html(<Wallet variant="duotone" color="#2563EB" />);
    expect(readSvg(markup, "").root).toMatchObject({ color: "#2563EB", stroke: "currentColor" });
    expect(markup).toContain('fill="currentColor"');
    expect(markup.match(/#2563EB/g)).toHaveLength(1);
    expect(root(<Wallet />).color).toBeUndefined();
    expect(html(<Wallet variant="filled" color="red" />).replace(' color="red"', "")).toBe(html(<Wallet variant="filled" />));
  });

  test("Frost ignores corner, strokeWidth and absoluteStrokeWidth", () => {
    const plain = html(<Wallet variant="frost" />);
    expect(html(<Wallet variant="frost" corner="sharp" />)).toBe(plain);
    expect(html(<Wallet variant="frost" strokeWidth={2} />)).toBe(plain);
    expect(html(<Wallet variant="frost" size={24} strokeWidth={2} absoluteStrokeWidth />)).toBe(plain);
    expect(plain).toContain("feGaussianBlur");
    expect(readSvg(plain, "").root).toMatchObject({ "stroke-width": "1.25", "stroke-linejoin": "round" });
  });

  test("Frost colours: the default pair, a pair from one colour, and exact colours", () => {
    const colours = (element: ReactElement) => [...new Set(html(element).match(/(?<=(?:fill|stroke)=")[^"]+/g))].sort();
    expect(colours(<Wallet variant="frost" />)).toEqual(["#0B5CFF", "#B3CBFF", "#fff", "currentColor", "none"].sort());
    expect(colours(<Wallet variant="frost" color="#00A650" />)).toEqual(["#00A650", "#8AD6AF", "#fff", "currentColor", "none"].sort());
    expect(colours(<Wallet variant="frost" plate="rebeccapurple" face="var(--face)" />)).toEqual(
      ["#fff", "currentColor", "none", "rebeccapurple", "var(--face)"].sort(),
    );
    expect(colours(<Wallet variant="frost" color="#00A650" face="white" />)).toEqual(["#00A650", "#fff", "currentColor", "none", "white"].sort());
    // Anything but six-digit hex gives the default pair, as in the engine.
    expect(colours(<Wallet variant="frost" color="blue" />)).toEqual(colours(<Wallet variant="frost" />));
    for (const color of ["#00A650", "#123456", "#abcdef", "#05F", "tomato", undefined]) {
      const [plate, face] = frostPair(color);
      const markup = html(<Wallet variant="frost" color={color} />);
      expect(markup).toContain(`fill="${plate}"`);
      expect(markup).toContain(`fill="${face}"`);
      const drawn = readSvg(markup, idStartOf(markup));
      const engine = readSvg(renderIconSvg(record("wallet"), { style: "frost", color, idPrefix: "ID" }), "");
      expect(drawn.body).toBe(engine.body);
    }
    expectSameDrawing("wallet", { variant: "frost", plate: "#663DEC", face: "#CBBCFF" }, { style: "frost", plate: "#663DEC", face: "#CBBCFF" });
  });

  test("a custom Frost pair never leaks into the next icon", () => {
    const blue = html(<Wallet variant="frost" />);
    const custom = html(<Wallet variant="frost" plate="#F0183C" face="#FAB3BF" />);
    const blueAgain = html(<Wallet variant="frost" />);
    expect(blue).toContain("#0B5CFF");
    expect(blue).toContain("#B3CBFF");
    expect(custom).not.toContain("#0B5CFF");
    expect(custom).not.toContain("#B3CBFF");
    expect(custom.match(/#F0183C/g)!.length).toBe(blue.match(/#0B5CFF/g)!.length);
    expect(custom.match(/#FAB3BF/g)!.length).toBe(blue.match(/#B3CBFF/g)!.length);
    expect(blueAgain).toBe(blue);
    // Side by side in one render.
    const together = splitSvgs(
      html(
        <div>
          <Wallet variant="frost" plate="#F0183C" face="#FAB3BF" />
          <Wallet variant="frost" />
          <Wallet variant="frost" color="#00A650" />
          <Wallet variant="frost" />
        </div>,
      ),
    );
    const plateOf = (svg: string) => /<g fill="([^"]+)"/.exec(svg)![1];
    expect(together.map(plateOf)).toEqual(["#F0183C", "#0B5CFF", "#00A650", "#0B5CFF"]);
    expect(together[1]).not.toContain("#F0183C");
    expect(together[3]).not.toContain("#00A650");
  });

  test("user strings reach the page only as escaped attributes", async () => {
    const attack = '"><script>alert(1)</script><g x="';
    let markup = "";
    await captureErrors(() => {
      markup = html(
        <div>
          <Wallet variant="frost" plate={attack} face={attack} color={attack} />
          <Wallet variant="filled" color={attack} id={attack} title={attack} className={attack} />
          <Wallet variant={attack as IconVariant} corner={attack as IconCorner} size={attack} strokeWidth={attack as unknown as number} />
        </div>,
      );
    });
    expect(markup).not.toContain("<script");
    expect(markup).not.toContain("<g x=");
    expect(markup.match(/<svg /g)).toHaveLength(3);
    expect(markup.match(/<title/g)).toHaveLength(1);
    expect(markup).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  test("unknown values fall back without throwing", async () => {
    const errors = await captureErrors(() => {
      expect(html(<Wallet variant={"solid" as IconVariant} />)).toBe(html(<Wallet />));
      expect(html(<Wallet variant="filled" corner={"square" as IconCorner} />)).toBe(html(<Wallet variant="filled" />));
      expect(html(<Wallet strokeWidth={"thick" as unknown as number} />)).toBe(html(<Wallet />));
      expect(html(<Wallet strokeWidth={-1} />)).toBe(html(<Wallet />));
      expect(html(<Wallet strokeWidth={Number.NaN} />)).toBe(html(<Wallet />));
      expect(html(<Wallet strokeWidth={"1.5" as unknown as number} />)).toBe(html(<Wallet strokeWidth={1.5} />));
      expect(html(<Wallet variant={undefined} corner={undefined} size={undefined} strokeWidth={undefined} />)).toBe(html(<Wallet />));
      // A second time: each warning is printed once.
      html(<Wallet variant={"solid" as IconVariant} />);
    });
    expect(errors).toEqual([
      '@oddy-ink/react: unknown variant "solid" on wallet, drawing outline',
      '@oddy-ink/react: unknown corner "square" on wallet, drawing rounded',
      '@oddy-ink/react: strokeWidth must be a number, got "thick" on wallet',
      '@oddy-ink/react: strokeWidth must be a number, got "-1" on wallet',
      '@oddy-ink/react: strokeWidth must be a number, got "NaN" on wallet',
    ]);
  });

  test("other SVG props are passed on and win over the defaults", () => {
    expect(root(<Wallet className="icon" data-test="w" style={{ opacity: 0.5 }} strokeLinecap="butt" />)).toMatchObject({
      class: "icon",
      "data-test": "w",
      style: "opacity:0.5",
      "stroke-linecap": "butt",
    });
    expect(root(<Wallet aria-hidden={false} />)["aria-hidden"]).toBe("false");
    expect(root(<Wallet focusable="true" />).focusable).toBe("true");
    // Children are not part of the props and are not drawn.
    expect(html(createElement(Wallet, { children: "x" } as OddyIconProps))).toBe(html(<Wallet />));
  });
});

describe("accessibility", () => {
  const root = (element: ReactElement) => readSvg(html(element), "").root;

  test("an icon is decoration by default", () => {
    expect(root(<Wallet />)).toMatchObject({ "aria-hidden": "true", focusable: "false" });
    expect(root(<Wallet />).role).toBeUndefined();
    expect(html(<Wallet />)).not.toContain("<title");
  });

  test("a title makes it a labelled image", () => {
    const markup = html(<Wallet variant="filled" title="Wallet balance" />);
    const { root: attributes, ids } = readSvg(markup, "");
    expect(attributes.role).toBe("img");
    expect(attributes["aria-hidden"]).toBeUndefined();
    expect(attributes.focusable).toBe("false");
    const title = /^<svg[^>]*><title id="([^"]+)">Wallet balance<\/title>/.exec(markup);
    expect(title).not.toBeNull();
    expect(attributes["aria-labelledby"]).toBe(title![1]!);
    expect(ids.filter((id) => id === title![1])).toHaveLength(1);
    // The drawing itself is unchanged.
    const plain = html(<Wallet variant="filled" />);
    expect(readSvg(markup, idStartOf(markup)).body).toBe(
      `<title id="ID-t">Wallet balance</title>${readSvg(plain, idStartOf(plain)).body}`,
    );
  });

  test("an aria-label or aria-labelledby does the same without a title element", () => {
    for (const props of [{ "aria-label": "Wallet" }, { "aria-labelledby": "heading" }]) {
      const markup = html(<Wallet {...props} />);
      expect(readSvg(markup, "").root).toMatchObject({ role: "img", focusable: "false", ...props });
      expect(readSvg(markup, "").root["aria-hidden"]).toBeUndefined();
      expect(markup).not.toContain("<title");
    }
    // With both, the title is still there as a tooltip and the given label names the icon.
    const both = html(<Wallet title="Tip" aria-label="Wallet" />);
    expect(readSvg(both, "").root).toMatchObject({ role: "img", "aria-label": "Wallet" });
    expect(readSvg(both, "").root["aria-labelledby"]).toBeUndefined();
    expect(both).toContain(">Tip</title>");
  });

  test("an empty title changes nothing, and explicit props win", () => {
    expect(html(<Wallet title="" />)).toBe(html(<Wallet />));
    expect(root(<Wallet title="Pay" role="presentation" />).role).toBe("presentation");
    expect(root(<Wallet title="Pay" aria-hidden="true" />)["aria-hidden"]).toBe("true");
  });

  test("two titled copies have separate title ids", () => {
    const markup = html(
      <p>
        <Wallet title="One" />
        <Wallet title="Two" />
      </p>,
    );
    const [one, two] = splitSvgs(markup).map((svg) => readSvg(svg, "").root["aria-labelledby"]);
    expect(one).not.toBe(two);
    expect(markup).toContain(`<title id="${one}">One</title>`);
    expect(markup).toContain(`<title id="${two}">Two</title>`);
  });
});

describe("exports", () => {
  test("the main address has every icon under both names, and nothing else", () => {
    const names = Object.keys(icons);
    expect(names).toHaveLength(2 * 7712 - 4);
    expect(new Set(Object.values(icons)).size).toBe(7712);
    expect(names.filter((name) => name.endsWith("IconIcon"))).toEqual([]);
    for (let i = 0; i < library.totalBase; i++) {
      const { name: icon } = library.getRecord(i);
      const { name, alias } = exportNames(icon);
      const component = all[name]!;
      if (component.iconName !== icon) throw new Error(`${name} is not the icon ${icon}`);
      if (alias && all[alias] !== component) throw new Error(`${alias} is not ${name}`);
    }
  });

  test("the four icons that already say Icon have one name", () => {
    expect([BadgeAppIcon.iconName, IconKeylineGrid.iconName, Icon24Hours.iconName, Icon3dPrinter.iconName]).toEqual([
      "badge-app-icon",
      "icon-keyline-grid",
      "24-hours",
      "3d-printer",
    ]);
    for (const absent of ["BadgeApp", "BadgeAppIconIcon", "KeylineGrid", "IconKeylineGridIcon", "24Hours", "Icon24HoursIcon", "Icon3dPrinterIcon"]) {
      expect(absent in icons).toBe(false);
    }
  });

  test("a per-icon module has the named, Icon and default exports of one component", async () => {
    expect(WalletAlone).toBe(Wallet);
    expect(WalletIconAlone).toBe(Wallet);
    expect(WalletDefault).toBe(Wallet);
    expect(WalletIcon).toBe(Wallet);
    expect(all.Map).toBe(MapIcon);
    expect(Object.keys(await import("../dist/icons/wallet.js")).sort()).toEqual(["Wallet", "WalletIcon", "default"]);
    expect(Object.keys(await import("../dist/icons/24-hours.js")).sort()).toEqual(["Icon24Hours", "default"]);
    expect(Object.keys(await import("../dist/icons/badge-app-icon.js")).sort()).toEqual(["BadgeAppIcon", "default"]);
    // `engine` is an icon like any other.
    expect<OddyIcon>(Engine).toBe(all.Engine!);
    expect(EngineDefault.iconName).toBe("engine");
    expect(html(<Engine />)).toStartWith("<svg ");
  });

  test("components carry a name for React DevTools outside production", () => {
    expect(Wallet.displayName).toBe("Wallet");
    expect(Icon24Hours.displayName).toBe("Icon24Hours");
    expect(all.ArrowLeft!.displayName).toBe("ArrowLeft");
  });
});
