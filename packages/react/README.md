# @oddy-ink/react

The oddy icons as React components. One component per icon, with props for the finish, the corner style, size, colour and line weight. Works in React 18 and 19, in Client Components and in Server Components. No dependencies besides React. Browse the icons at [oddy.ink](https://oddy.ink).

> **Pre-release.** This is a release candidate. Install it with the `next` tag, `npm install @oddy-ink/react@next`, and expect small changes before `0.1.0`.

- 7,712 icons in 25 categories, drawn on a 24px grid.
- Five finishes: `outline`, `filled`, `duotone`, `duo-stroke` and `frost`. Every icon has the first four. 1,800 icons also have Frost.
- Two corner styles, `rounded` and `sharp`. Frost has one corner style and ignores this prop.
- 32,648 Rounded variants and 30,848 Sharp variants, all from the same components.

## Quick start

```sh
npm install @oddy-ink/react
```

```tsx
import { Wallet } from "@oddy-ink/react";

export default function Example() {
  return <Wallet variant="duotone" corner="sharp" size={24} />;
}
```

## Importing

Each icon can be imported in two ways. Both give the same component.

```tsx
import { ArrowLeft, Wallet } from "@oddy-ink/react"; // main address
import { Card } from "@oddy-ink/react/card"; // per-icon address: the icon's name in kebab case
import Coins from "@oddy-ink/react/coins"; // the per-icon address also has a default export

export default function Example() {
  return (
    <p>
      <ArrowLeft /> <Wallet /> <Card /> <Coins />
    </p>
  );
}
```

Names:

- The component name is the icon name in Pascal case: `arrow-left` is `ArrowLeft`.
- Every component is also exported with `Icon` at the end: `ArrowLeftIcon` is the same component as `ArrowLeft`. This holds at both addresses.
- A name that starts with a digit gets `Icon` in front: `24-hours` is `Icon24Hours` and `3d-printer` is `Icon3dPrinter`.
- A component whose name already starts or ends with `Icon` has that one name only: `BadgeAppIcon`, `IconKeylineGrid`, `Icon24Hours`, `Icon3dPrinter`.
- The per-icon address is always `@oddy-ink/react/<icon-name>`, for example `@oddy-ink/react/arrow-left` and `@oddy-ink/react/24-hours`.

### Names that hide a built-in

17 plain names are also the names of things built into JavaScript, the browser or React. Importing one hides the built-in in that file, so `new Map()` would stop working after `import { Map }`. For these, import the `Icon` name:

`LockIcon`, `KeyIcon`, `DocumentIcon`, `NotificationIcon`, `HistoryIcon`, `LinkIcon`, `LocationIcon`, `ImageIcon`, `MapIcon`, `TextIcon`, `ComponentIcon`, `AtomIcon`, `MathIcon`, `InfinityIcon`, `WindowIcon`, `FunctionIcon`, `RecordIcon`.

```tsx
import { ImageIcon, LinkIcon, MapIcon } from "@oddy-ink/react";

export default function Example() {
  const places = new Map([["home", "Pune"]]); // still the built-in Map
  return (
    <p>
      <MapIcon /> <LinkIcon /> <ImageIcon /> {places.get("home")}
    </p>
  );
}
```

## Props

| Prop | Values | Default | Notes |
| --- | --- | --- | --- |
| `variant` | `"outline"`, `"filled"`, `"duotone"`, `"duo-stroke"`, `"frost"` | `"outline"` | The finish. `"frost"` draws Outline on an icon without Frost |
| `corner` | `"rounded"`, `"sharp"` | `"rounded"` | Ignored by Frost |
| `size` | number or CSS length | `24` | Width and height. A number is pixels. A string such as `"1em"` is used as written |
| `color` | CSS colour | text colour | Line finishes: any CSS colour. Frost: six-digit hex, see [Colour](#colour) |
| `strokeWidth` | number | `1.25` | Line thickness on the 24 unit grid. Drawn for `1`, `1.25`, `1.5` and `1.75`. Ignored by Frost |
| `absoluteStrokeWidth` | boolean | `false` | Keeps the line `strokeWidth` pixels thick at any numeric `size` |
| `plate` | CSS colour | `#0B5CFF` | Frost only: the rear shape |
| `face` | CSS colour | `#B3CBFF` | Frost only: the front shape |
| `title` | string | none | Accessible name, see [Accessibility](#accessibility) |
| `ref` | ref to `SVGSVGElement` | none | Points at the `<svg>` element |

Every other prop goes to the `<svg>` element: `className`, `style`, `id`, `onClick`, `aria-*`, `data-*` and the rest. A prop you pass wins over what the component sets.

```tsx
import { useRef } from "react";
import { Wallet } from "@oddy-ink/react";

export default function Example() {
  const ref = useRef<SVGSVGElement>(null);
  return <Wallet ref={ref} variant="filled" className="icon" style={{ verticalAlign: "middle" }} data-kind="payment" />;
}
```

## Finishes and corners

```tsx
import { Wallet } from "@oddy-ink/react";

export default function Example() {
  return (
    <p>
      <Wallet />
      <Wallet variant="filled" />
      <Wallet variant="duotone" />
      <Wallet variant="duo-stroke" />
      <Wallet variant="frost" />
      <Wallet variant="filled" corner="sharp" />
    </p>
  );
}
```

Frost exists for 1,800 icons. On any other icon, `variant="frost"` draws Outline. Every component has a `hasFrost` property that says which it is, and TypeScript knows the value for each icon:

```tsx
import { Card, Wallet } from "@oddy-ink/react";
import type { OddyIcon } from "@oddy-ink/react";

const walletHasFrost: true = Wallet.hasFrost;
const cardHasFrost: false = Card.hasFrost;

function Glass({ icon: Icon }: { icon: OddyIcon }) {
  // Frost where it exists, Duotone elsewhere.
  return <Icon variant={Icon.hasFrost ? "frost" : "duotone"} />;
}

export default function Example() {
  return (
    <p>
      <Glass icon={Wallet} /> <Glass icon={Card} /> {String(walletHasFrost)} {String(cardHasFrost)}
    </p>
  );
}
```

A component also has `iconName`, its name in kebab case (`Wallet.iconName` is `"wallet"`).

A `variant` or `corner` that is not one of the listed values draws the default (`outline`, `rounded`) and never throws. Outside production builds it also prints one `console.error` saying so.

## Colour

The four line finishes draw in the text colour around them. Set that with CSS, or pass `color`:

```tsx
import { Wallet } from "@oddy-ink/react";

export default function Example() {
  return (
    <p style={{ color: "#12A150" }}>
      <Wallet variant="duotone" /> takes the green of the paragraph.
      <Wallet variant="duotone" color="#2563EB" /> is blue.
      <Wallet variant="duotone" color="var(--brand, tomato)" /> takes any CSS colour.
    </p>
  );
}
```

`color` is written as the SVG `color` attribute, so a CSS rule that sets `color` on the icon (a class such as Tailwind's `text-red-500`, or `style`) wins over the prop.

Frost has two colours: `plate` behind and `face` in front. The default pair is blue.

```tsx
import { Wallet } from "@oddy-ink/react";

export default function Example() {
  return (
    <p>
      <Wallet variant="frost" />
      <Wallet variant="frost" color="#00A650" />
      <Wallet variant="frost" plate="#663DEC" face="#CBBCFF" />
    </p>
  );
}
```

- No colour props: plate `#0B5CFF`, face `#B3CBFF`.
- `color` as six-digit hex (`#00A650`): a matching pair is worked out from it. Any other form, such as `#0A5`, `green` or `currentColor`, gives the default blue pair.
- `plate` and `face` take any CSS colour and win over `color`. You can pass one or both.

## Size and line weight

```tsx
import { Wallet } from "@oddy-ink/react";

export default function Example() {
  return (
    <p style={{ fontSize: 20 }}>
      <Wallet size={32} />
      <Wallet size="1em" /> follows the font size.
      <Wallet strokeWidth={1.75} />
      <Wallet size={48} strokeWidth={1.5} absoluteStrokeWidth />
    </p>
  );
}
```

The drawing is always a 24 unit grid scaled to `size`, so lines get thicker as the icon grows: at `size={48}` a `strokeWidth` of `1.5` is 3 pixels on screen. With `absoluteStrokeWidth` the line stays `strokeWidth` pixels thick at any size. That needs a numeric `size`. With a CSS length such as `"1em"` the prop does nothing.

Frost ignores `corner`, `strokeWidth` and `absoluteStrokeWidth`.

## Accessibility

By default an icon is decoration: it has `aria-hidden="true"` and `focusable="false"`, and screen readers skip it. That is right when text next to the icon says the same thing.

Give an icon that stands alone a name with `title`, or with `aria-label` or `aria-labelledby`. It then has `role="img"` and is no longer hidden. `title` also adds a `<title>` element, which browsers show as a tooltip.

```tsx
import { ArrowLeft, Wallet } from "@oddy-ink/react";

export default function Example() {
  return (
    <p>
      <button type="button">
        <ArrowLeft /> Back
      </button>
      <button type="button">
        <Wallet title="Open wallet" />
      </button>
      <Wallet aria-label="Wallet balance" />
    </p>
  );
}
```

## Server Components

Icons work in Server Components as they are. Nothing in this package has `"use client"`, and you do not need to add it. An icon rendered in a Server Component is sent as plain SVG and adds no JavaScript to the page.

```tsx
// app/page.tsx in Next.js: a Server Component, no "use client"
import { MapIcon, Wallet } from "@oddy-ink/react";

export default function Page() {
  return (
    <main>
      <Wallet variant="duotone" /> <MapIcon />
    </main>
  );
}
```

In a Client Component the same import works, and the icons used there are part of that component's JavaScript.

### Ids

Most drawings use masks or clips, which need ids. Every rendered icon gets ids of its own, so the same icon can appear many times on a page, hidden or visible, in all five finishes.

- In Client Components the ids come from React's `useId()`, so server rendering and hydration agree.
- In Server Components the ids are a count behind a random word chosen when the server process starts. This keeps them unique when a page is put together from parts rendered at different times, such as a cached part beside a fresh one. It also means the HTML of a server-rendered icon is not the same text from one build or server start to the next.
- To get fixed ids, for a snapshot test for example, pass `id`. It is set on the `<svg>`, and the ids inside start with it. Then keeping each `id` unique on the page is up to you.

## Bundle size

Apps bundle only the icons they import, from either address. On top of that there is one fixed cost: all icons share a runtime that draws every finish and corner style, and it is added once as soon as you use any icon.

Measured in a production Vite build, gzipped:

| What | Size |
| --- | --- |
| The shared runtime with one icon | about 9.0 KB |
| The shared runtime with ten icons | about 11.9 KB |
| Each further icon | about 0.3 KB |

So the first icon costs about 9 KB and each one after that very little. Icons in Server Components cost nothing in the browser.

The package is ES modules only and marks itself free of side effects. It relies on the `imports` field of `package.json` to pick the right runtime, which Node, Bun, Vite, webpack 5, Rollup, esbuild and Turbopack all read.

### Next.js

Add the package to `optimizePackageImports`, so that Next.js loads only the icons you import from the main address, which mostly speeds up development:

```js
// next.config.mjs
export default {
  experimental: {
    optimizePackageImports: ["@oddy-ink/react"],
  },
};
```

The option is still under `experimental` in Next.js 16. Importing from the per-icon addresses has the same effect without any setting.

## TypeScript

Types are included. The main address exports four types:

```tsx
import { Wallet } from "@oddy-ink/react";
import type { IconCorner, IconVariant, OddyIcon, OddyIconProps } from "@oddy-ink/react";

const finish: IconVariant = "duo-stroke";
const corner: IconCorner = "sharp";

// A component that takes any icon.
function Tile({ icon: Icon, ...props }: OddyIconProps & { icon: OddyIcon }) {
  return <Icon size={32} {...props} />;
}

export default function Example() {
  return <Tile icon={Wallet} variant={finish} corner={corner} />;
}
```

- `OddyIconProps` is the props of every icon: the table above plus the props of `<svg>`.
- `OddyIcon` is the type of every icon component. `OddyIcon<true>` is an icon with Frost and `OddyIcon<false>` one without.
- The per-icon addresses need `moduleResolution` set to `bundler`, `node16` or `nodenext`. The older `node` setting cannot see them.
- There is no list of icon names in this package. `@oddy-ink/icons` has the names, categories and search.

## Licence

[MIT](./LICENSE)
