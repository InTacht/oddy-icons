/**
 * Builds the plugin into `dist/`:
 *
 * - `code.js`, `ui.html`   the release, used by the `manifest.json` next to `package.json`
 * - `dev/`                 the same plugin plus the "Test import" button, with its own manifest
 *
 * Figma cannot load files next to the UI, so `ui.html` carries its script, its
 * styles and the icon data. The same input always gives the same bytes.
 */
import { rm } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import manifest from "../manifest.json";

const APP = resolve(import.meta.dir, "..");
const DIST = resolve(APP, "dist");

async function bundle(entry: string, importTest: boolean): Promise<string> {
  const result = await Bun.build({
    entrypoints: [resolve(APP, "src", entry)],
    target: "browser",
    format: "iife",
    // Names stay readable. This step also removes the code behind switches that are off.
    minify: { syntax: true, whitespace: false, identifiers: false },
    define: { ENABLE_IMPORT_TEST: String(importTest) },
  });
  const [output, ...others] = result.outputs;
  if (!output || others.length) throw new Error(`Expected one file from ${entry}`);
  return output.text();
}

/** Replaces `marker`, which must appear exactly once. */
function fill(template: string, marker: string, content: string): string {
  const parts = template.split(marker);
  if (parts.length !== 2) throw new Error(`Expected one ${marker}, found ${parts.length - 1}`);
  return parts.join(content);
}

const source = (name: string) => Bun.file(resolve(APP, "src", name)).text();
const dataFile = fileURLToPath(import.meta.resolve("@oddy-ink/icons/icons.bin.gz"));
const data = Buffer.from(await Bun.file(dataFile).bytes()).toString("base64");

async function buildInto(folder: string, importTest: boolean): Promise<void> {
  const script = await bundle("ui.ts", importTest);
  if (/<\/script|<!--/i.test(script)) throw new Error("The UI script would end its own <script> element");
  let html = await source("ui.html");
  html = fill(html, "/*__CSS__*/", await source("ui.css"));
  html = fill(html, "/*__JS__*/", script);
  html = fill(html, "__DATA__", data);
  await Bun.write(resolve(folder, "ui.html"), html);
  await Bun.write(resolve(folder, "code.js"), await bundle("code.ts", importTest));
}

await rm(DIST, { recursive: true, force: true });
await buildInto(DIST, false);

const dev = resolve(DIST, "dev");
await buildInto(dev, true);
// No id: the development copy must never be published over the real plugin.
const devManifest = { ...manifest, id: undefined, name: `${manifest.name} (dev)`, main: "code.js", ui: "ui.html" };
await Bun.write(resolve(dev, "manifest.json"), `${JSON.stringify(devManifest, null, 2)}\n`);

for (const file of ["code.js", "ui.html", "dev/code.js", "dev/ui.html"]) {
  console.log(`${file}: ${Bun.file(resolve(DIST, file)).size} bytes`);
}
