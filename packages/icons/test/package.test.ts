/**
 * Checks the package as a user gets it: what the build writes, what the tarball
 * holds, and that a project outside this repo can install, import, draw and
 * typecheck with it. Needs the build to have run, plus Node and npm. No network.
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readdir, realpath, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import ts from "typescript";
import * as source from "../src/engine";
import type { IconLibraryMetadata } from "../src/index";
import type { RenderIconOptions } from "../src/types";

setDefaultTimeout(60_000);

const PACKAGE = resolve(import.meta.dir, "..");
const REPO = resolve(PACKAGE, "../..");
const DIST = join(PACKAGE, "dist");
const TSC = join(REPO, "node_modules/typescript/bin/tsc");
const DIST_FILES = ["engine.d.ts", "engine.js", "icons.bin.gz", "icons.json", "index.d.ts", "index.js"];

const PUBLIC_ENGINE = [
  "DEFAULT_STROKE_WEIGHT",
  "FROST_SWATCHES",
  "ICON_STYLES",
  "LINE_SWATCHES",
  "SIZE_PRESETS",
  "STROKE_WEIGHTS",
  "Sharp",
  "buildIconIndex",
  "filterIconIndicesCore",
  "frostPair",
  "parseIconDatasetBytes",
  "renderIconBody",
  "renderIconSvg",
  "sharpBody",
  "sharpPath",
  "sharpRootAttrs",
  "toSharpSvg",
  "toStyleKey",
  "toVariant",
];

let temp = "";
let consumer = "";
let packed: { filename: string; files: Array<{ path: string }> };

/** Runs a command and returns its output. Throws with everything it printed when it fails. */
async function run(command: string[], cwd: string): Promise<string> {
  const child = Bun.spawn(command, {
    cwd,
    env: { ...process.env, npm_config_cache: join(temp, "npm-cache"), npm_config_update_notifier: "false" },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (code !== 0) throw new Error(`${command.join(" ")} exited with ${code}\n${out}\n${err}`);
  return out;
}

async function hashes(dir: string): Promise<Record<string, string>> {
  const files = (await readdir(dir)).sort();
  const pairs = files.map(async (file) => {
    const hash = new Bun.CryptoHasher("sha256").update(await Bun.file(join(dir, file)).bytes());
    return [file, hash.digest("hex")] as const;
  });
  return Object.fromEntries(await Promise.all(pairs));
}

/** Code blocks of the README in one language. */
async function readmeBlocks(language: string): Promise<string[]> {
  const readme = await Bun.file(join(PACKAGE, "README.md")).text();
  return [...readme.matchAll(/^```(\w+)\n([\s\S]*?)^```$/gm)]
    .filter(([, name]) => name === language)
    .map(([, , code]) => code!);
}

beforeAll(async () => {
  if (!existsSync(join(DIST, "engine.js"))) throw new Error("Nothing is built. Run `bun run build` first.");
  temp = await realpath(await mkdtemp(join(tmpdir(), "oddy-icons-")));
  consumer = join(temp, "consumer");
  await mkdir(consumer);

  [packed] = JSON.parse(await run(["npm", "pack", "--json", "--ignore-scripts", "--pack-destination", temp], PACKAGE));
  await Bun.write(join(consumer, "package.json"), '{ "name": "consumer", "private": true, "type": "module" }');
  await run(["npm", "install", "--offline", "--no-audit", "--no-fund", join(temp, packed.filename)], consumer);
});

afterAll(async () => {
  if (temp) await rm(temp, { recursive: true, force: true });
});

describe("build output", () => {
  test("has exactly the published files", async () => {
    expect((await readdir(DIST)).sort()).toEqual(DIST_FILES);
  });

  // Building in a copy leaves `dist/` alone, which other packages may be reading,
  // and shows that no path of this checkout ends up in a file.
  test("a second build in another folder gives the same bytes", async () => {
    const copy = join(temp, "repo");
    const here = ["data/source.bin.gz", "scripts", "tsconfig.base.json"];
    const inPackage = ["package.json", "scripts", "src", "tsconfig.json", "tsconfig.build.json"];
    for (const path of [...here, ...inPackage.map((path) => `packages/icons/${path}`)]) {
      await cp(join(REPO, path), join(copy, path), { recursive: true });
    }
    for (const path of ["node_modules", "packages/icons/node_modules"]) {
      if (existsSync(join(REPO, path))) await symlink(join(REPO, path), join(copy, path));
    }
    await run([process.execPath, "run", "build"], join(copy, "packages/icons"));
    expect(await hashes(join(copy, "packages/icons/dist"))).toEqual(await hashes(DIST));
  });

  test("scripts and types stand alone", async () => {
    for (const file of ["engine.js", "index.js", "engine.d.ts", "index.d.ts"]) {
      const text = await Bun.file(join(DIST, file)).text();
      const { importedFiles, referencedFiles, typeReferenceDirectives } = ts.preProcessFile(text, true, true);
      expect([file, importedFiles, referencedFiles, typeReferenceDirectives]).toEqual([file, [], [], []]);
    }
    // The main entry stays free of drawing code and icon data.
    expect(Bun.file(join(DIST, "index.js")).size).toBeLessThan(2_000);
  });

  test("icons.json describes the data file", async () => {
    const metadata: IconLibraryMetadata = await Bun.file(join(DIST, "icons.json")).json();
    const library = await source.parseIconDatasetBytes(await Bun.file(join(DIST, "icons.bin.gz")).bytes());
    const { counts, categories, icons } = metadata;

    expect(counts).toEqual({ icons: 7712, frost: 1800, roundedVariants: 32648, sharpVariants: 30848, categories: 25 });
    expect(categories.map(({ name }) => name)).toEqual(library.categories.slice(1));
    expect(categories.reduce((sum, { icons }) => sum + icons, 0)).toBe(counts.icons);
    expect(categories.reduce((sum, { frost }) => sum + frost, 0)).toBe(counts.frost);
    expect(icons.reduce((sum, { finishes }) => sum + finishes.length, 0)).toBe(counts.roundedVariants);
    expect(icons).toEqual(
      Array.from({ length: library.totalBase }, (_, i) => {
        const { name, category, aliases, hasFrost } = library.getRecord(i);
        const finishes = source.ICON_STYLES.map(({ k }) => source.toVariant(k));
        return { name, category, aliases, finishes: finishes.filter((finish) => finish !== "frost" || hasFrost) };
      }),
    );
  });
});

describe("tarball", () => {
  test("holds the published files and nothing else", () => {
    const expected = ["LICENSE", "README.md", "package.json", ...DIST_FILES.map((file) => `dist/${file}`)];
    expect(packed.files.map(({ path }) => path).sort()).toEqual(expected.sort());
  });

  test("carries the licence of the repo", async () => {
    expect(await Bun.file(join(PACKAGE, "LICENSE")).text()).toBe(await Bun.file(join(REPO, "LICENSE")).text());
  });

  test("installs nothing else", async () => {
    const manifest = await Bun.file(join(consumer, "node_modules/@oddy-ink/icons/package.json")).json();
    expect(manifest.dependencies).toBeUndefined();
    expect(await readdir(join(consumer, "node_modules/@oddy-ink"))).toEqual(["icons"]);
  });
});

describe("in a project outside the repo", () => {
  const DRAWINGS: Array<[name: string, options: RenderIconOptions]> = [
    ["wallet", { style: "duotone" }],
    ["wallet", { style: "filled", corner: "sharp", strokeWidth: 1.5, size: 32 }],
    ["wallet", { style: "frost" }],
  ];

  test("Node imports every entry and draws the same SVG as the source", async () => {
    await Bun.write(
      join(consumer, "draw.js"),
      `import { readFileSync } from "node:fs";
       import { createRequire } from "node:module";
       import * as main from "@oddy-ink/icons";
       import * as engine from "@oddy-ink/icons/engine";
       import metadata from "@oddy-ink/icons/icons.json" with { type: "json" };
       import manifest from "@oddy-ink/icons/package.json" with { type: "json" };
       const file = createRequire(import.meta.url).resolve("@oddy-ink/icons/icons.bin.gz");
       const library = await engine.parseIconDatasetBytes(readFileSync(file));
       const draw = ([name, options]) => engine.renderIconSvg(library.getRecord(library.nameToIndex.get(name)), options);
       console.log(JSON.stringify({
         file,
         main,
         engine: Object.keys(engine),
         counts: metadata.counts,
         versions: [metadata.version, manifest.version],
         drawings: ${JSON.stringify(DRAWINGS)}.map(draw),
       }));`,
    );
    const result = JSON.parse(await run(["node", "draw.js"], consumer));

    expect(result.engine.sort()).toEqual(PUBLIC_ENGINE);
    expect(Object.keys(source).sort()).toEqual(PUBLIC_ENGINE);
    expect(Object.keys(result.main).sort()).toEqual(["ICON_CATEGORIES", "ICON_COUNTS"]);
    expect(result.main.ICON_COUNTS).toEqual(result.counts);
    expect(result.main.ICON_CATEGORIES).toHaveLength(25);
    expect(result.main.ICON_CATEGORIES).not.toContain("All");
    expect(result.versions[0]).toBe(result.versions[1]);

    const library = await source.parseIconDatasetBytes(await Bun.file(result.file).bytes());
    const expected = DRAWINGS.map(([name, options]) =>
      source.renderIconSvg(library.getRecord(library.nameToIndex.get(name)!), options),
    );
    expect(result.drawings).toEqual(expected);
    expect(result.drawings[1]).toContain('stroke-linejoin="miter"');
    expect(result.drawings[2]).toContain("feGaussianBlur");
  });

  test("every README example for Node runs, and so does the Worker", async () => {
    const examples = await readmeBlocks("js");
    const vite = examples.filter((code) => code.includes(".gz?url"));
    const worker = examples.filter((code) => code.includes("export default"));
    const node = examples.filter((code) => !vite.includes(code) && !worker.includes(code));
    // The Vite example needs a bundler and a page, so it is only counted here.
    expect([vite.length, worker.length, node.length]).toEqual([1, 1, 7]);

    const outputs = await Promise.all(
      node.map(async (code, i) => {
        await Bun.write(join(consumer, `example-${i}.js`), code);
        return run(["node", `example-${i}.js`], consumer);
      }),
    );
    for (const [i, code] of node.entries()) {
      expect(outputs[i]!.trim()).not.toBe("");
      expect(outputs[i]).not.toContain("undefined");
      // `console.log(x); // value` says what is printed.
      const promised = [...code.matchAll(/^console\.log\(.*\); \/\/ (\S+)$/gm)].map(([, value]) => value!);
      if (promised.length > 0) expect(outputs[i]!.trim().split("\n")).toEqual(promised);
    }

    // Stands in for the bundler, which turns the data import into an ArrayBuffer.
    const bundled = worker[0]!.replace(
      'import data from "@oddy-ink/icons/icons.bin.gz";',
      `import { readFileSync } from "node:fs";
       const data = new Uint8Array(readFileSync(new URL(import.meta.resolve("@oddy-ink/icons/icons.bin.gz")))).buffer;`,
    );
    expect(bundled).not.toBe(worker[0]!);
    await Bun.write(join(consumer, "worker.js"), bundled);
    await Bun.write(
      join(consumer, "call-worker.js"),
      `import worker from "./worker.js";
       const get = (path) => worker.fetch(new Request("https://example.com" + path));
       const [found, missing] = [await get("/wallet"), await get("/no-such-icon")];
       console.log(found.status, missing.status, (await found.text()).slice(0, 4));`,
    );
    expect((await run(["node", "call-worker.js"], consumer)).trim()).toBe("200 404 <svg");
  });

  test("the README sample of icons.json is real", async () => {
    const metadata: IconLibraryMetadata = await Bun.file(join(DIST, "icons.json")).json();
    const [sample] = (await readmeBlocks("json")).map((code) => JSON.parse(code) as IconLibraryMetadata);
    expect(Object.keys(sample!)).toEqual(Object.keys(metadata));
    expect(sample!.counts).toEqual(metadata.counts);
    expect(metadata.categories).toContainEqual(sample!.categories[0]!);
    expect(metadata.icons).toContainEqual(sample!.icons[0]!);
  });

  test("the types work under bundler, node16 and nodenext", async () => {
    const [example] = await readmeBlocks("ts");
    await Bun.write(join(consumer, "example.ts"), example!);
    // Each `@ts-expect-error` fails the check if the line below it is accepted.
    await Bun.write(
      join(consumer, "consumer.ts"),
      `import { ICON_CATEGORIES, ICON_COUNTS } from "@oddy-ink/icons";
       import type { IconCategory, IconLibraryMetadata, IconName, IconVariant } from "@oddy-ink/icons";
       import { parseIconDatasetBytes, renderIconSvg, STROKE_WEIGHTS, toVariant } from "@oddy-ink/icons/engine";
       import type { IconRecord, RenderIconOptions } from "@oddy-ink/icons/engine";
       import data from "@oddy-ink/icons/icons.json" with { type: "json" };

       export const metadata = data as IconLibraryMetadata;
       export const finishes: IconVariant[] = metadata.icons[0]!.finishes;
       export const category: IconCategory = ICON_CATEGORIES[0]!;
       export const total: number = ICON_COUNTS.roundedVariants;
       export const weight: 1 | 1.25 | 1.5 | 1.75 = STROKE_WEIGHTS[0];
       export const finish: IconVariant = toVariant("duostroke");

       export const good: IconName = "wallet";
       // @ts-expect-error not an icon
       export const bad: IconName = "walet";
       // @ts-expect-error a filter label, not a category
       export const all: IconCategory = "All";
       // @ts-expect-error names are literals, not any string
       export const wide: IconName = String("wallet");
       // @ts-expect-error not a finish
       export const options: RenderIconOptions = { style: "outlined" };

       export function pick(name: IconName): "wallet" | "other" {
         return name === "wallet" ? name : "other";
       }
       export async function draw(bytes: Uint8Array): Promise<string> {
         const library = await parseIconDatasetBytes(bytes);
         const icon: IconRecord = library.getRecord(0);
         return renderIconSvg(icon, { style: "duo-stroke", corner: "sharp" });
       }`,
    );
    const settings = [
      { module: "esnext", moduleResolution: "bundler" },
      { module: "node18", moduleResolution: "node16" },
      { module: "nodenext", moduleResolution: "nodenext" },
    ];
    await Promise.all(
      settings.map(async (setting) => {
        const config = `tsconfig.${setting.moduleResolution}.json`;
        const compilerOptions = {
          ...setting,
          target: "es2022",
          lib: ["es2022", "dom"],
          types: [],
          strict: true,
          noEmit: true,
          resolveJsonModule: true,
          skipLibCheck: false, // also checks the published .d.ts files
        };
        const files = ["example.ts", "consumer.ts"];
        await Bun.write(join(consumer, config), JSON.stringify({ compilerOptions, files }));
        await run(["node", TSC, "-p", config], consumer);
      }),
    );
  });
});
