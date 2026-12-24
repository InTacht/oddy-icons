/**
 * Builds everything `@oddy-ink/react` publishes into `packages/react/dist/`:
 *
 * - `runtime.client.js`          the code that draws every icon
 * - `runtime.rsc.js`             the same for Server Components (see `src/runtime.rsc.ts`)
 * - `types.d.ts`                 the public types
 * - `icons/<name>.js`, `.d.ts`   one small module per icon, holding its artwork
 * - `index.js`, `index.d.ts`     every icon under both of its names
 *
 * The icon data and the drawing engine come from `@oddy-ink/icons`, which must be
 * built first. The same input always gives the same bytes.
 *
 *   bun run build
 */
import { mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";
import ts from "typescript";
import { parseIconDatasetBytes } from "@oddy-ink/icons/engine";
import type { IconV2Data, RawIconField } from "@oddy-ink/icons/engine";
import { planExports, type IconExports } from "./names";

const PACKAGE = resolve(import.meta.dir, "..");
const DIST = resolve(PACKAGE, "dist");
const ICONS = resolve(DIST, "icons");
const DATA = Bun.fileURLToPath(import.meta.resolve("@oddy-ink/icons/icons.bin.gz"));

/** Writes a value as the shortest JavaScript that evaluates to exactly it. */
function literal(value: unknown): string {
  if (typeof value === "string") {
    return /['\\\n\r\u2028\u2029]/.test(value) ? JSON.stringify(value) : `'${value}'`;
  }
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return value ? "!0" : "!1";
  if (Array.isArray(value)) return `[${value.map(literal).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value).map(
      ([key, item]) => `${/^[A-Za-z_$][\w$]*$/.test(key) ? key : JSON.stringify(key)}:${literal(item)}`,
    );
    return `{${entries.join(",")}}`;
  }
  throw new Error(`Cannot write ${String(value)} into an icon module`);
}

const RUNTIMES = ["runtime.client", "runtime.rsc"] as const;

/** Each runtime is one file with everything it needs but React. */
async function buildRuntime(name: (typeof RUNTIMES)[number]): Promise<void> {
  const result = await Bun.build({
    entrypoints: [resolve(PACKAGE, `src/${name}.ts`)],
    outdir: DIST,
    target: "browser",
    format: "esm",
    minify: true,
    external: ["react"],
    // Left for the app's bundler to decide, so warnings appear only in development.
    define: { "process.env.NODE_ENV": "process.env.NODE_ENV" },
  });
  if (!result.success) throw new AggregateError(result.logs, `Bundling ${name} failed`);
}

/** Declarations of `src/types.ts`, which imports nothing but types of React. */
async function buildTypes(): Promise<void> {
  const source = await Bun.file(resolve(PACKAGE, "src/types.ts")).text();
  const { outputText, diagnostics } = ts.transpileDeclaration(source, {
    fileName: "types.ts",
    reportDiagnostics: true,
    compilerOptions: { declaration: true, newLine: ts.NewLineKind.LineFeed },
  });
  if (diagnostics?.length) {
    throw new Error(diagnostics.map((item) => ts.flattenDiagnosticMessageText(item.messageText, "\n")).join("\n"));
  }
  await Bun.write(resolve(DIST, "types.d.ts"), outputText);
}

interface IconFiles {
  js: string;
  dts: string;
}

function iconFiles(
  { icon, name, alias }: IconExports,
  layers: Partial<Record<RawIconField, string[]>>,
  v2: IconV2Data | undefined,
): IconFiles {
  const also = alias ? `${name} as ${alias},` : "";
  const hasFrost = layers.Rc != null;
  const finishes = `outline, filled, duotone, duo-stroke${hasFrost ? ", frost" : " (no frost)"}`;
  return {
    js:
      `import{createIcon as i}from"#runtime";` +
      `export const ${name}=/*#__PURE__*/i(${literal(icon)},${literal(layers)}${v2 ? `,${literal(v2)}` : ""});` +
      `export{${also}${name} as default};\n`,
    dts:
      `import type { OddyIcon } from "../types.js";\n` +
      `/** The \`${icon}\` icon: ${finishes}. */\n` +
      `export declare const ${name}: OddyIcon<${hasFrost}>;\n` +
      `export { ${also ? `${name} as ${alias}, ` : ""}${name} as default };\n`,
  };
}

await rm(DIST, { recursive: true, force: true });
await mkdir(ICONS, { recursive: true });

const library = await parseIconDatasetBytes(await Bun.file(DATA).bytes());
const { D: rows, F: fields, V: v2 = {} } = library.raw;
const plan = planExports(rows.map((row) => row[0]));

const sizes: number[] = [];
const indexJs: string[] = [];
const indexDts: string[] = [
  `import type { OddyIcon } from "./types.js";`,
  `export type { IconCorner, IconVariant, OddyIcon, OddyIconProps } from "./types.js";`,
];

const writes: Array<Promise<number>> = [];
for (const [index, names] of plan.entries()) {
  const row = rows[index]!;
  const layers: Partial<Record<RawIconField, string[]>> = {};
  fields.forEach((field, k) => {
    const cell = row[2 + k];
    if (Array.isArray(cell)) layers[field] = cell;
  });
  const { js, dts } = iconFiles(names, layers, v2[String(index)]);
  sizes.push(Buffer.byteLength(js));
  writes.push(Bun.write(resolve(ICONS, `${names.icon}.js`), js), Bun.write(resolve(ICONS, `${names.icon}.d.ts`), dts));

  const { icon, name, alias } = names;
  const type = `OddyIcon<${layers.Rc != null}>`;
  indexJs.push(`export{${name}${alias ? `,${alias}` : ""}}from"./icons/${icon}.js";`);
  indexDts.push(`export declare const ${name}: ${type}${alias ? `, ${alias}: ${type}` : ""};`);
  // Keep the number of files open at once well under the system limit.
  if (writes.length >= 512) await Promise.all(writes.splice(0));
}
await Promise.all(writes);

await Promise.all([
  Bun.write(resolve(DIST, "index.js"), `${indexJs.join("\n")}\n`),
  Bun.write(resolve(DIST, "index.d.ts"), `${indexDts.join("\n")}\n`),
  ...RUNTIMES.map(buildRuntime),
  buildTypes(),
]);

for (const file of ["runtime.client.js", "runtime.rsc.js", "types.d.ts", "index.js", "index.d.ts"]) {
  const bytes = await Bun.file(resolve(DIST, file)).bytes();
  console.log(`${file}: ${bytes.byteLength} bytes, ${Bun.gzipSync(bytes, { level: 9 }).byteLength} gzipped`);
}
const total = sizes.reduce((sum, size) => sum + size, 0);
console.log(
  `icons/*.js: ${sizes.length} modules, ${total} bytes, ` +
    `${Math.round(total / sizes.length)} average, ${Math.max(...sizes)} largest`,
);
console.log(`exports: ${plan.length + plan.filter(({ alias }) => alias).length} names for ${plan.length} icons`);
