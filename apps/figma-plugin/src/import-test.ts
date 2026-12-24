/** Development builds only: one icon in every finish, to judge how Figma imports each. */
import { restoreFrostBlur } from "./frost";
import { layerName, type IconPayload } from "./messages";

const CELL = 176;
const LABEL_FONT: FontName = { family: "Inter", style: "Regular" };

/** What is on the canvas after import. Figma drops the blur and the plugin restores it, so a blur of 0 on Frost means the glow was lost. */
function describeImport(root: FrameNode): string {
  const nodes = root.findAll(() => true);
  const masks = nodes.filter((node) => "isMask" in node && node.isMask).length;
  const blurs = nodes.filter(
    (node) => "effects" in node && node.effects.some((effect) => effect.type === "LAYER_BLUR"),
  ).length;
  return `masks: ${masks}, blurs: ${blurs}`;
}

export async function insertImportTest(icons: IconPayload[]): Promise<void> {
  const canLabel = await figma.loadFontAsync(LABEL_FONT).then(
    () => true,
    () => false,
  );
  const board = figma.createFrame();
  board.name = "oddy import test";
  board.resize(CELL * icons.length, CELL + 40);
  board.fills = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }];

  const failed: string[] = [];
  icons.forEach((icon, i) => {
    const name = layerName(icon);
    let result = "import failed";
    try {
      const node = figma.createNodeFromSvg(icon.svg);
      node.name = name;
      if (icon.finish === "frost") restoreFrostBlur(node, icon.svg);
      board.appendChild(node);
      node.x = i * CELL + (CELL - node.width) / 2;
      node.y = 24;
      result = describeImport(node);
    } catch (error) {
      console.error(name, error);
      failed.push(name);
    }
    if (!canLabel) return;
    const label = figma.createText();
    label.fontName = LABEL_FONT;
    label.fontSize = 11;
    label.characters = `${name.replace(/^oddy\/[^/]+\//, "")}\n${result}`;
    board.appendChild(label);
    label.x = i * CELL + 24;
    label.y = CELL;
  });

  const { x, y } = figma.viewport.center;
  board.x = Math.round(x - board.width / 2);
  board.y = Math.round(y - board.height / 2);
  figma.currentPage.selection = [board];
  figma.viewport.scrollAndZoomIntoView([board]);
  figma.commitUndo();
  figma.notify(failed.length ? `Import failed: ${failed.join(", ")}` : "Import test added");
}
