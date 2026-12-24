# @oddy-ink/icons

The oddy icon data and the engine that draws it. You give the engine an icon and some options, and it returns an SVG string. No dependencies. Browse the icons at [oddy.ink](https://oddy.ink).

> **Pre-release.** This is a release candidate. Install it with the `next` tag, `npm install @oddy-ink/icons@next`, and expect small changes before `0.1.0`.

- 7,712 icons in 25 categories, drawn on a 24px grid.
- Five finishes: `outline`, `filled`, `duotone`, `duo-stroke` and `frost`. Every icon has the first four. 1,800 icons also have Frost.
- Two corner styles, `rounded` and `sharp`. Frost has one corner style and ignores this option.
- 32,648 Rounded variants and 30,848 Sharp variants.

Use a different package if you want ready-made output:

- `@oddy-ink/react` (separate package): React components.
- `@oddy-ink/static` (separate package): plain SVG files, Rounded corners.

## Install

```sh
npm install @oddy-ink/icons
```

ES modules only.

| Import | What it is | Size |
| --- | --- | --- |
| `@oddy-ink/icons` | Counts, category names and types. No drawing code and no icon data | under 1 KB |
| `@oddy-ink/icons/engine` | Load, search and draw | about 12 KB gzipped |
| `@oddy-ink/icons/icons.bin.gz` | The icon data | about 1.1 MB |
| `@oddy-ink/icons/icons.json` | Names, categories, aliases and finishes | about 63 KB gzipped |

The data is one file that holds every icon. Load it once and keep the result.

## Quick start (Node 20.6 or newer, and Bun)

```js
import { readFile } from "node:fs/promises";
import { parseIconDatasetBytes, renderIconSvg } from "@oddy-ink/icons/engine";

const dataFile = new URL(import.meta.resolve("@oddy-ink/icons/icons.bin.gz"));
const library = await parseIconDatasetBytes(await readFile(dataFile));

const index = library.nameToIndex.get("wallet"); // undefined for an unknown name
const wallet = library.getRecord(index);

console.log(renderIconSvg(wallet, { style: "duotone", corner: "sharp", size: 32 }));
```

On Node 18, find the file with `createRequire`:

```js
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { parseIconDatasetBytes } from "@oddy-ink/icons/engine";

const dataFile = createRequire(import.meta.url).resolve("@oddy-ink/icons/icons.bin.gz");
const library = await parseIconDatasetBytes(await readFile(dataFile));

console.log(library.totalBase); // 7712
```

`parseIconDatasetBytes` takes the bytes gzipped or already decompressed.

## Drawing

`renderIconSvg(icon, options)` returns a complete `<svg>` string. Every option is optional.

| Option | Values | Default | Notes |
| --- | --- | --- | --- |
| `style` | `outline`, `filled`, `duotone`, `duo-stroke`, `frost` | `outline` | Frost falls back to Outline on icons without it. Check `icon.hasFrost` |
| `corner` | `rounded`, `sharp` | `rounded` | Ignored by Frost |
| `size` | number | `24` | Width and height in pixels |
| `strokeWidth` | number | `1.25` | Drawn for `1`, `1.25`, `1.5` and `1.75`. Frost is designed for `1.25`, and `@oddy-ink/react` always draws it at that weight |
| `color` | colour | `currentColor` | Line finishes: used only with `forExport`. Frost: six-digit hex that `plate` and `face` are derived from |
| `plate` | colour | `#0B5CFF` | Frost only: the rear shape |
| `face` | colour | `#B3CBFF` | Frost only: the front shape |
| `forExport` | boolean | `false` | For standalone files: writes `color` into the SVG, and leaves out `class="gi"` and `aria-hidden="true"` |
| `idPrefix` | string | `oddy-<name>-<finish>` | See [Ids](#ids) |

Colour works in two ways:

- **Inline in a page:** the four line finishes draw in `currentColor`, so set the CSS `color` of a parent element. The `color` option alone changes nothing.
- **Standalone file:** pass `forExport: true` with `color`.

```js
import { readFile } from "node:fs/promises";
import { parseIconDatasetBytes, renderIconSvg } from "@oddy-ink/icons/engine";

const dataFile = new URL(import.meta.resolve("@oddy-ink/icons/icons.bin.gz"));
const library = await parseIconDatasetBytes(await readFile(dataFile));
const wallet = library.getRecord(library.nameToIndex.get("wallet"));

// Takes the text colour of the page.
const inline = renderIconSvg(wallet, { style: "duo-stroke", strokeWidth: 1.5 });

// A file with its colour written in.
const file = renderIconSvg(wallet, { style: "filled", color: "#2563EB", forExport: true });

// Frost, in the default blue, from one colour, and from an exact pair.
const blue = renderIconSvg(wallet, { style: "frost" });
const green = renderIconSvg(wallet, { style: "frost", color: "#00A650" });
const pair = renderIconSvg(wallet, { style: "frost", plate: "#663DEC", face: "#CBBCFF" });

console.log(inline, file, blue, green, pair);
```

`renderIconBody(icon, options)` takes the same options and returns `{ attrs, body, isFrost }`: the root attributes and the inner markup, for when you create the `<svg>` element yourself.

`toSharpSvg(svg)` turns a Rounded SVG string from this package into its Sharp form. Do not use it on output that was drawn with `corner: "sharp"`: the change must be applied only once.

### Untrusted input

**Option values are written into the SVG without escaping.** That covers `color`, `plate`, `face` and `idPrefix`, and also `size` and `strokeWidth` if you pass something that is not a number. If any of them come from a user, a URL or a model, check them first, or the caller can inject markup.

```js
const isHex = (value) => /^#[0-9a-f]{6}$/i.test(value);

console.log(isHex("#0B5CFF")); // true
console.log(isHex('red" onload="alert(1)')); // false
```

For Frost, `color` is read as six-digit hex only. Anything else, such as `#05F` or `blue`, gives the default blue pair. `plate` and `face` take any SVG colour.

### Ids

Some drawings use masks, clips or filters, which need ids. Ids are built from the icon name and finish, so the same call always returns the same string.

This also means that drawing the same icon in the same finish twice gives the same ids twice. If both go into one document, pass a different `idPrefix` to each, even when they differ only in corner, stroke weight or colour:

```js
import { readFile } from "node:fs/promises";
import { parseIconDatasetBytes, renderIconSvg } from "@oddy-ink/icons/engine";

const dataFile = new URL(import.meta.resolve("@oddy-ink/icons/icons.bin.gz"));
const library = await parseIconDatasetBytes(await readFile(dataFile));
const wallet = library.getRecord(library.nameToIndex.get("wallet"));

const first = renderIconSvg(wallet, { style: "filled", idPrefix: "icon-1" });
const second = renderIconSvg(wallet, { style: "filled", idPrefix: "icon-2" });

console.log(first, second);
```

## Search

`filterIconIndicesCore(library, style, query, category?, limit?)` returns icon indices in data order. It is not ranked.

```js
import { readFile } from "node:fs/promises";
import { filterIconIndicesCore, parseIconDatasetBytes } from "@oddy-ink/icons/engine";

const dataFile = new URL(import.meta.resolve("@oddy-ink/icons/icons.bin.gz"));
const library = await parseIconDatasetBytes(await readFile(dataFile));

const found = filterIconIndicesCore(library, "outline", "card", "Finance & Payments", 5);
console.log(found.map((index) => library.getRecord(index).name));
```

- The query matches any part of a name, an alias or a category name. Case does not matter.
- Names and aliases are in kebab case and the query is matched as one piece, so search for `arrow-left`, not `arrow left`.
- With `style` set to `frost`, only icons that have Frost are returned.
- An empty query matches everything. An unknown category is ignored, not treated as "no results".

## Names, categories and types

`icons.json` describes every icon without its artwork, in the same order as the data file:

```json
{
  "version": "...",
  "counts": { "icons": 7712, "frost": 1800, "roundedVariants": 32648, "sharpVariants": 30848, "categories": 25 },
  "categories": [{ "name": "Finance & Payments", "icons": 324, "frost": 75 }],
  "icons": [{ "name": "wallet", "category": "Finance & Payments", "aliases": [], "finishes": ["outline", "filled", "duotone", "duo-stroke", "frost"] }]
}
```

```js
import metadata from "@oddy-ink/icons/icons.json" with { type: "json" };

const frost = metadata.icons.filter((icon) => icon.finishes.includes("frost"));
console.log(frost.length); // 1800
```

Importing JSON this way in Node needs 18.20, 20.10 or newer. Bundlers and Bun also accept it without the `with` part.

The main import has the counts, the category names and the types:

```ts
import { ICON_CATEGORIES, ICON_COUNTS } from "@oddy-ink/icons";
import type { IconCategory, IconCorner, IconName, IconVariant } from "@oddy-ink/icons";

const name: IconName = "wallet"; // a misspelt name is a type error
const category: IconCategory = "Finance & Payments";
const finish: IconVariant = "duo-stroke";
const corner: IconCorner = "sharp";

console.log(name, category, finish, corner, ICON_COUNTS.icons, ICON_CATEGORIES.length);
```

There is no list of names in the main import, because it would make a tiny module large. Read the names from `icons.json`.

In TypeScript, `icons.json` needs `resolveJsonModule`, which some `moduleResolution` settings turn on by themselves. Cast it to `IconLibraryMetadata` for exact types.

## Cloudflare Workers

Bundle the data with the Worker. Tell Wrangler to import `.gz` files as bytes:

```toml
# wrangler.toml
[[rules]]
type = "Data"
globs = ["**/*.bin.gz"]
fallthrough = true
```

```js
// src/index.js
import data from "@oddy-ink/icons/icons.bin.gz";
import { parseIconDatasetBytes, renderIconSvg } from "@oddy-ink/icons/engine";

let library;

export default {
  async fetch(request) {
    library ??= await parseIconDatasetBytes(new Uint8Array(data));

    const name = new URL(request.url).pathname.slice(1);
    const index = library.nameToIndex.get(name);
    if (index === undefined) return new Response("Unknown icon", { status: 404 });

    const svg = renderIconSvg(library.getRecord(index), { forExport: true });
    return new Response(svg, { headers: { "content-type": "image/svg+xml" } });
  },
};
```

This adds about 1.1 MB to the compressed size of the Worker, which counts towards your plan's size limit. If that is too much, store the file elsewhere, such as in static assets, and `fetch` it. The first request also pays for decoding the data, so keep the library in a module variable as above.

## Browsers

Every visitor who loads the data downloads about 1.1 MB. That suits an icon picker or a design tool. To show a few known icons, draw them at build time or use one of the other packages.

With Vite, ask for the file's address and fetch it:

```js
import dataUrl from "@oddy-ink/icons/icons.bin.gz?url";
import { parseIconDatasetBytes, renderIconSvg } from "@oddy-ink/icons/engine";

const response = await fetch(dataUrl);
const library = await parseIconDatasetBytes(new Uint8Array(await response.arrayBuffer()));

const wallet = library.getRecord(library.nameToIndex.get("wallet"));
document.body.innerHTML = renderIconSvg(wallet, { size: 48 });
```

With any other setup, copy `node_modules/@oddy-ink/icons/dist/icons.bin.gz` to your public files and fetch it from there. It does not matter whether the server marks the file as gzip encoded. The engine needs `DecompressionStream`, which all current browsers have.

## Licence

[MIT](./LICENSE)
