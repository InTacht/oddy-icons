/**
 * Checks the package as a user gets it: what the build writes, what the tarball
 * holds, and that projects outside this repo, one on React 19 and one on React
 * 18, can install it, import it, render, hydrate, bundle and typecheck with it.
 * Needs the build to have run, plus Node and npm. No network: React and the
 * other packages the projects need are copied from this repo's `node_modules`.
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readdir, realpath, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { Card, Icon24Hours, MapIcon, Wallet } from "../dist/index.js";
import { Engine } from "../dist/icons/engine.js";
import { idStartOf, readSvg, splitSvgs } from "./helpers";

setDefaultTimeout(180_000);

const PACKAGE = resolve(import.meta.dir, "..");
const REPO = resolve(PACKAGE, "../..");
const DIST = join(PACKAGE, "dist");
const MODULES = join(PACKAGE, "node_modules");
const TSC = join(REPO, "node_modules/typescript/bin/tsc");
const TOP_FILES = ["icons", "index.d.ts", "index.js", "runtime.client.js", "runtime.rsc.js", "types.d.ts"];

/** The two projects: what each one calls `react`, `react-dom` and `@types/react`. */
const PROJECTS = {
  react19: { react: "react", "react-dom": "react-dom", "@types/react": "@types/react" },
  react18: { react: "react-18", "react-dom": "react-dom-18", "@types/react": "types-react-18" },
} as const;
type Project = keyof typeof PROJECTS;
const PROJECT_NAMES = Object.keys(PROJECTS) as Project[];

let temp = "";
let packed: { filename: string; size: number; unpackedSize: number; files: Array<{ path: string }> };

/** Runs a command and returns its output. Throws with everything it printed when it fails. */
async function run(command: string[], cwd: string, env: Record<string, string> = {}): Promise<string> {
  const child = Bun.spawn(command, {
    cwd,
    env: { ...process.env, npm_config_cache: join(temp, "npm-cache"), npm_config_update_notifier: "false", ...env },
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

/** Finds where an installed package keeps one of its dependencies. */
function dependencyFolder(from: string, name: string): string {
  for (let folder = from; folder !== dirname(folder); folder = dirname(folder)) {
    const inside = join(folder, "node_modules", name);
    if (existsSync(inside)) return inside;
    if (basename(folder) === "node_modules" && existsSync(join(folder, name))) return join(folder, name);
  }
  throw new Error(`Cannot find ${name}, a dependency of ${from}`);
}

/** Copies an installed package and everything it depends on into a project's `node_modules`. */
async function copyPackage(from: string, name: string, project: string): Promise<void> {
  const target = join(project, "node_modules", name);
  if (existsSync(target)) return;
  const source = await realpath(from);
  await cp(source, target, { recursive: true, dereference: true });
  const manifest = await Bun.file(join(source, "package.json")).json();
  for (const dependency of Object.keys(manifest.dependencies ?? {})) {
    await copyPackage(dependencyFolder(source, dependency), dependency, project);
  }
}

/** One hash for every file under a folder. */
async function hashFolder(folder: string): Promise<string> {
  const files = (await readdir(folder, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
  const hash = new Bun.CryptoHasher("sha256");
  for (const file of files) {
    hash.update(file.slice(folder.length));
    hash.update(await Bun.file(file).bytes());
  }
  return `${files.length} files ${hash.digest("hex")}`;
}

/** Code blocks of the README in one language. */
async function readmeBlocks(language: string): Promise<string[]> {
  const readme = await Bun.file(join(PACKAGE, "README.md")).text();
  return [...readme.matchAll(/^```(\w+)\n([\s\S]*?)^```$/gm)]
    .filter(([, name]) => name === language)
    .map(([, , code]) => code!);
}

const toJs = (tsx: string): string =>
  ts.transpileModule(tsx, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;

beforeAll(async () => {
  if (!existsSync(join(DIST, "index.js"))) throw new Error("Nothing is built. Run `bun run build` first.");
  temp = await realpath(await mkdtemp(join(tmpdir(), "oddy-react-")));
  [packed] = JSON.parse(await run(["npm", "pack", "--json", "--ignore-scripts", "--pack-destination", temp], PACKAGE));

  await Promise.all(
    PROJECT_NAMES.map(async (name) => {
      const project = join(temp, name);
      await mkdir(project);
      await Bun.write(join(project, "package.json"), '{ "name": "consumer", "private": true, "type": "module" }');
      // React is a peer dependency. npm is told not to fetch it, and it is copied in below.
      const install = ["npm", "install", "--offline", "--no-audit", "--no-fund", "--legacy-peer-deps"];
      await run([...install, join(temp, packed.filename)], project);
      for (const [as, installed] of Object.entries(PROJECTS[name])) {
        await copyPackage(join(MODULES, installed), as, project);
      }
      await copyPackage(join(MODULES, "@happy-dom/global-registrator"), "@happy-dom/global-registrator", project);
    }),
  );
});

afterAll(async () => {
  if (temp) await rm(temp, { recursive: true, force: true });
});

describe("build output", () => {
  test("has one module and one types file per icon, the index, the two runtimes and the types", async () => {
    expect((await readdir(DIST)).sort()).toEqual(TOP_FILES);
    const iconFiles = await readdir(join(DIST, "icons"));
    expect(iconFiles).toHaveLength(2 * 7712);
    const names = new Set(iconFiles.filter((file) => file.endsWith(".js")).map((file) => file.slice(0, -3)));
    expect(names.size).toBe(7712);
    for (const name of names) {
      if (!iconFiles.includes(`${name}.d.ts`)) throw new Error(`${name}.js has no ${name}.d.ts`);
    }
  });

  test("an icon module is small, holds its artwork as data and imports only the runtime", async () => {
    const text = await Bun.file(join(DIST, "icons/wallet.js")).text();
    expect(text).toStartWith(`import{createIcon as i}from"#runtime";export const Wallet=/*#__PURE__*/i('wallet',{`);
    expect(text).toEndWith("export{Wallet as WalletIcon,Wallet as default};\n");
    // The original layers as path lists, and the updated layers by their roles.
    expect(text).toContain("Rc:[]");
    expect(text).toContain(`K:'<path d="M22 11L18.5 11A2.5 2.5 0 0 0 18.5 16L22 16"/>'`);
    expect(text).toContain("cb:[0]");
    expect(text).not.toContain("<svg");
    expect(text).not.toContain("<mask");
    expect(text.length).toBeLessThan(1200);
    expect(await Bun.file(join(DIST, "icons/wallet.d.ts")).text()).toBe(
      'import type { OddyIcon } from "../types.js";\n' +
        "/** The `wallet` icon: outline, filled, duotone, duo-stroke, frost. */\n" +
        "export declare const Wallet: OddyIcon<true>;\n" +
        "export { Wallet as WalletIcon, Wallet as default };\n",
    );
    expect(await Bun.file(join(DIST, "icons/24-hours.d.ts")).text()).toContain("export { Icon24Hours as default };");
  });

  test("the runtimes stand alone apart from React, and only the client one uses hooks", async () => {
    const [client, server] = await Promise.all(
      ["runtime.client.js", "runtime.rsc.js"].map((file) => Bun.file(join(DIST, file)).text()),
    );
    for (const text of [client, server]) {
      const imported = ts.preProcessFile(text, true, true).importedFiles.map(({ fileName }) => fileName);
      expect([...new Set(imported)]).toEqual(["react"]);
      // Left for the app's bundler, so the warnings are dropped from production builds.
      expect(text).toContain('process.env.NODE_ENV!=="production"');
      expect(text.length).toBeLessThan(26_000);
      expect(Bun.gzipSync(Buffer.from(text), { level: 9 }).byteLength).toBeLessThan(10_500);
    }
    expect(client).toContain("useId");
    expect(server).not.toMatch(/\buse[A-Z]\w*\(/);
    expect(server).not.toContain("useId");
    expect(server).toContain("Math.random()");
    expect(client).not.toContain("Math.random()");
  });

  test("the index lists every icon once, by both names, in the js and the types", async () => {
    const js = (await Bun.file(join(DIST, "index.js")).text()).trimEnd().split("\n");
    const types = (await Bun.file(join(DIST, "index.d.ts")).text()).trimEnd().split("\n");
    expect(js).toHaveLength(7712);
    expect(types).toHaveLength(7712 + 2);
    expect(js[0]).toBe('export{Wallet,WalletIcon}from"./icons/wallet.js";');
    expect(types).toContain("export declare const Wallet: OddyIcon<true>, WalletIcon: OddyIcon<true>;");
    expect(types).toContain("export declare const Card: OddyIcon<false>, CardIcon: OddyIcon<false>;");
    expect(types).toContain("export declare const Icon24Hours: OddyIcon<false>;");
    const typed = types.flatMap((line) => [...line.matchAll(/(\w+): OddyIcon</g)].map(([, name]) => name!));
    const exported = js.flatMap((line) => /^export\{([\w,]+)\}from"\.\/icons\/[a-z0-9-]+\.js";$/.exec(line)![1]!.split(","));
    expect(exported).toHaveLength(2 * 7712 - 4);
    expect(typed).toEqual(exported);
  });

  // Building in a copy leaves `dist/` alone, and shows that no path of this
  // checkout and nothing that changes between runs ends up in a file.
  test("a second build in another folder gives the same bytes", async () => {
    const copy = join(temp, "repo/packages/react");
    for (const path of ["package.json", "scripts", "src", "tsconfig.json"]) {
      await cp(join(PACKAGE, path), join(copy, path), { recursive: true });
    }
    await symlink(join(REPO, "node_modules"), join(temp, "repo/node_modules"));
    await symlink(MODULES, join(copy, "node_modules"));
    await run([process.execPath, "run", "build"], copy);
    expect(await hashFolder(join(copy, "dist"))).toBe(await hashFolder(DIST));
  });
});

describe("tarball", () => {
  test("holds the published files and nothing else", () => {
    const paths = packed.files.map(({ path }) => path);
    const outsideIcons = paths.filter((path) => !path.startsWith("dist/icons/")).sort();
    const top = TOP_FILES.filter((file) => file !== "icons").map((file) => `dist/${file}`);
    expect(outsideIcons).toEqual(["LICENSE", "README.md", "package.json", ...top].sort());
    expect(paths).toHaveLength(2 * 7712 + 8);
    expect(packed.size).toBeLessThan(2_500_000);
    expect(packed.unpackedSize).toBeLessThan(10_000_000);
  });

  test("carries the licence of the repo", async () => {
    expect(await Bun.file(join(PACKAGE, "LICENSE")).text()).toBe(await Bun.file(join(REPO, "LICENSE")).text());
  });

  test("depends on nothing but React, as a peer", async () => {
    const manifest = await Bun.file(join(temp, "react19/node_modules/@oddy-ink/react/package.json")).json();
    expect(manifest.dependencies).toBeUndefined();
    expect(manifest.peerDependencies).toEqual({ react: "^18.0.0 || ^19.0.0" });
    expect(manifest.sideEffects).toBe(false);
    expect(manifest.type).toBe("module");
    expect(manifest.imports).toEqual({
      "#runtime": { "react-server": "./dist/runtime.rsc.js", default: "./dist/runtime.client.js" },
    });
    // Order matters: `./package.json` has to come before the pattern that takes every other address.
    expect(Object.keys(manifest.exports)).toEqual([".", "./package.json", "./*"]);
    expect(manifest.exports["./*"]).toEqual({ types: "./dist/icons/*.d.ts", default: "./dist/icons/*.js" });
    expect(Object.keys(manifest.exports["."])).toEqual(["types", "default"]);
    const icons = await Bun.file(join(REPO, "packages/icons/package.json")).json();
    expect(manifest.repository).toEqual({ ...icons.repository, directory: "packages/react" });
    expect([manifest.homepage, manifest.bugs, manifest.license]).toEqual([icons.homepage, icons.bugs, icons.license]);
    // npm installed the tarball alone. Everything else in the project was copied in by this test.
    const lock = await Bun.file(join(temp, "react19/package-lock.json")).json();
    expect(Object.keys(lock.packages).sort()).toEqual(["", "node_modules/@oddy-ink/react"]);
  });
});

describe.each(PROJECT_NAMES)("in a project outside the repo, on %s", (name) => {
  const project = () => join(temp, name);
  const major = name === "react19" ? "19" : "18";

  test("Node imports both addresses, renders on the server and hydrates with no warnings", async () => {
    await Bun.write(
      join(project(), "check.js"),
      `import { GlobalRegistrator } from "@happy-dom/global-registrator";
       import * as React from "react";
       import { renderToStaticMarkup, renderToString } from "react-dom/server";
       import * as main from "@oddy-ink/react";
       import WalletDefault, { Wallet, WalletIcon } from "@oddy-ink/react/wallet";
       import Hours, { Icon24Hours } from "@oddy-ink/react/24-hours";
       import { Engine } from "@oddy-ink/react/engine";
       import manifest from "@oddy-ink/react/package.json" with { type: "json" };

       const h = React.createElement;
       const errors = [];
       console.error = (...parts) => errors.push(parts.map(String).join(" "));

       const drawings = renderToStaticMarkup(h("div", null,
         h(main.Wallet, { variant: "filled" }),
         h(Wallet, { variant: "duotone", corner: "sharp", strokeWidth: 1.5, size: 32 }),
         h(main.MapIcon, { variant: "frost", title: "Map" }),
         h(Hours, { variant: "duo-stroke" }),
         h(Engine, { color: "#2563EB" }),
         h(main.Card, { variant: "frost" })));

       const Page = () => h("main", null, ["outline", "filled", "duotone", "duo-stroke", "frost"].map((variant) =>
         h("p", { key: variant },
           h(Wallet, { variant }),
           h("span", { style: { display: "none" } }, h(Wallet, { variant })),
           h(main.Coins, { variant, corner: "sharp", title: "Coins" }))));
       const server = renderToString(h(Page));

       GlobalRegistrator.register();
       globalThis.IS_REACT_ACT_ENVIRONMENT = true;
       const { createRoot, hydrateRoot } = await import("react-dom/client");
       const container = document.createElement("div");
       document.body.append(container);
       container.innerHTML = server;
       const before = container.innerHTML;
       const recovered = [];
       await React.act(async () => { hydrateRoot(container, h(Page), { onRecoverableError: (error) => recovered.push(String(error)) }); });
       const ids = [...container.querySelectorAll("[id]")].map((element) => element.id);

       const other = document.createElement("div");
       const ref = React.createRef();
       const root = createRoot(other);
       await React.act(async () => root.render(h(main.Wallet, { ref, variant: "filled" })));
       const refTag = ref.current && ref.current.tagName.toLowerCase();
       const refIsElement = ref.current === other.querySelector("svg");

       console.log(JSON.stringify({
         react: React.version,
         version: manifest.version,
         exports: Object.keys(main).length,
         same: [WalletDefault === main.Wallet, Wallet === main.Wallet, WalletIcon === main.Wallet, Hours === main.Icon24Hours, Icon24Hours === Hours, Engine === main.Engine, main.MapIcon === main.Map],
         statics: [main.Wallet.hasFrost, main.Card.hasFrost, main.Wallet.iconName, Hours.iconName],
         drawings, errors, recovered,
         hydratedUnchanged: container.innerHTML === before,
         svgs: container.querySelectorAll("svg").length,
         ids: ids.length, uniqueIds: new Set(ids).size,
         refTag, refIsElement,
       }));
       await GlobalRegistrator.unregister();`,
    );
    const result = JSON.parse(await run(["node", "check.js"], project(), { NODE_ENV: "development" }));

    expect(result.react).toStartWith(`${major}.`);
    expect(result.version).toBe((await Bun.file(new URL("../package.json", import.meta.url)).json()).version);
    expect(result.exports).toBe(2 * 7712 - 4);
    expect(result.same).toEqual([true, true, true, true, true, true, true]);
    expect(result.statics).toEqual([true, false, "wallet", "24-hours"]);
    expect(result.errors).toEqual([]);
    expect(result.recovered).toEqual([]);
    expect(result.hydratedUnchanged).toBe(true);
    expect(result.svgs).toBe(15);
    expect(result.ids).toBeGreaterThan(30);
    expect(result.uniqueIds).toBe(result.ids);
    expect([result.refTag, result.refIsElement]).toEqual(["svg", true]);

    // The installed package on this React draws what the build draws on the React of this repo.
    const here = renderToStaticMarkup(
      createElement(
        "div",
        null,
        createElement(Wallet, { variant: "filled" }),
        createElement(Wallet, { variant: "duotone", corner: "sharp", strokeWidth: 1.5, size: 32 }),
        createElement(MapIcon, { variant: "frost", title: "Map" }),
        createElement(Icon24Hours, { variant: "duo-stroke" }),
        createElement(Engine, { color: "#2563EB" }),
        createElement(Card, { variant: "frost" }),
      ),
    );
    const theirs = splitSvgs(result.drawings);
    const mine = splitSvgs(here);
    expect(theirs).toHaveLength(6);
    for (const [k, svg] of theirs.entries()) {
      const there = readSvg(svg, idStartOf(svg));
      const local = readSvg(mine[k]!, idStartOf(mine[k]!));
      expect(there.body).toBe(local.body);
      const { "aria-labelledby": label, ...root } = there.root;
      const { "aria-labelledby": localLabel, ...localRoot } = local.root;
      expect(root).toEqual(localRoot);
      expect(label === undefined).toBe(localLabel === undefined);
      for (const id of there.ids) expect(id).toMatch(/^[A-Za-z][\w-]*$/);
    }
  });

  test("every README example renders with no warnings", async () => {
    const examples = await readmeBlocks("tsx");
    expect(examples).toHaveLength(12);
    await Promise.all(examples.map((code, k) => Bun.write(join(project(), `example-${k}.js`), toJs(code))));
    await Bun.write(
      join(project(), "examples.js"),
      `import { createElement } from "react";
       import { renderToStaticMarkup } from "react-dom/server";
       const errors = [];
       console.error = (...parts) => errors.push(parts.map(String).join(" "));
       const pages = [];
       for (let k = 0; k < ${examples.length}; k++) {
         const { default: Example } = await import("./example-" + k + ".js");
         pages.push(renderToStaticMarkup(createElement(Example)));
       }
       console.log(JSON.stringify({ errors, pages }));`,
    );
    const { errors, pages } = JSON.parse(await run(["node", "examples.js"], project(), { NODE_ENV: "development" }));
    expect(errors).toEqual([]);
    expect(pages).toHaveLength(examples.length);
    for (const page of pages) expect(page).toContain("<svg ");
    // What the README says about its own examples.
    expect(pages[0]).toContain('stroke-linejoin="miter"');
    expect(pages[2]).toContain("Pune");
    expect(pages[5]).toContain("true false");
    expect(pages[5]).toContain("feGaussianBlur");
    expect(pages[7].match(/#00A650|#8AD6AF|#663DEC|#CBBCFF|#0B5CFF|#B3CBFF/g)!.length).toBeGreaterThan(8);
    expect(pages[8]).toContain('width="1em"');
    expect(pages[8]).toContain('width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="0.75"');
    expect(pages[9]).toContain(">Open wallet</title>");
    expect(pages[9]).toContain('role="img" aria-label="Wallet balance"');
  });

  test("the types work under bundler and nodenext, and so do the README examples", async () => {
    const examples = await readmeBlocks("tsx");
    await Promise.all(examples.map((code, k) => Bun.write(join(project(), `example-${k}.tsx`), code)));
    // Each `@ts-expect-error` fails the check if the line below it is accepted.
    await Bun.write(
      join(project(), "consumer.tsx"),
      `import { createRef, type ComponentProps } from "react";
       import { BadgeAppIcon, Card, Icon24Hours, Icon3dPrinter, IconKeylineGrid, MapIcon, Wallet, WalletIcon } from "@oddy-ink/react";
       import type { IconCorner, IconVariant, OddyIcon, OddyIconProps } from "@oddy-ink/react";
       import { Wallet as WalletAlone, WalletIcon as WalletIconAlone } from "@oddy-ink/react/wallet";
       import WalletDefault from "@oddy-ink/react/wallet";
       import Hours, { Icon24Hours as HoursNamed } from "@oddy-ink/react/24-hours";
       import { Engine } from "@oddy-ink/react/engine";
       import manifest from "@oddy-ink/react/package.json" with { type: "json" };
       // @ts-expect-error no icon has this name
       import { Walet } from "@oddy-ink/react";
       // @ts-expect-error nothing is called IconIcon
       import { BadgeAppIconIcon } from "@oddy-ink/react";
       // @ts-expect-error a per-icon module has only its own icon
       import { Card as Misplaced } from "@oddy-ink/react/wallet";
       // @ts-expect-error the runtime is not part of the package
       import { createIcon } from "@oddy-ink/react/runtime.client";

       export const unused = [Walet, BadgeAppIconIcon, Misplaced, createIcon, manifest.version];
       export const ref = createRef<SVGSVGElement>();
       export const variant: IconVariant = "duo-stroke";
       export const corner: IconCorner = "sharp";
       export const yes: true = Wallet.hasFrost;
       export const no: false = Card.hasFrost;
       // @ts-expect-error Card has no Frost
       export const wrong: true = Card.hasFrost;
       export const name: string = Wallet.iconName;
       export const anyIcon: OddyIcon = Card;
       export const frostIcon: OddyIcon<true> = Wallet;
       // @ts-expect-error not an icon with Frost
       export const notFrost: OddyIcon<true> = Card;
       export const same: Array<typeof Wallet> = [WalletIcon, WalletAlone, WalletIconAlone, WalletDefault];
       export const hours: typeof Icon24Hours = Hours;
       export const others = [HoursNamed, Icon3dPrinter, IconKeylineGrid, BadgeAppIcon, Engine];
       export const props: OddyIconProps = { variant, corner, size: "1em", color: "red", strokeWidth: 1.5, absoluteStrokeWidth: true, plate: "#000", face: "#fff", title: "x", className: "y", onClick: () => {} };
       export const fromComponent: ComponentProps<typeof Wallet>["variant"] = "frost";

       export const good = (
         <>
           <Wallet />
           <Wallet variant="duotone" corner="sharp" />
           <MapIcon />
           <Wallet ref={ref} variant="frost" size={32} plate="#663DEC" face="#CBBCFF" title="Pay" aria-label="Pay" data-x="1" />
           <WalletDefault {...props} />
           <Hours size="2rem" style={{ color: "red" }} id="hours" />
         </>
       );
       // @ts-expect-error not a finish
       export const badVariant = <Wallet variant="outlined" />;
       // @ts-expect-error not a corner style
       export const badCorner = <Wallet corner="square" />;
       // @ts-expect-error a number, not text
       export const badWidth = <Wallet strokeWidth="2" />;
       // @ts-expect-error not a prop
       export const badProp = <Wallet weight={2} />;
       // @ts-expect-error the drawing is the only content
       export const badChild = <Wallet>text</Wallet>;
       // @ts-expect-error the ref is to an svg element
       export const badRef = <Wallet ref={createRef<HTMLDivElement>()} />;`,
    );
    const settings = [
      { module: "esnext", moduleResolution: "bundler" },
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
          jsx: "react-jsx",
          strict: true,
          noEmit: true,
          resolveJsonModule: true,
          skipLibCheck: false, // also checks the published .d.ts files
        };
        const files = ["consumer.tsx", ...examples.map((_, k) => `example-${k}.tsx`)];
        await Bun.write(join(project(), config), JSON.stringify({ compilerOptions, files }));
        await run(["node", TSC, "-p", config], project());
      }),
    );
  });
});

describe("in a project outside the repo", () => {
  const project = () => join(temp, "react19");
  const TEN = ["Calendar", "Camera", "Gift", "Home", "LockIcon", "MapIcon", "Search", "Trash", "Umbrella", "Wallet"];

  async function bundle(entry: string, conditions: string[] = []): Promise<string> {
    const result = await Bun.build({
      entrypoints: [join(project(), entry)],
      target: "browser",
      format: "esm",
      minify: true,
      conditions,
      external: ["react", "react-dom"],
      define: { "process.env.NODE_ENV": '"production"' },
    });
    if (!result.success) throw new AggregateError(result.logs, "Bundling failed");
    expect(result.outputs).toHaveLength(1);
    return result.outputs[0]!.text();
  }

  test("a bundle holds only the icons it imports, from either address", async () => {
    await Bun.write(
      join(project(), "ten-main.js"),
      `import { ${TEN.join(", ")} } from "@oddy-ink/react";\nexport const used = [${TEN.join(", ")}];\n`,
    );
    const files = ["calendar", "camera", "gift", "home", "lock", "map", "search", "trash", "umbrella", "wallet"];
    await Bun.write(
      join(project(), "ten-paths.js"),
      files.map((file, k) => `import I${k} from "@oddy-ink/react/${file}";`).join("\n") +
        `\nexport const used = [${files.map((_, k) => `I${k}`).join(", ")}];\n`,
    );
    await Bun.write(join(project(), "none.js"), `import { Wallet } from "@oddy-ink/react";\nexport const used = [];\n`);

    const [main, paths, none] = await Promise.all([bundle("ten-main.js"), bundle("ten-paths.js"), bundle("none.js")]);
    for (const text of [main, paths]) {
      // One call of the runtime per icon: the icon's name, then its layers.
      const made = [...text.matchAll(/\(['"]([a-z0-9-]+)['"],\{(?:[A-Za-z]+:\[|\})/g)].map(([, icon]) => icon).sort();
      expect(made).toEqual(files);
      expect(text.length).toBeLessThan(34_000);
      expect(Bun.gzipSync(Buffer.from(text), { level: 9 }).byteLength).toBeLessThan(13_000);
      // Development warnings are gone from a production bundle.
      expect(text).not.toContain("unknown variant");
    }
    expect(Math.abs(main.length - paths.length)).toBeLessThan(200);
    // An import that is not used leaves nothing behind, the runtime included.
    expect(none.length).toBeLessThan(200);
  });

  test("the react-server condition picks the Server Component runtime", async () => {
    await Bun.write(join(project(), "one.js"), `export { Wallet } from "@oddy-ink/react";\n`);
    const [client, server] = await Promise.all([bundle("one.js"), bundle("one.js", ["react-server"])]);
    expect(client).toContain("useId");
    expect(client).not.toContain("Math.random()");
    expect(server).toContain("Math.random()");
    expect(server).not.toContain("useId");

    // In Node too. React's own server entry has no hooks state here, so a
    // component that called one would throw.
    await Bun.write(
      join(project(), "server.js"),
      `import { Wallet } from "@oddy-ink/react";
       import { Card } from "@oddy-ink/react/card";
       const idsOf = (element) => JSON.stringify(element).match(/"id":"[^"]+"/g);
       const first = Wallet.type.render({ variant: "filled" }, null);
       const second = Wallet.type.render({ variant: "filled" }, null);
       const third = Card.type.render({ variant: "duotone", title: "Card" }, null);
       console.log(JSON.stringify({ type: first.type, ids: [idsOf(first), idsOf(second), idsOf(third)] }));`,
    );
    const result = JSON.parse(await run(["node", "--conditions=react-server", "server.js"], project()));
    expect(result.type).toBe("svg");
    const ids: string[] = result.ids.flat();
    expect(ids.length).toBeGreaterThan(5);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^"id":"o[a-z0-9]+-[a-z0-9]+-[a-z0-9]+-[a-z]+\d*"$/);
  });

  test("the Next.js setting in the README is valid", async () => {
    const [config] = await readmeBlocks("js");
    await Bun.write(join(project(), "next.config.mjs"), config!);
    const loaded = await import(join(project(), "next.config.mjs"));
    expect(loaded.default).toEqual({ experimental: { optimizePackageImports: ["@oddy-ink/react"] } });
    expect(await readmeBlocks("js")).toHaveLength(1);
  });
});
