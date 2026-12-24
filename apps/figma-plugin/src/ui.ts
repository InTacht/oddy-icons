/** Plugin window: decodes the icon data, draws, searches, and sends finished SVG to `code.ts`. */
import {
  FROST_SWATCHES,
  ICON_STYLES,
  LINE_SWATCHES,
  SIZE_PRESETS,
  STROKE_WEIGHTS,
  parseIconDatasetBytes,
  renderIconSvg,
  toVariant,
  type IconLibraryIndex,
} from "@oddy-ink/icons/engine";
import { IMPORT_TEST_ICON, drawIcon, drawImportTest, frostHexPair, renderOptions } from "./draw";
import { ENABLE_FROST_IN_UI } from "./flags";
import type { MainMessage, UiMessage } from "./messages";
import { createSearch, type IconSearch } from "./search";
import { DEFAULT_SETTINGS, normaliseSettings, parseHexInput, type Settings } from "./settings";

const CELL = 48;
const OVERSCAN_ROWS = 2;
const SAVE_DELAY_MS = 300;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const search = $<HTMLInputElement>("search");
const category = $<HTMLSelectElement>("category");
const stroke = $<HTMLSelectElement>("stroke");
const size = $<HTMLSelectElement>("size");
const picker = $<HTMLInputElement>("picker");
const hex = $<HTMLInputElement>("hex");
const scroller = $("scroller");
const rows = $("rows");

const send = (pluginMessage: UiMessage) => parent.postMessage({ pluginMessage }, "*");

let library: IconLibraryIndex;
let findIcons: IconSearch;
let settings: Settings = { ...DEFAULT_SETTINGS };
let results: number[] = [];
/** Position in `results` that the arrow keys move and Enter inserts. */
let active = 0;
let columns = 1;
const drawnRows = new Map<number, HTMLElement>();

/* -------------------------------------------------------------------------- */
/* Grid                                                                       */
/* -------------------------------------------------------------------------- */

const cellId = (position: number) => `icon-${position}`;

/** WCAG relative luminance of `#RRGGBB`. */
function luminance(color: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = parseInt(color.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The chosen colour, unless it would vanish against the window: then the text colour. */
function previewInk(): string {
  const background = document.documentElement.classList.contains("figma-dark") ? "#2C2C2C" : "#FFFFFF";
  const [a, b] = [luminance(settings.lineColor), luminance(background)];
  const contrast = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  return contrast < 1.6 ? "var(--text)" : settings.lineColor;
}

function drawRow(row: number): HTMLElement {
  const element = document.createElement("div");
  element.className = "icon-row";
  element.setAttribute("role", "row");
  element.setAttribute("aria-rowindex", String(row + 1));
  element.style.transform = `translateY(${row * CELL}px)`;
  element.style.gridTemplateColumns = `repeat(${columns}, 1fr)`;
  const options = { ...renderOptions(settings), size: 24, forExport: false };
  const first = row * columns;
  results.slice(first, first + columns).forEach((index, column) => {
    const icon = library.getRecord(index);
    const cell = document.createElement("div");
    cell.id = cellId(first + column);
    cell.className = "icon";
    cell.draggable = true;
    cell.title = icon.name;
    cell.dataset.position = String(first + column);
    cell.setAttribute("role", "gridcell");
    cell.setAttribute("aria-label", icon.name);
    cell.setAttribute("aria-colindex", String(column + 1));
    // Safe: the markup comes from the bundled data and from checked settings only.
    cell.innerHTML = renderIconSvg(icon, options);
    element.append(cell);
  });
  return element;
}

/** Adds the rows that scrolled into view and drops the ones that left. */
function updateRows(): void {
  const total = Math.ceil(results.length / columns);
  const first = Math.max(0, Math.floor(scroller.scrollTop / CELL) - OVERSCAN_ROWS);
  const last = Math.min(total, Math.ceil((scroller.scrollTop + scroller.clientHeight) / CELL) + OVERSCAN_ROWS);
  for (const [row, element] of drawnRows) {
    if (row >= first && row < last) continue;
    element.remove();
    drawnRows.delete(row);
  }
  for (let row = first; row < last; row++) {
    if (drawnRows.has(row)) continue;
    const element = drawRow(row);
    drawnRows.set(row, element);
    rows.append(element);
  }
  rows.querySelector(".active")?.classList.remove("active");
  $(cellId(active))?.classList.add("active");
  if (results.length) scroller.setAttribute("aria-activedescendant", cellId(active));
  else scroller.removeAttribute("aria-activedescendant");
}

function redraw(): void {
  columns = Math.max(1, Math.floor(rows.clientWidth / CELL));
  const total = Math.ceil(results.length / columns);
  rows.style.height = `${total * CELL}px`;
  rows.style.setProperty("--ink", previewInk());
  scroller.setAttribute("aria-rowcount", String(total));
  scroller.setAttribute("aria-colcount", String(columns));
  drawnRows.clear();
  rows.replaceChildren();
  updateRows();
}

function runSearch(): void {
  results = findIcons({
    text: search.value,
    category: settings.category,
    frostOnly: settings.finish === "frost",
  });
  active = 0;
  scroller.scrollTop = 0;
  $("count").textContent = `${results.length.toLocaleString("en")} ${results.length === 1 ? "icon" : "icons"}`;
  $("empty").hidden = results.length > 0;
  const where = settings.category === "All" ? "" : ` in ${settings.category}`;
  const which = settings.finish === "frost" ? "Frost icons" : "icons";
  $("empty-text").textContent = search.value.trim()
    ? `No ${which} match "${search.value.trim()}"${where}.`
    : `There are no ${which}${where}.`;
  redraw();
}

function setActive(position: number): void {
  if (!results.length) return;
  active = Math.min(Math.max(position, 0), results.length - 1);
  const top = rows.offsetTop + Math.floor(active / columns) * CELL;
  if (top < scroller.scrollTop) scroller.scrollTop = top;
  else if (top + CELL > scroller.scrollTop + scroller.clientHeight) {
    scroller.scrollTop = top + CELL - scroller.clientHeight;
  }
  updateRows();
}

const iconAt = (position: number) => drawIcon(library.getRecord(results[position]!), settings);

function positionOf(event: Event): number | null {
  const cell = (event.target as Element).closest<HTMLElement>(".icon");
  return cell ? Number(cell.dataset.position) : null;
}

function listenToGrid(): void {
  let frame = 0;
  scroller.addEventListener("scroll", () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(updateRows);
  });
  new ResizeObserver(redraw).observe(scroller);
  // Figma swaps the class on <html> when its theme changes.
  new MutationObserver(redraw).observe(document.documentElement, { attributeFilter: ["class"] });

  scroller.addEventListener("click", (event) => {
    const position = positionOf(event);
    if (position === null) return;
    setActive(position);
    send({ type: "insert", icon: iconAt(position) });
  });

  scroller.addEventListener("keydown", (event) => {
    if (event.target !== scroller || !results.length) return;
    const page = Math.max(1, Math.floor(scroller.clientHeight / CELL) - 1) * columns;
    const moves: Record<string, number> = {
      ArrowLeft: active - 1,
      ArrowRight: active + 1,
      ArrowUp: active - columns,
      ArrowDown: active + columns,
      PageUp: active - page,
      PageDown: active + page,
      Home: 0,
      End: results.length - 1,
    };
    if (event.key in moves) setActive(moves[event.key]!);
    else if (event.key !== "Enter" && event.key !== " ") return;
    else if (!event.repeat) send({ type: "insert", icon: iconAt(active) });
    event.preventDefault();
  });

  scroller.addEventListener("dragstart", (event) => {
    const position = positionOf(event);
    if (position === null) return;
    event.dataTransfer?.setData("text/plain", library.getRecord(results[position]!).name);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = "copy";
  });

  // The canvas cannot see drops from this window, so Figma is told where the drag ended.
  scroller.addEventListener("dragend", (event) => {
    const position = positionOf(event);
    const { clientX, clientY } = event;
    const inside = clientX >= 0 && clientY >= 0 && clientX < innerWidth && clientY < innerHeight;
    if (position === null || inside) return;
    const icon = iconAt(position);
    const items = [{ type: "image/svg+xml", data: icon.svg }];
    parent.postMessage({ pluginDrop: { clientX, clientY, items, dropMetadata: icon } }, "*");
  });
}

/* -------------------------------------------------------------------------- */
/* Controls                                                                   */
/* -------------------------------------------------------------------------- */

function radio(group: string, value: string, checked: boolean, label: string): HTMLLabelElement {
  const element = document.createElement("label");
  const input = document.createElement("input");
  Object.assign(input, { type: "radio", name: group, value, checked });
  element.append(input, label);
  return element;
}

function addOptions(select: HTMLSelectElement, options: readonly (string | number)[]): void {
  for (const option of options) select.add(new Option(String(option)));
}

const activeColor = () => (settings.finish === "frost" ? settings.frostColor : settings.lineColor);

function showColors(): void {
  const isFrost = settings.finish === "frost";
  const swatches: [name: string, from: string, to: string][] = isFrost
    ? FROST_SWATCHES
    : // The engine's first swatch is `currentColor`, which means nothing on a canvas.
      LINE_SWATCHES.map(({ name, hex }) => {
        const color = hex === "currentColor" ? DEFAULT_SETTINGS.lineColor : hex;
        return [name, color, color];
      });
  const focused = $("swatches").contains(document.activeElement);
  $("swatches").replaceChildren(
    $("swatches").querySelector("legend")!,
    ...swatches.map(([name, from, to]) => {
      const label = radio("swatch", from, from === activeColor(), "");
      label.title = name;
      label.querySelector("input")!.setAttribute("aria-label", name);
      label.style.setProperty("--from", from);
      label.style.setProperty("--to", to);
      return label;
    }),
  );
  if (focused) $("swatches").querySelector<HTMLInputElement>(":checked")?.focus();
  picker.value = activeColor().toLowerCase();
  if (document.activeElement !== hex) hex.value = activeColor();
  hex.removeAttribute("aria-invalid");
  hex.title = isFrost ? `Front: ${frostHexPair(settings.frostColor).face}` : "";
}

/** Makes every control show the current settings. */
function showSettings(): void {
  const isFrost = settings.finish === "frost";
  category.value = settings.category;
  stroke.value = String(settings.strokeWidth);
  size.value = String(settings.size);
  for (const group of ["finish", "corner"] as const) {
    for (const input of $(group).querySelectorAll("input")) input.checked = input.value === settings[group];
  }
  for (const input of $("corner").querySelectorAll("input")) input.disabled = isFrost;
  stroke.disabled = isFrost;
  $("hint").textContent = isFrost ? "Frost has one corner style and a fixed stroke." : "";
  showColors();
}

let saveTimer: ReturnType<typeof setTimeout>;

function change(update: Partial<Settings>): void {
  const before = settings;
  settings = normaliseSettings({ ...settings, ...update }, library.categories, ENABLE_FROST_IN_UI);
  showSettings();
  const frostChanged = (before.finish === "frost") !== (settings.finish === "frost");
  if (before.category !== settings.category || frostChanged) runSearch();
  else redraw();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => send({ type: "save-settings", settings }), SAVE_DELAY_MS);
}

const changeColor = (color: string) =>
  change(settings.finish === "frost" ? { frostColor: color } : { lineColor: color });

function buildControls(): void {
  addOptions(category, library.categories);
  addOptions(stroke, STROKE_WEIGHTS);
  addOptions(size, SIZE_PRESETS);

  for (const { k, label } of ICON_STYLES) {
    const element = radio("finish", toVariant(k), false, label);
    if (k === "frost" && !ENABLE_FROST_IN_UI) {
      element.querySelector("input")!.disabled = true;
      const soon = document.createElement("span");
      soon.className = "soon";
      soon.textContent = "Coming soon";
      element.append(soon);
    }
    $("finish").append(element);
  }
  $("corner").append(radio("corner", "rounded", false, "Rounded"), radio("corner", "sharp", false, "Sharp"));

  const valueOf = (event: Event) => (event.target as HTMLInputElement).value;
  $("finish").addEventListener("change", (e) => change({ finish: valueOf(e) as Settings["finish"] }));
  $("corner").addEventListener("change", (e) => change({ corner: valueOf(e) as Settings["corner"] }));
  $("swatches").addEventListener("change", (e) => changeColor(valueOf(e)));
  category.addEventListener("change", () => change({ category: category.value }));
  stroke.addEventListener("change", () => change({ strokeWidth: Number(stroke.value) }));
  size.addEventListener("change", () => change({ size: Number(size.value) }));
  picker.addEventListener("input", () => changeColor(picker.value));
  hex.addEventListener("input", () => {
    const color = parseHexInput(hex.value);
    // Wait for six digits: three of them are also how every longer colour starts.
    if (color && hex.value.replace("#", "").length === 6) changeColor(color);
  });
  hex.addEventListener("change", () => {
    const color = parseHexInput(hex.value);
    if (color) {
      changeColor(color);
      hex.value = color;
    } else hex.setAttribute("aria-invalid", "true");
  });
  hex.addEventListener("blur", () => {
    hex.value = activeColor();
    hex.removeAttribute("aria-invalid");
  });

  search.addEventListener("input", runSearch);
  search.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown") return;
    event.preventDefault();
    scroller.focus();
  });
  $("reset").addEventListener("click", () => {
    search.value = "";
    change({ category: "All" });
    runSearch();
    search.focus();
  });
}

/** Development builds: inserts every finish, and shows how a browser draws the same nine. */
function buildImportTest(): void {
  const icon = library.getRecord(library.nameToIndex.get(IMPORT_TEST_ICON)!);
  const drawings = drawImportTest(icon, { ...DEFAULT_SETTINGS });
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Test import";
  button.addEventListener("click", () => send({ type: "import-test", icons: drawings }));
  const references = document.createElement("div");
  references.className = "references";
  references.setAttribute("aria-label", "How the nine drawings should look");
  // Images rather than inline SVG: Rounded and Sharp share ids, which would clash in one page.
  for (const { svg, finish, corner } of drawings) {
    const image = new Image(34, 34);
    image.alt = image.title = `${finish}, ${corner}`;
    image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    references.append(image);
  }
  $("import-test").append(button, references);
  $("import-test").hidden = false;
}

/* -------------------------------------------------------------------------- */
/* Start                                                                      */
/* -------------------------------------------------------------------------- */

function readIconData(): Uint8Array {
  const binary = atob($("icon-data").textContent!);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const storedSettings = new Promise<unknown>((resolve) => {
  window.addEventListener("message", (event) => {
    const message = event.data?.pluginMessage as MainMessage | undefined;
    if (message?.type === "init") resolve(message.settings);
  });
});

async function start(): Promise<void> {
  send({ type: "ready" });
  const [decoded, stored] = await Promise.all([parseIconDatasetBytes(readIconData()), storedSettings]);
  library = decoded;
  findIcons = createSearch(library);
  settings = normaliseSettings(stored, library.categories, ENABLE_FROST_IN_UI);
  buildControls();
  if (ENABLE_IMPORT_TEST) buildImportTest();
  showSettings();
  runSearch();
  listenToGrid();
  $("app").removeAttribute("aria-busy");
  search.focus();
}

start().catch((error: unknown) => {
  console.error(error);
  $("count").textContent = "The icons could not be loaded. Close the plugin and open it again.";
});
