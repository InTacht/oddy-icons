# @oddy-ink/static

The oddy icons as plain SVG files. No JavaScript and no dependencies. Browse the icons at [oddy.ink](https://oddy.ink).

> **Pre-release.** This is a release candidate. Install it with the `next` tag, `npm install @oddy-ink/static@next`, and expect small changes before `0.1.0`.

- 7,712 icons in 25 categories, drawn on a 24px grid.
- Five finishes: `outline`, `filled`, `duotone`, `duo-stroke` and `frost`. Every icon has the first four. 1,800 icons also have Frost.
- 32,648 Rounded variants, one file each, 24px with a stroke weight of 1.25.

**This release has Rounded corners only.** Sharp corners, other sizes and stroke weights, and other Frost colours are available through `@oddy-ink/icons` (SVG strings) and `@oddy-ink/react` (React components).

## Install

```sh
npm install @oddy-ink/static
```

The package is large on disk (about 36 MB) because it holds every file. Ship only the files you use.

## Files

```text
dist/
  icons.json
  svg/
    outline/wallet.svg
    filled/wallet.svg
    duotone/wallet.svg
    duo-stroke/wallet.svg
    frost/wallet.svg
```

| Folder | Files |
| --- | --- |
| `svg/outline` | 7,712 |
| `svg/filled` | 7,712 |
| `svg/duotone` | 7,712 |
| `svg/duo-stroke` | 7,712 |
| `svg/frost` | 1,800 |

A file is named after its icon. Import it as `@oddy-ink/static/svg/<finish>/<name>.svg`.

`@oddy-ink/static/icons.json` lists every icon with its category, aliases and finishes. Use it to find names, and to check whether an icon has Frost:

```js
import { readFile } from "node:fs/promises";

const resolve = (path) => new URL(import.meta.resolve(`@oddy-ink/static/${path}`));
const { icons } = JSON.parse(await readFile(resolve("icons.json"), "utf8"));
const wallet = icons.find((icon) => icon.name === "wallet");

console.log(wallet.finishes.includes("frost")); // true

const svg = await readFile(resolve("svg/duotone/wallet.svg"), "utf8");
console.log(svg.startsWith("<svg ")); // true
```

`import.meta.resolve` needs Node 20.6 or newer, or Bun.

## Plain HTML

Copy `node_modules/@oddy-ink/static/dist/svg`, or just the files you use, into your public files. The examples below assume it was copied to `icons/`.

### As an image

```html
<img src="icons/outline/wallet.svg" width="24" height="24" alt="Wallet">
```

An image cannot see the colours of your page, so the four line finishes come out black. Use a mask or inline the file to colour them.

### As a CSS mask, to recolour

```html
<span class="icon" role="img" aria-label="Wallet"></span>

<style>
  .icon {
    display: inline-block;
    width: 24px;
    height: 24px;
    background-color: currentColor;
    -webkit-mask: url("icons/duotone/wallet.svg") center / contain no-repeat;
    mask: url("icons/duotone/wallet.svg") center / contain no-repeat;
  }
</style>
```

The icon takes the CSS `color` of the text around it, and the lighter parts of Duotone and Duo Stroke stay lighter. Browsers load mask images only over HTTP from the same site, or from a server that allows it (CORS), so this does not work in a page opened straight from disk. Use it for the line finishes: a mask would flatten Frost into one colour.

### Inline

Paste the content of the file into your HTML, or add it from a script:

```html
<button style="color: #2563eb">
  <span id="pay-icon" aria-hidden="true"></span> Pay
</button>

<script type="module">
  const response = await fetch("icons/outline/wallet.svg");
  document.querySelector("#pay-icon").innerHTML = await response.text();
</script>
```

The files have no `aria-hidden` attribute and no title, so say what the icon means on an element around it, or hide it as above. Only inline files you trust, which includes unchanged files from this package.

## Bundlers

With Vite, `?raw` gives the content of a file as a string:

```js
import wallet from "@oddy-ink/static/svg/outline/wallet.svg?raw";

document.querySelector("#wallet").innerHTML = wallet;
```

Leave out `?raw` to get an address for `<img>` instead.

With webpack 5, an asset module gives the address:

```js
// webpack.config.js
export default {
  module: { rules: [{ test: /\.svg$/, type: "asset/resource" }] },
};
```

```js
import walletUrl from "@oddy-ink/static/svg/outline/wallet.svg";

document.querySelector("img#wallet").src = walletUrl;
```

Use `type: "asset/source"` to get the content as a string.

Import each file by its full path. A bundler only includes what you import.

## Colour

- **Outline, Filled, Duotone and Duo Stroke** draw in `currentColor`. Inline, they follow the CSS `color` of a parent element.
- **Frost** has its colours written into the file: two blues with white details. CSS `color` does not change them. For another colour, draw the icon with `@oddy-ink/icons` or use `@oddy-ink/react`.

## Ids

Many files use masks, clips or filters, which need ids. An id is built from the icon name and finish, such as `oddy-wallet-frost-fc1`, so it is the same in every build.

Two different files never share an id. But if you inline the **same file twice** in one page, its ids appear twice. Both copies usually look right, because the definitions are identical. Browsers use the first one, though, so the second copy can break when the first is hidden with `display: none` or removed. To avoid this:

- use `<img>` or a CSS mask, where the ids of a file stay inside it, or
- draw each copy with its own `idPrefix` using `@oddy-ink/icons`.

## Licence

[MIT](./LICENSE)
