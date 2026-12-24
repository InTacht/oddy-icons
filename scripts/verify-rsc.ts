/**
 * Checks `@oddy-ink/react` in a real Next.js App Router app.
 *
 * Packs the built package, installs it in a copy of `fixtures/nextjs-app`
 * outside this repo, runs `next build`, then reads the pages from `next start`.
 * With Chrome installed it also hydrates the pages, under `next start` and under
 * `next dev`. React only reports differing attributes, such as ids, in the latter.
 *
 *   bun run scripts/verify-rsc.ts [--check-setup] [--react-tarball=<path>] [--keep] [--require-browser]
 */
import { join } from "node:path";
import { Browser, findChrome } from "./verify-browser";
import { Artwork, Checks, TOOL_ENV, fixtureProblems, installFixture, readOptions, run, stop } from "./verify-helpers";

/** Icons drawn on each page, and the attributes that show how a part was made. */
const PAGES = {
  plain: { icons: 0, parts: [] },
  server: { icons: 3, parts: [] },
  client: { icons: 10, parts: [] },
  cached: { icons: 2, parts: ["cached", "fresh"] },
  "two-caches": { icons: 3, parts: ["cached", "cached", "fresh"] },
} as const;
type Page = keyof typeof PAGES;
const PAGE_NAMES = Object.keys(PAGES) as Page[];

const options = readOptions();
const checks = new Checks();

const setup = await fixtureProblems("nextjs-app", [
  "next.config.mjs",
  "tsconfig.json",
  "app/layout.tsx",
  "app/segments.tsx",
  "app/client/finishes.tsx",
  ...PAGE_NAMES.map((page) => `app/${page}/page.tsx`),
]);
if (setup.length === 0) {
  const source = (path: string): Promise<string> => Bun.file(join(import.meta.dir, "fixtures/nextjs-app/app", path)).text();
  for (const path of ["layout.tsx", "segments.tsx", ...PAGE_NAMES.map((page) => `${page}/page.tsx`)]) {
    if (/^["']use client["']/m.test(await source(path))) setup.push(`app/${path} must stay a Server Component`);
  }
  if (!(await source("client/finishes.tsx")).startsWith('"use client"')) setup.push("app/client/finishes.tsx must be a Client Component");
}
checks.report("The Next.js fixture is ready", setup);

const chrome = findChrome();
if (!chrome && options.requireBrowser) stop("--require-browser is set and no Chrome was found. Set CHROME_PATH.");
console.log(chrome ? `Browser: ${chrome}` : "Not covered: no Chrome found, so hydration is not checked. Set CHROME_PATH to check it.");

/* -------------------------------------------------------------------------- */
/* Reading pages                                                              */
/* -------------------------------------------------------------------------- */

interface Drawing {
  svgs: number;
  /** Every id inside an SVG, repeats included. */
  ids: string[];
  /** Every id an SVG refers to. */
  references: string[];
  /** Values of `data-cached` and `data-fresh`. */
  parts: { cached: string[]; fresh: string[] };
}

/** Reads the elements of a page. Text in scripts, such as React's own data, is not seen. */
function readDrawing(html: string): Drawing {
  const drawing: Drawing = { svgs: 0, ids: [], references: [], parts: { cached: [], fresh: [] } };
  const readElement = (element: HTMLRewriterTypes.Element): void => {
    for (const [name, value] of element.attributes) {
      if (name === "id") drawing.ids.push(value);
      if (/^(xlink:)?href$/.test(name) && value.startsWith("#")) drawing.references.push(value.slice(1));
      for (const match of value.matchAll(/url\(\s*(?:["']|&quot;)?#([^)"'&]+)/g)) drawing.references.push(match[1]!);
    }
  };
  new HTMLRewriter()
    .on("svg", {
      element(element) {
        drawing.svgs++;
        readElement(element);
      },
    })
    .on("svg *", { element: readElement })
    .on("[data-cached]", { element: (element) => void drawing.parts.cached.push(element.getAttribute("data-cached")!) })
    .on("[data-fresh]", { element: (element) => void drawing.parts.fresh.push(element.getAttribute("data-fresh")!) })
    .transform(html);
  return drawing;
}

function drawingProblems(page: Page, { svgs, ids, references }: Drawing): string[] {
  const { icons } = PAGES[page];
  const problems: string[] = [];
  if (svgs !== icons) problems.push(`Expected ${icons} icons on the page, found ${svgs}`);
  // Every icon drawn here uses a mask or clip, so a page without ids proves nothing.
  if (icons > 0 && references.length === 0) problems.push("No icon on the page refers to an id, so nothing was tested");
  const counts = new Map<string, number>();
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  for (const [id, count] of counts) if (count > 1) problems.push(`id "${id}" appears ${count} times`);
  for (const id of new Set(references)) if (!counts.has(id)) problems.push(`url(#${id}) points at nothing`);
  return problems;
}

/** Runs the Next.js server for as long as `use` takes. */
async function withServer(app: string, mode: "start" | "dev", use: (origin: string) => Promise<void>): Promise<void> {
  const probe = Bun.serve({ port: 0, fetch: () => new Response() });
  const { port } = probe;
  await probe.stop(true);
  // Its own process group, so the workers it starts can be stopped with it.
  const child = Bun.spawn(["node", "node_modules/next/dist/bin/next", mode, "-p", String(port), "-H", "127.0.0.1"], {
    cwd: app,
    env: TOOL_ENV,
    stdout: Bun.file(join(app, `${mode}.log`)),
    stderr: Bun.file(join(app, `${mode}.log`)),
    detached: true,
  });
  try {
    const origin = `http://127.0.0.1:${port}`;
    const deadline = Date.now() + 60_000;
    while (!(await fetch(`${origin}/plain`).then(({ ok }) => ok, () => false))) {
      if (child.exitCode !== null || Date.now() > deadline) {
        throw new Error(`next ${mode} did not start\n${await Bun.file(join(app, `${mode}.log`)).text()}`);
      }
      await Bun.sleep(100);
    }
    await use(origin);
  } finally {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      // Already gone.
    }
    await child.exited;
  }
}

async function get(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.text();
}

/** Loads every page in Chrome: ids once hydrated, and anything React logged. */
async function checkInBrowser(browser: Browser, origin: string, mode: "start" | "dev"): Promise<void> {
  for (const page of PAGE_NAMES) {
    const ready =
      page === "client"
        ? "document.documentElement.dataset.hydrated"
        : `document.querySelectorAll("svg").length >= ${PAGES[page].icons}`;
    const { html, messages } = await browser.visit(`${origin}/${page}`, ready);
    checks.report(`next ${mode}: /${page} in a browser has unique ids and no hydration warnings`, [
      ...drawingProblems(page, readDrawing(html)),
      ...messages.map((message) => `Logged: ${message.replace(/\s+/g, " ").slice(0, 300)}`),
    ]);
  }
}

/* -------------------------------------------------------------------------- */
/* The checks                                                                 */
/* -------------------------------------------------------------------------- */

async function checkApp(app: string): Promise<void> {
  const build = await run(["node", "node_modules/next/dist/bin/next", "build"], app);
  const complaints = build.output
    .split("\n")
    .filter((line) => /use client|client component|server component|react hook|createContext|is not a function/i.test(line));
  checks.report("next build works, with nothing about client-only code in Server Components", [
    ...(build.ok ? [] : ["next build failed"]),
    ...complaints.map((line) => line.trim()),
  ]);
  if (!build.ok) {
    console.log(build.output);
    return;
  }

  const artwork = await Artwork.load();
  await withServer(app, "start", async (origin) => {
    const html = {} as Record<Page, string>;
    for (const page of PAGE_NAMES) html[page] = await get(`${origin}/${page}`);

    for (const page of PAGE_NAMES) {
      const drawing = readDrawing(html[page]);
      checks.report(`/${page} from the server has unique ids, and every url(#..) resolves`, drawingProblems(page, drawing));
      if (PAGES[page].parts.length === 0) continue;
      // Without this, a change in Next.js could quietly make both parts fresh or both cached.
      const again = readDrawing(await get(`${origin}/${page}`));
      const wanted = (kind: string): number => PAGES[page].parts.filter((part) => part === kind).length;
      const { cached, fresh } = drawing.parts;
      const problems: string[] = [];
      if (cached.length !== wanted("cached") || String(cached) !== String(again.parts.cached)) problems.push("The cached part was drawn again");
      if (fresh.length !== wanted("fresh") || String(fresh) === String(again.parts.fresh)) problems.push("The fresh part came from a cache");
      checks.report(`/${page} really mixes cached and fresh parts`, problems);
    }

    // The scripts a page loads, and the chunks its data tells React to load later.
    const scripts = (page: Page): string[] => [...new Set(html[page].match(/static\/chunks\/[^"'\\\s?]+\.js/g))].sort();
    const read = async (files: string[]): Promise<string> =>
      (await Promise.all(files.map((file) => Bun.file(join(app, ".next", file)).text()))).join("\n");
    const plain = scripts("plain");
    const extra = scripts("server").filter((file) => !plain.includes(file));
    const { found, foreign } = artwork.search(await read(scripts("server")), ["wallet", "map"]);
    checks.report("/server loads no icon code: the same scripts as a page without icons, and no artwork in them", [
      ...(plain.length === 0 ? ["Found no scripts at all, so nothing was tested"] : []),
      ...extra.map((file) => `${file} is loaded only because of the icons`),
      ...[...found, ...foreign].map((icon) => `Artwork of ${icon} is in the page's JavaScript`),
    ]);
    // The other way round: artwork in JavaScript is noticed when it is there.
    const client = artwork.search(await read(scripts("client")), ["wallet"]);
    checks.report("/client loads the artwork of the one icon it draws", [
      ...(client.found.has("wallet") ? [] : ["Artwork of wallet was not found, so the check above proves nothing"]),
      ...[...client.foreign].map((icon) => `Artwork of ${icon} is loaded too`),
    ]);
    if (browser) await checkInBrowser(browser, origin, "start");
  });

  if (browser) await withServer(app, "dev", (origin) => checkInBrowser(browser!, origin, "dev"));
}

let browser: Browser | undefined;
if (!options.checkSetup && setup.length === 0) {
  const { app, remove } = await installFixture("nextjs-app", options);
  try {
    if (chrome) browser = await Browser.open(chrome);
    await checkApp(app);
  } finally {
    await browser?.close();
    await remove();
  }
}
checks.finish();
