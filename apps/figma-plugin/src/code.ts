/**
 * Main thread: puts drawings on the canvas and remembers settings. It never
 * decodes icon data or draws; the UI sends finished SVG.
 */
import "./flags";
import { restoreFrostBlur } from "./frost";
import { insertImportTest } from "./import-test";
import { isIconPayload, layerName, type IconPayload, type MainMessage, type UiMessage } from "./messages";

type Container = PageNode | FrameNode | ComponentNode | SectionNode;

const SETTINGS_KEY = "settings";
/** Marks layers this plugin made, so the next icon is not placed inside the last one. */
const ICON_MARK = "oddy-icon";
const GAP = 8;

const isOddyIcon = (node: BaseNode) => "getPluginData" in node && node.getPluginData(ICON_MARK) !== "";

/** The closest frame, component or section that can take a new layer, else the page. */
function containerFor(start: BaseNode | null): Container {
  let found: Container | null = null;
  for (let node = start; node && node.type !== "PAGE" && node.type !== "DOCUMENT"; node = node.parent) {
    // Nothing can be added inside an instance or a locked layer, nor belongs inside an icon.
    if (node.type === "INSTANCE" || ("locked" in node && node.locked) || isOddyIcon(node)) found = null;
    else if (!found && (node.type === "FRAME" || node.type === "COMPONENT" || node.type === "SECTION")) found = node;
  }
  return found ?? figma.currentPage;
}

/** Click: only a selected container counts, or the one holding a selected oddy icon. */
function containerForClick(): Container {
  const [selected, ...others] = figma.currentPage.selection;
  if (!selected || others.length) return figma.currentPage;
  if (selected.type === "FRAME" || selected.type === "COMPONENT" || selected.type === "SECTION") {
    return containerFor(selected);
  }
  return figma.currentPage;
}

const hasAutoLayout = (container: Container) =>
  "layoutMode" in container && container.layoutMode !== "NONE";

/** Canvas coordinates to coordinates inside a container, which may be rotated. */
function toLocal(container: Container, x: number, y: number): Vector {
  if (container.type === "PAGE") return { x, y };
  const [[a, c, e], [b, d, f]] = container.absoluteTransform;
  const det = a * d - b * c;
  return { x: (d * (x - e) - c * (y - f)) / det, y: (a * (y - f) - b * (x - e)) / det };
}

function place(icon: IconPayload, container: Container, centre: Vector, avoidOverlap: boolean): FrameNode {
  const node = figma.createNodeFromSvg(icon.svg);
  try {
    node.name = layerName(icon);
    node.setPluginData(ICON_MARK, icon.name);
    if (icon.finish === "frost") restoreFrostBlur(node, icon.svg);
    let x = Math.round(centre.x - node.width / 2);
    const y = Math.round(centre.y - node.height / 2);
    if (avoidOverlap) {
      // Several clicks in a row make a line of icons instead of a pile.
      const taken = new Set(container.children.filter((n) => n !== node && n.y === y).map((n) => n.x));
      while (taken.has(x)) x += Math.round(node.width) + GAP;
    }
    container.appendChild(node);
    if (!hasAutoLayout(container)) {
      node.x = x;
      node.y = y;
    }
    figma.currentPage.selection = [node];
    return node;
  } catch (error) {
    if (!node.removed) node.remove();
    throw error;
  }
}

/** Runs one change to the document as its own undo step. */
function edit(name: string, change: () => void): void {
  try {
    change();
    figma.commitUndo();
  } catch (error) {
    console.error(error);
    figma.notify(`Could not add ${name}. Select another frame, or nothing, and try again.`, { error: true });
  }
}

function insertByClick(icon: IconPayload): void {
  edit(icon.name, () => {
    const container = containerForClick();
    const centre =
      container.type === "PAGE" ? figma.viewport.center : { x: container.width / 2, y: container.height / 2 };
    const box = place(icon, container, centre, true).absoluteBoundingBox;
    // Move without zooming: fitting a 24px icon to the window would lose the user's place.
    if (box) figma.viewport.center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  });
}

figma.on("drop", ({ dropMetadata, node, absoluteX, absoluteY }) => {
  if (!isIconPayload(dropMetadata)) return true;
  edit(dropMetadata.name, () => {
    const container = containerFor(node);
    place(dropMetadata, container, toLocal(container, absoluteX, absoluteY), false);
  });
  return false;
});

async function sendSettings(): Promise<void> {
  let settings: unknown = null;
  try {
    settings = await figma.clientStorage.getAsync(SETTINGS_KEY);
  } catch (error) {
    console.error(error); // The UI starts with defaults.
  }
  figma.ui.postMessage({ type: "init", settings } satisfies MainMessage);
}

figma.ui.onmessage = async (message: UiMessage) => {
  switch (message.type) {
    case "ready":
      return sendSettings();
    case "save-settings":
      // Forgetting a setting is not worth interrupting anyone for.
      try {
        await figma.clientStorage.setAsync(SETTINGS_KEY, message.settings);
      } catch (error) {
        console.error(error);
      }
      return;
    case "insert":
      if (isIconPayload(message.icon)) insertByClick(message.icon);
      return;
    case "import-test":
      if (ENABLE_IMPORT_TEST) await insertImportTest(message.icons);
  }
};

figma.showUI(__html__, { width: 368, height: 600, themeColors: true });
