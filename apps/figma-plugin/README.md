# oddy icons for Figma

A Figma plugin for finding an [oddy](https://oddy.ink) icon and putting it on the canvas as editable vector layers.

- 7,712 icons in 25 categories. Search looks at names and aliases.
- Five finishes: Outline, Filled, Duotone, Duo Stroke and Frost. 1,800 icons have Frost.
- Rounded or Sharp corners, stroke weight, size and colour. Frost has one corner style and a fixed stroke.
- Click an icon to add it to the selected frame, or to the middle of the view. Or drag it onto the canvas.
- Layers are named `oddy/<name>/<finish>`, or `oddy/<name>/<finish>-sharp`.
- Works offline. The icons and the drawing code are inside the plugin, and it makes no network requests. No sign-in and no analytics. Your last settings are stored on your computer by Figma.

> **Not published yet, and not yet tried in Figma.** See [What has been tested](#what-has-been-tested).

## Build

From the root of the repo:

```sh
bun install
bun run build
```

This writes two copies of the plugin to `apps/figma-plugin/dist/`:

| Copy | Manifest to import | What it is |
| --- | --- | --- |
| Release | `apps/figma-plugin/manifest.json` | What gets published |
| Development | `apps/figma-plugin/dist/dev/manifest.json` | The same plugin plus a **Test import** button. Shown as "oddy icons (dev)" |

The test button's code is left out of the release copy, so nobody can reach it there.

`ui.html` is about 1.55 MB, nearly all of it icon data, and `code.js` is about 4 KB. Figma's documentation does not state a size limit. Plugin authors [report a limit of 15 MB](https://forum.figma.com/ask-the-community-7/uploading-a-large-figma-plugin-to-community-37832) when publishing.

## Load it in Figma

You need the Figma desktop app.

1. Open any design file.
2. Open the main menu and choose **Plugins**, **Development**, **Import plugin from manifest**.
3. Pick one of the two manifests above.
4. Run it from **Plugins**, **Development**.

After a rebuild, close the plugin and run it again. There is no need to import it again.

## The two-minute import test

Figma turns each drawing into its own layers, and its documentation does not say how it treats blur, clipping and masks. This test shows whether each finish survives.

What is known so far, from importing the wallet in every finish through Figma's plugin API: masks and clip paths import faithfully, including a mask inside a mask, and the blur filter that Frost uses is dropped. The plugin therefore restores the glow itself after each Frost import, as a Figma layer blur on the clipped layer (`src/frost.ts`). The test below still matters, because it shows the result in the real plugin and at your own zoom levels.

1. Build, then import `apps/figma-plugin/dist/dev/manifest.json` as above.
2. Run **oddy icons (dev)** and click **Test import** at the bottom of the window.
3. A white frame appears with nine wallets: Frost, then Outline, Filled, Duotone and Duo Stroke, then the same four with Sharp corners. The strip under the button shows how they should look, in the same order.
4. Zoom in and compare each one with the strip.
5. Select the Frost wallet in the test frame and drag a corner with the Scale tool (`K`). The glow should grow with the icon.
6. In the plugin, choose Frost and size 24, then click the wallet. Compare it with the large one. The glow should cover the same share of the icon.

**A faithful Frost wallet** has a strong blue flap behind a pale blue body. Along the top edge of the body, where the flap passes behind it, there is a soft blue glow that fades downwards. The glow stays inside the body. The clasp is a white line. The label under it says `blurs: 1` or more.

**An unfaithful one** shows any of these:

- No glow: the body is one flat pale blue, or the label says `blurs: 0`.
- A hard-edged blue band across the top of the body instead of a soft fade.
- Glow spilling outside the body, or a blurred rectangle around the icon.
- A blurred or missing flap, body or clasp.
- The glow much stronger or weaker at 24 than in the large one.

**For the other eight,** check these:

- The clasp is cut out of the Filled wallet. It must not be a solid black shape.
- The flap stops at the edge of the body and does not show through it.
- Duotone and Duo Stroke have a lighter part and a darker part, not one flat tone.
- Sharp wallets have square corners.
- Nothing is missing, and no white or black square covers the icon.

If a line finish fails, do not publish. The finishes rely on masks in most icons, so this needs a change to the plugin, not a switch.

### Turning Frost off

If only Frost fails, open `apps/figma-plugin/src/flags.ts` and set:

```ts
export const ENABLE_FROST_IN_UI: boolean = false;
```

Run `bun run build` again. The Frost button now says "Coming soon" and cannot be picked. The import test still draws Frost, so you can try again later.

### While you have Figma open

These also need the real app:

- Drag an icon onto the empty canvas, into a frame and into an auto layout frame. It should land centred on the pointer, or in the next slot of the auto layout.
- Start a drag, then press Escape. Nothing should be added.
- Add an icon with a frame selected, then add two more. All three should be in that frame, side by side.
- Undo once. Only the last icon should go.
- Change some settings, close the plugin and open it again. The settings should be kept.
- Switch Figma between light and dark.

## What has been tested

Without Figma, by `bun run test`:

- Search, ranking, categories and the Frost filter.
- The SVG sent to Figma is identical to what the drawing engine returns.
- Colours that are not six-digit hex never reach the engine.
- Clicks, drops, names, selection and the choice of frame, against a stand-in for Figma's plugin API.
- The built window has no outside addresses or network calls, and its data decodes to 7,712 icons.

In a real browser, by `bun run --cwd apps/figma-plugin test:browser`, which needs Chrome installed and is not part of `bun run test`: the grid, search, mouse, keyboard, colours, dark theme and drag messages, in a sandboxed frame with the network blocked.

**Not tested: anything inside Figma itself.** That includes how Figma imports every finish, real drag and drop, stored settings and Figma's own theme colours.

## Publishing checklist

Publishing is done by hand in the Figma desktop app. Based on Figma's [publishing guide](https://help.figma.com/hc/en-us/articles/360042293394) and [review criteria](https://help.figma.com/hc/en-us/articles/360039958914).

Before:

- [ ] The import test passed, and `ENABLE_FROST_IN_UI` is set to match the result.
- [ ] Two-factor authentication is on for the Figma account that will publish.
- [ ] `apps/figma-plugin/manifest.json` was imported. Do not publish the development copy.

Have ready:

- [ ] Icon, 128 x 128 px.
- [ ] Thumbnail, 1920 x 1080 px. Optionally up to nine more images or videos.
- [ ] Name, a short tagline, a description and a category. Only mention Frost if it is switched on.
- [ ] A support contact: an email address or a help page.
- [ ] A link to documentation on how to use the plugin.
- [ ] Optional: the data security form. The plugin collects nothing and contacts nothing.

Publish:

1. Open **Plugins**, **Manage plugins**, and choose **Publish** in the menu next to "oddy icons".
2. Fill in the form. Check that it says the plugin has no network access.
3. Figma gives the plugin an id. Add it to `apps/figma-plugin/manifest.json` as `"id": "<the id>"` and commit it. Updates need the same id, and changing it later loses everyone's saved settings.
4. Submit. Figma emails its decision.

When icons are added, build and publish a new version. The icons are part of the plugin.

## Code

| File | Purpose |
| --- | --- |
| `src/ui.ts`, `ui.html`, `ui.css` | The window: decodes the data, searches and draws |
| `src/code.ts` | Runs in Figma: adds the finished SVG to the canvas and stores settings |
| `src/search.ts`, `draw.ts`, `settings.ts` | Search, engine options and checked settings |
| `src/import-test.ts` | The import test, development copy only |
| `scripts/build.ts` | Builds both copies |

## Licence

[MIT](../../LICENSE)
