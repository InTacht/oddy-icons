# oddy icons

7,712 icons drawn on a 24px grid, in five finishes: Outline, Filled, Duotone, Duo Stroke and Frost. The first four come with Rounded or Sharp corners. Frost covers part of the set and has one corner style.

That is 32,648 Rounded variants in total. Browse them at [oddy.ink](https://oddy.ink).

## Packages

| Package | What it is | Install |
| --- | --- | --- |
| [`@oddy-ink/icons`](./packages/icons) | The icon data and a drawing engine with no dependencies | `npm install @oddy-ink/icons` |
| [`@oddy-ink/static`](./packages/static) | Plain SVG files, Rounded corners | `npm install @oddy-ink/static` |
| [`@oddy-ink/react`](./packages/react) | React components | `npm install @oddy-ink/react` |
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
