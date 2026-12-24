# oddy icons

7,712 icons drawn on a 24px grid, in five finishes: Outline, Filled, Duotone, Duo Stroke and Frost. The first four come with Rounded or Sharp corners. Frost covers part of the set and has one corner style.

That is 32,648 Rounded variants in total. Browse them at [oddy.ink](https://oddy.ink).

> **Pre-release.** The npm packages are release candidates under the `next` tag. The Figma plugin is not on Figma Community yet.

## Packages

| Package | What it is | Status |
| --- | --- | --- |
| [`@oddy-ink/icons`](./packages/icons) | The icon data and a drawing engine with no dependencies | Release candidate, `npm install @oddy-ink/icons@next` |
| [`@oddy-ink/static`](./packages/static) | Plain SVG files, Rounded corners | Release candidate, `npm install @oddy-ink/static@next` |
| [`@oddy-ink/react`](./packages/react) | React components | Release candidate, `npm install @oddy-ink/react@next` |
| [Figma plugin](./apps/figma-plugin) | Search and insert icons as editable vectors | In development, not on Figma Community yet |

## Repo layout

```
data/source.bin.gz     The icon artwork, exactly as delivered
packages/icons         @oddy-ink/icons
packages/static        @oddy-ink/static
packages/react         @oddy-ink/react
apps/figma-plugin      Figma plugin
```

Everything else is generated from `data/source.bin.gz` at build time and is never committed.

## Development

You need [Bun](https://bun.sh) 1.4.5.

```sh
bun install
bun run typecheck
bun run test
bun run build
```

## Contributing

Icon requests are welcome as GitHub Issues. Code, plugin and docs changes are welcome as pull requests. See [CONTRIBUTING.md](./CONTRIBUTING.md), and [SECURITY.md](./SECURITY.md) for reporting a vulnerability.

## Licence

[MIT](./LICENSE)
