/** Runs the built `dist/code.js` against a small stand-in for Figma's plugin API. */
import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { drawIcon, drawImportTest } from "../src/draw";
import type { IconPayload, UiMessage } from "../src/messages";
import { DEFAULT_SETTINGS } from "../src/settings";
import { icon } from "./library";

const dist = resolve(import.meta.dir, "../dist");
const release = await Bun.file(resolve(dist, "code.js")).text();
const development = await Bun.file(resolve(dist, "dev/code.js")).text();

class Node {
  name = "";
  x = 0;
  y = 0;
  locked = false;
  removed = false;
  isMask = false;
  layoutMode = "NONE";
  effects: { type: string }[] = [];
  parent: Node | null = null;
  children: Node[] = [];
  #data = new Map<string, string>();

  constructor(
    public type: string,
    public width = 0,
    public height = 0,
  ) {}

  appendChild(child: Node) {
    if (this.type === "INSTANCE") throw new Error("Cannot add to an instance");
    child.parent?.children.splice(child.parent.children.indexOf(child), 1);
    child.parent = this;
    this.children.push(child);
  }
  remove() {
    this.parent?.children.splice(this.parent.children.indexOf(this), 1);
    this.removed = true;
  }
  resize(width: number, height: number) {
    Object.assign(this, { width, height });
  }
  findAll(): Node[] {
    return this.children.flatMap((child) => [child, ...child.findAll()]);
  }
  setPluginData(key: string, value: string) {
    this.#data.set(key, value);
  }
  getPluginData(key: string) {
    return this.#data.get(key) ?? "";
  }
  get absoluteTransform(): number[][] {
    const [x, y] = this.parent && this.parent.type !== "PAGE"
      ? [this.parent.absoluteTransform[0]![2]!, this.parent.absoluteTransform[1]![2]!]
      : [0, 0];
    return [[1, 0, x + this.x], [0, 1, y + this.y]];
  }
  get absoluteBoundingBox() {
    const [[, , x], [, , y]] = this.absoluteTransform as [number[], number[]];
    return { x: x!, y: y!, width: this.width, height: this.height };
  }
}

function start(code = release, stored: { value?: unknown; broken?: boolean } = {}) {
  const page = Object.assign(new Node("PAGE"), { selection: [] as Node[] });
  const sent: unknown[] = [];
  const imported: string[] = [];
  const notices: string[] = [];
  let onDrop!: (event: object) => boolean;
  let undoSteps = 0;
  const figma = {
    currentPage: page,
    viewport: { center: { x: 500, y: 300 }, scrollAndZoomIntoView() {} },
    ui: { onmessage: null as unknown as (message: UiMessage) => Promise<void>, postMessage: (m: unknown) => sent.push(m) },
    clientStorage: {
      getAsync: async () => {
        if (stored.broken) throw new Error("No storage");
        return stored.value;
      },
      setAsync: async (_key: string, value: unknown) => {
        if (stored.broken) throw new Error("No storage");
        stored.value = value;
      },
    },
    on: (_type: string, callback: typeof onDrop) => (onDrop = callback),
    showUI: (html: string, options: object) => sent.push({ html, ...options }),
    notify: (message: string) => notices.push(message),
    commitUndo: () => undoSteps++,
    loadFontAsync: async () => {},
    createFrame: () => add(new Node("FRAME")),
    createText: () => add(new Node("TEXT")),
    createNodeFromSvg: (svg: string) => {
      imported.push(svg);
      const size = Number(svg.match(/ width="(\d+)"/)![1]);
      return add(new Node("FRAME", size, size));
    },
  };
  function add(node: Node, parent: Node = page) {
    parent.appendChild(node);
    return node;
  }
  new Function("figma", "__html__", "console", code)(figma, "<html>", { error() {} });
  return {
    figma, page, sent, imported, notices, stored, add,
    send: (message: UiMessage) => figma.ui.onmessage(message),
    drop: (event: object) => onDrop({ items: [], files: [], ...event }),
    undoSteps: () => undoSteps,
  };
}

const wallet = drawIcon(icon("wallet"), { ...DEFAULT_SETTINGS, finish: "duotone", corner: "sharp" });
const insert = (payload: IconPayload = wallet): UiMessage => ({ type: "insert", icon: payload });

describe("window and settings", () => {
  test("opens with theme colours on", () => {
    expect(start().sent[0]).toMatchObject({ html: "<html>", themeColors: true });
  });

  test("answers `ready` with the stored settings, and stores new ones", async () => {
    const app = start(release, { value: { finish: "filled" } });
    await app.send({ type: "ready" });
    expect(app.sent.at(-1)).toEqual({ type: "init", settings: { finish: "filled" } });
    await app.send({ type: "save-settings", settings: { finish: "frost" } });
    expect(app.stored.value).toEqual({ finish: "frost" });
  });

  test("still starts when storage does not work", async () => {
    const app = start(release, { broken: true });
    await app.send({ type: "ready" });
    expect(app.sent.at(-1)).toEqual({ type: "init", settings: null });
    await app.send({ type: "save-settings", settings: {} });
  });
});

describe("click", () => {
  test("imports the exact SVG, names it, centres it, selects it, as one undo step", async () => {
    const app = start();
    await app.send(insert());
    const [node] = app.page.children;
    expect(app.imported).toEqual([wallet.svg]);
    expect(node).toMatchObject({ name: "oddy/wallet/duotone-sharp", x: 488, y: 288 });
    expect(app.page.selection).toEqual([node!]);
    expect(app.figma.viewport.center).toEqual({ x: 500, y: 300 });
    expect(app.undoSteps()).toBe(1);
  });

  test("goes to the middle of a selected frame, and scrolls there", async () => {
    const app = start();
    const frame = app.add(Object.assign(new Node("FRAME", 200, 100), { x: 1000, y: 2000 }));
    app.page.selection = [frame];
    await app.send(insert());
    expect(frame.children[0]).toMatchObject({ x: 88, y: 38 });
    expect(app.figma.viewport.center).toEqual({ x: 1100, y: 2050 });
  });

  test("a second click lands beside the first icon, not inside or on top of it", async () => {
    const app = start();
    const frame = app.add(new Node("FRAME", 200, 100));
    app.page.selection = [frame];
    await app.send(insert());
    await app.send(insert());
    expect(frame.children.map(({ x, y }) => [x, y])).toEqual([[88, 38], [120, 38]]);
  });

  test("leaves the position to auto layout", async () => {
    const app = start();
    const frame = app.add(Object.assign(new Node("FRAME", 200, 100), { layoutMode: "HORIZONTAL" }));
    app.page.selection = [frame];
    await app.send(insert());
    expect(frame.children[0]).toMatchObject({ x: 0, y: 0 });
  });

  test("uses the page when the selection cannot take an icon", async () => {
    const cases: ((app: ReturnType<typeof start>) => Node[])[] = [
      ({ add }) => [add(new Node("RECTANGLE"))],
      ({ add }) => [add(new Node("FRAME")), add(new Node("FRAME"))],
      ({ add }) => [add(Object.assign(new Node("FRAME"), { locked: true }))],
      ({ add }) => {
        const instance = add(new Node("INSTANCE"));
        const inner = new Node("FRAME");
        inner.parent = instance;
        return [inner];
      },
    ];
    for (const select of cases) {
      const app = start();
      app.page.selection = select(app);
      await app.send(insert());
      expect(app.page.children.at(-1)!.name).toBe("oddy/wallet/duotone-sharp");
    }
  });

  test("ignores a malformed message", async () => {
    const app = start();
    await app.send(insert({ ...wallet, svg: "<script>" }));
    expect(app.imported).toEqual([]);
  });

  test("a failed import leaves nothing behind and tells the user", async () => {
    const app = start();
    const frame = app.add(new Node("FRAME", 200, 100));
    frame.appendChild = () => {
      throw new Error("no");
    };
    app.page.selection = [frame];
    await app.send(insert());
    expect(app.page.children).toEqual([frame]);
    expect(app.notices[0]).toStartWith("Could not add wallet.");
  });
});

describe("drop", () => {
  test("centres the icon on the pointer, in the page or in the frame under it", () => {
    const app = start();
    expect(app.drop({ node: app.page, absoluteX: 40, absoluteY: 60, dropMetadata: wallet })).toBe(false);
    expect(app.page.children[0]).toMatchObject({ x: 28, y: 48, name: "oddy/wallet/duotone-sharp" });
    expect(app.imported).toEqual([wallet.svg]);

    const outer = app.add(Object.assign(new Node("FRAME", 400, 400), { x: 100, y: 100 }));
    const inner = app.add(Object.assign(new Node("FRAME", 200, 200), { x: 50, y: 50 }), outer);
    app.drop({ node: inner, absoluteX: 200, absoluteY: 250, dropMetadata: wallet });
    expect(inner.children[0]).toMatchObject({ x: 38, y: 88 });
    expect(app.page.selection).toEqual([inner.children[0]!]);
  });

  test("a drop onto an inserted icon goes next to it in the layers, not inside it", () => {
    const app = start();
    app.drop({ node: app.page, absoluteX: 40, absoluteY: 60, dropMetadata: wallet });
    app.drop({ node: app.page.children[0], absoluteX: 41, absoluteY: 60, dropMetadata: wallet });
    expect(app.page.children).toHaveLength(2);
  });

  test("leaves other drops to Figma", () => {
    const app = start();
    expect(app.drop({ node: app.page, absoluteX: 0, absoluteY: 0 })).toBe(true);
    expect(app.page.children).toEqual([]);
  });
});

describe("import test", () => {
  const icons = drawImportTest(icon("wallet"), DEFAULT_SETTINGS);

  test("the development build adds nine labelled drawings in one frame", async () => {
    const app = start(development);
    await app.send({ type: "import-test", icons });
    expect(app.imported).toEqual(icons.map(({ svg }) => svg));
    const [board, ...others] = app.page.children;
    expect(others).toEqual([]);
    expect(board!.children.filter(({ type }) => type === "FRAME")).toHaveLength(9);
    expect(board!.children.filter(({ type }) => type === "TEXT")).toHaveLength(9);
  });

  test("the release build ignores the message", async () => {
    const app = start(release);
    await app.send({ type: "import-test", icons });
    expect(app.page.children).toEqual([]);
  });
});
