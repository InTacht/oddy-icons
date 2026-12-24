/** Checks what `bun run build` wrote to `dist/`. */
import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { parseIconDatasetBytes } from "@oddy-ink/icons/engine";
import manifest from "../manifest.json";

const app = resolve(import.meta.dir, "..");
const read = (file: string) => Bun.file(resolve(app, file)).text();
const html = await read(manifest.ui);
const code = await read(manifest.main);
const developmentHtml = await read("dist/dev/ui.html");

describe("bundle", () => {
  test("the manifests allow no network access and point at files that exist", async () => {
    const development = JSON.parse(await read("dist/dev/manifest.json"));
    for (const { networkAccess, documentAccess } of [manifest, development]) {
      expect(networkAccess).toEqual({ allowedDomains: ["none"] });
      expect(documentAccess).toBe("dynamic-page");
    }
    expect(development.id).toBeUndefined();
    expect(await Bun.file(resolve(app, "dist/dev", development.main)).exists()).toBe(true);
    expect(await Bun.file(resolve(app, "dist/dev", development.ui)).exists()).toBe(true);
  });

  test("the window loads nothing from outside itself", () => {
    for (const text of [html, code, developmentHtml]) {
      // The only address is the SVG namespace, which is a name and is never requested.
      expect(new Set(text.match(/\b(?:https?|wss?):\/\/[^\s"'`<>)]*/g))).toEqual(
        new Set(text === code ? [] : ["http://www.w3.org/2000/svg"]),
      );
      expect(text).not.toMatch(/\bfetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|\bimport\(/);
      expect(text).not.toMatch(/<link|<script[^>]*\ssrc=|<iframe|@import/i);
    }
  });

  test("the bundled data decodes to all 7,712 icons", async () => {
    const [, data] = html.match(/<script id="icon-data"[^>]*>([^<]*)<\/script>/)!;
    const library = await parseIconDatasetBytes(Uint8Array.from(atob(data!), (c) => c.charCodeAt(0)));
    expect(library.totalBase).toBe(7712);
    expect(library.totalFrost).toBe(1800);
  });

  test("only the development window has the import test", () => {
    expect(developmentHtml).toContain('"Test import"');
    expect(html).not.toContain('"Test import"');
  });

  test("stays far below the 15 MB that plugin authors report as the publishing limit", () => {
    expect(html.length + code.length).toBeLessThan(3_000_000);
  });
});
