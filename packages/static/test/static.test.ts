/**
 * Checks the package as a user gets it: the files the build writes, what the
 * tarball holds and the examples in the README. Needs the build to have run,
 * plus Node and npm. No network.
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { cp, mkdir, mkdtemp, realpath, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { ICON_STYLES, parseIconDatasetBytes, renderIconSvg, toVariant } from "@oddy-ink/icons/engine";
import type { IconVariant } from "@oddy-ink/icons";

setDefaultTimeout(60_000);

const PACKAGE = resolve(import.meta.dir, "..");
const REPO = resolve(PACKAGE, "../..");
const DIST = join(PACKAGE, "dist");
const fromIcons = (file: string): string => Bun.fileURLToPath(import.meta.resolve(`@oddy-ink/icons/${file}`));

const COUNTS: Record<IconVariant, number> = {
  outline: 7712,
  filled: 7712,
  duotone: 7712,
  "duo-stroke": 7712,
  frost: 1800,
};
const TOTAL = 32648;
const FROST_COLOURS = ["#0B5CFF", "#B3CBFF", "#fff", "currentColor", "none"];

let temp = "";
/** Path inside `dist/svg`, such as `outline/wallet.svg`, to file content. */
const files = new Map<string, string>();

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

/** Every file below `dir`, sorted. */
function list(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1))
    .sort();
}

function hashes(dir: string): string[] {
  return list(dir).map(
    (file) => `${file} ${new Bun.CryptoHasher("sha256").update(readFileSync(join(dir, file))).digest("hex")}`,
  );
}

const TAG = /<(\/?)([A-Za-z][\w:-]*)((?: [\w:-]+="[^"<>&]*")*)(\/?)>/y;

/**
 * What is wrong with one file, or nothing. The engine writes a small part of XML
 * (tags and quoted attributes, no text, comments or entities), and anything
 * outside that part is reported.
 */
function problems(svg: string, lineFinish: boolean): string[] {
  const found: string[] = [];
  const open: string[] = [];
  const ids = new Set<string>();
  const refs = new Set<string>();
  const source = svg.trimEnd();
  let roots = 0;

  TAG.lastIndex = 0;
  while (TAG.lastIndex < source.length) {
    const at = TAG.lastIndex;
    const match = TAG.exec(source);
    if (!match) return [`not a tag at ${at}`];
    const [, closing, name, attributes, selfClosing] = match as unknown as string[];
    if (closing) {
      if (attributes || selfClosing || open.pop() !== name) found.push(`unbalanced </${name}>`);
      continue;
    }
    if (open.length === 0) roots++;
    const seen = new Set<string>();
    for (const [, key, value] of attributes!.matchAll(/ ([\w:-]+)="([^"]*)"/g)) {
      if (seen.has(key!)) found.push(`attribute ${key} twice on <${name}>`);
      seen.add(key!);
      if (key === "id") {
        if (ids.has(value!)) found.push(`id ${value} twice`);
        ids.add(value!);
      }
      for (const [, ref] of value!.matchAll(/url\(#([^)]*)\)/g)) refs.add(ref!);
      // Line finishes can be recoloured with a CSS mask only if nothing visible has a colour of
      // its own. Black and white are fine inside a mask, where they say what to cut.
      const paint = key === "fill" || key === "stroke";
      if (lineFinish && paint && !open.includes("mask") && !["none", "currentColor"].includes(value!)) {
        found.push(`visible ${key}="${value}"`);
      }
      if (!lineFinish && paint && !FROST_COLOURS.includes(value!)) found.push(`unexpected ${key}="${value}"`);
    }
    if (!selfClosing) open.push(name!);
  }
  if (open.length > 0) found.push(`unclosed <${open.join("><")}>`);
  if (roots !== 1 || !source.startsWith('<svg xmlns="http://www.w3.org/2000/svg" ')) found.push("not one <svg> root");
  for (const ref of refs) if (!ids.has(ref)) found.push(`url(#${ref}) points nowhere`);
  return found;
}

async function readmeBlocks(language: string): Promise<string[]> {
  const readme = await Bun.file(join(PACKAGE, "README.md")).text();
  return [...readme.matchAll(/^```(\w+)\n([\s\S]*?)^```$/gm)]
    .filter(([, name]) => name === language)
    .map(([, , code]) => code!);
}

beforeAll(async () => {
  if (!existsSync(join(DIST, "icons.json"))) throw new Error("Nothing is built. Run `bun run build` first.");
  temp = await realpath(await mkdtemp(join(tmpdir(), "oddy-static-")));
  const svg = join(DIST, "svg");
  for (const file of list(svg)) files.set(file, readFileSync(join(svg, file), "utf8"));
});

afterAll(async () => {
  if (temp) await rm(temp, { recursive: true, force: true });
});

describe("build output", () => {
  test("has one file for every Rounded variant and nothing else", () => {
    const counts: Record<string, number> = {};
    for (const file of files.keys()) {
      expect(file).toMatch(/^[a-z-]+\/[a-z0-9-]+\.svg$/);
      const finish = file.split("/")[0]!;
      counts[finish] = (counts[finish] ?? 0) + 1;
    }
    expect(counts).toEqual(COUNTS);
    expect(files.size).toBe(TOTAL);
    expect(readdirSync(DIST).sort()).toEqual(["icons.json", "svg"]);
  });

  test("every file is exactly what the engine draws, plus a newline", async () => {
    const library = await parseIconDatasetBytes(await Bun.file(fromIcons("icons.bin.gz")).bytes());
    const wrong: string[] = [];
    let expected = 0;
    for (let index = 0; index < library.totalBase; index++) {
      const icon = library.getRecord(index);
      for (const { k: style } of ICON_STYLES) {
        if (style === "frost" && !icon.hasFrost) continue;
        const file = `${toVariant(style)}/${icon.name}.svg`;
        const svg = renderIconSvg(icon, { style, size: 24, strokeWidth: 1.25, forExport: true });
        if (files.get(file) !== `${svg}\n`) wrong.push(file);
        expected++;
      }
    }
    expect(wrong.slice(0, 10)).toEqual([]);
    expect(expected).toBe(files.size);
  });

  test("every file is well-formed, self-contained and coloured as documented", () => {
    const wrong: string[] = [];
    for (const [file, svg] of files) {
      const found = problems(svg, !file.startsWith("frost/"));
      if (svg.includes('class="gi"') || svg.includes("aria-hidden")) found.push("page-only attribute");
      if (found.length > 0) wrong.push(`${file}: ${found.join(", ")}`);
    }
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  test("no two files share an id", () => {
    const ids = [...files.values()].flatMap((svg) => [...svg.matchAll(/ id="([^"]*)"/g)].map(([, id]) => id));
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("the file check catches broken files", () => {
    const root = (inner: string) => `<svg xmlns="http://www.w3.org/2000/svg" fill="none">${inner}</svg>\n`;
    expect(problems(root("<g></g>"), true)).toEqual([]);
    for (const inner of ["<g>", "</g>", 'text', '<g a="1" a="2"/>', '<g id="a"/><g id="a"/>', '<g mask="url(#no)"/>']) {
      expect([inner, problems(root(inner), true).length > 0]).toEqual([inner, true]);
    }
    expect(problems(root('<path fill="#fff"/>'), true)).toHaveLength(1);
  });

  test("icons.json is the one from @oddy-ink/icons", async () => {
    expect(await Bun.file(join(DIST, "icons.json")).text()).toBe(await Bun.file(fromIcons("icons.json")).text());
  });

  // Building in a copy leaves `dist/` alone and shows that no path of this checkout ends up in a file.
  test("a second build in another folder gives the same bytes", async () => {
    const copy = join(temp, "repo");
    for (const path of ["packages/static/package.json", "packages/static/scripts"]) {
      await cp(join(REPO, path), join(copy, path), { recursive: true });
    }
    for (const path of ["node_modules", "packages/static/node_modules"]) {
      if (existsSync(join(REPO, path))) await symlink(join(REPO, path), join(copy, path));
    }
    await run([process.execPath, "run", "build"], join(copy, "packages/static"));
    expect(hashes(join(copy, "packages/static/dist"))).toEqual(hashes(DIST));
  });
});

describe("package", () => {
  test("the tarball holds the published files and nothing else", async () => {
    const [packed] = JSON.parse(await run(["npm", "pack", "--dry-run", "--json", "--ignore-scripts"], PACKAGE));
    const paths: string[] = packed.files.map(({ path }: { path: string }) => path);
    const expected = ["LICENSE", "README.md", "package.json", "dist/icons.json"];
    for (const file of files.keys()) expected.push(`dist/svg/${file}`);
    expect(paths.sort()).toEqual(expected.sort());
    console.log(`tarball: ${packed.entryCount} files, ${packed.size} bytes packed, ${packed.unpackedSize} unpacked`);
  });

  test("has no runtime dependencies and carries the licence of the repo", async () => {
    const manifest = await Bun.file(join(PACKAGE, "package.json")).json();
    expect(manifest.dependencies).toBeUndefined();
    expect(manifest.peerDependencies).toBeUndefined();
    expect(await Bun.file(join(PACKAGE, "LICENSE")).text()).toBe(await Bun.file(join(REPO, "LICENSE")).text());
  });
});

describe("README", () => {
  test("only names files that exist", async () => {
    const readme = await Bun.file(join(PACKAGE, "README.md")).text();
    const named = [...readme.matchAll(/(?:svg|icons)\/((?:outline|filled|duotone|duo-stroke|frost)\/[a-z0-9-]+\.svg)/g)];
    expect(named.length).toBeGreaterThan(0);
    expect(named.map(([, file]) => file!).filter((file) => !files.has(file))).toEqual([]);
  });

  test("the Node example runs against the package exports", async () => {
    const consumer = join(temp, "consumer");
    await mkdir(join(consumer, "node_modules/@oddy-ink"), { recursive: true });
    await symlink(PACKAGE, join(consumer, "node_modules/@oddy-ink/static"));
    const examples = (await readmeBlocks("js")).filter((code) => code.includes('from "node:'));
    expect(examples).toHaveLength(1);
    await Bun.write(join(consumer, "example.mjs"), examples[0]!);
    const output = (await run(["node", "example.mjs"], consumer)).trim().split("\n");
    const promised = [...examples[0]!.matchAll(/^console\.log\(.*\); \/\/ (\S+)$/gm)].map(([, value]) => value!);
    expect(promised.length).toBeGreaterThan(0);
    expect(output).toEqual(promised);
  });
});
