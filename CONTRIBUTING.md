# Contributing

## Icons

The studio draws all icon artwork, so pull requests that add or change icons are not accepted. To ask for a new icon or a change to an existing one, open an issue with the icon request template.

## Code, plugin and docs

Pull requests are welcome. For anything large, open an issue first so we can agree on the approach.

### Setup

You need [Bun](https://bun.sh) 1.4.5.

```sh
bun install
bun run typecheck
bun run test
```

Both checks must pass before you open a pull request.

### Rules

- Never commit generated files. Packages, SVG files and the processed icon data are all built from `data/source.bin.gz` into `dist/` folders, which Git ignores.
- Do not edit `data/source.bin.gz`. It is replaced whole when the studio delivers new icons.
- Keep each pull request to one change, and add tests for changed behaviour.

### Commits

Use [Conventional Commits](https://www.conventionalcommits.org), for example `fix(react): forward ref to the svg element`. Do not add AI attribution lines, such as `Co-Authored-By` trailers for AI tools, to commits or pull requests.

## Licence

Contributions are released under the [MIT licence](./LICENSE).
