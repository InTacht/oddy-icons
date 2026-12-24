/**
 * Runs the built plugin window in an installed Chrome, inside the kind of
 * sandboxed, network-less iframe Figma uses, and works it with real mouse and
 * keyboard input. Not part of `bun test`, because it needs a browser.
 *
 *   bun run test:browser                 looks for Chrome in the usual places
 *   CHROME=/path/to/chrome bun run test:browser
 *   SCREENSHOTS=/some/folder bun run test:browser
 */
import { deepStrictEqual, ok } from "node:assert";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { renderIconSvg, type RenderIconOptions } from "@oddy-ink/icons/engine";
import { ENABLE_FROST_IN_UI } from "../src/flags";
import { icon } from "../test/library";

const chrome = [
  process.env.CHROME,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((path) => path && existsSync(path));
if (!chrome) {
  console.error("No Chrome found. Set CHROME to its path.");
  process.exit(1);
}

const WIDTH = 368;
const HEIGHT = 600;
const dist = resolve(import.meta.dir, "../dist");
const profile = await mkdtemp(join(tmpdir(), "oddy-browser-check-"));

/** Stands in for Figma: answers `ready`, keeps every message, and blocks the network. */
function hostPage(ui: string, settings: unknown, theme: string): string {
  const themed = ui.replace("<html ", () => `<html class="figma-${theme}" `).replace(
    "<style>",
    () => `<style>${
      theme === "dark"
        ? ":root{--figma-color-bg:#2c2c2c;--figma-color-bg-secondary:#383838;--figma-color-bg-hover:#383838;--figma-color-text:#fff;--figma-color-text-secondary:#ffffffb2;--figma-color-text-disabled:#fff6;--figma-color-border:#444}"
        : ""
    }</style><style>`,
  );
  const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:";
  const literal = (value: unknown) => JSON.stringify(value).replaceAll("<", "\\u003c");
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}">
<style>body{margin:0}iframe{display:block;border:0;width:${WIDTH}px;height:${HEIGHT}px}</style><script>
window.messages = [];
addEventListener("message", ({ data, source }) => {
  messages.push(data);
  if (data.pluginMessage?.type === "ready")
    source.postMessage({ pluginMessage: { type: "init", settings: ${literal(settings)} } }, "*");
});
addEventListener("DOMContentLoaded", () => {
  const frame = document.createElement("iframe");
  frame.sandbox = "allow-scripts";
  frame.srcdoc = ${literal(themed)};
  document.body.append(frame);
});</script><body></body>`;
}

const browser = Bun.spawn(
  [
    chrome,
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    // Keeps the sandboxed iframe in the page's process, so one connection reaches both.
    "--disable-site-isolation-trials",
    "--disable-features=IsolateSandboxedIframes",
    "about:blank",
  ],
  { stdout: "ignore", stderr: "pipe" },
);

async function devtoolsAddress(): Promise<string> {
  let log = "";
  const decoder = new TextDecoder();
  for await (const chunk of browser.stderr) {
    log += decoder.decode(chunk, { stream: true });
    const port = log.match(/ws:\/\/127\.0\.0\.1:(\d+)/)?.[1];
    if (!port) continue;
    const targets = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as {
      type: string;
      webSocketDebuggerUrl: string;
    }[];
    return targets.find(({ type }) => type === "page")!.webSocketDebuggerUrl;
  }
  throw new Error(`Chrome did not start:\n${log}`);
}

type Json = Record<string, any>;

async function connect() {
  const socket = new WebSocket(await devtoolsAddress());
  await new Promise((done) => (socket.onopen = done));
  const waiting = new Map<number, (message: Json) => void>();
  const events: Json[] = [];
  let id = 0;
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(String(data)) as Json;
    if (message.id) waiting.get(message.id)?.(message);
    else events.push(message);
  };
  const call = async (method: string, params: Json = {}): Promise<Json> => {
    const answer = await new Promise<Json>((done) => {
      waiting.set(++id, done);
      socket.send(JSON.stringify({ id, method, params }));
    });
    if (answer.error) throw new Error(`${method}: ${answer.error.message}`);
    return answer.result;
  };
  return { call, events, close: () => socket.close() };
}

const { call, events, close } = await connect();

async function evaluate(expression: string, contextId?: number): Promise<any> {
  const { result, exceptionDetails } = await call("Runtime.evaluate", {
    expression, contextId, returnByValue: true, awaitPromise: true,
  });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}

async function open(file: string, settings: unknown = null, theme = "light") {
  const earlier = events.length;
  const { frameTree } = await call("Page.getFrameTree");
  await call("Page.setDocumentContent", {
    frameId: frameTree.frame.id,
    html: hostPage(await Bun.file(resolve(dist, file)).text(), settings, theme),
  });
  const started = performance.now();
  let context: number | undefined;
  while (performance.now() - started < 15_000) {
    context = events.slice(earlier).findLast(
      ({ method, params }) =>
        method === "Runtime.executionContextCreated" &&
        params.context.auxData.isDefault &&
        params.context.auxData.frameId !== frameTree.frame.id,
    )?.params.context.id;
    const done = context && (await evaluate(`!document.querySelector("main")?.hasAttribute("aria-busy") && !!document.querySelector(".icon")`, context).catch(() => false));
    if (done) break;
    await Bun.sleep(20);
  }
  const ui = (expression: string) => evaluate(expression, context);
  const settle = () => ui("new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))");
  await settle();
  const centre = (selector: string) =>
    ui(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  return {
    ui,
    settle,
    messages: () => evaluate("messages.splice(0)") as Promise<Json[]>,
    async click(selector: string) {
      const at = { ...(await centre(selector)), button: "left", clickCount: 1 };
      await call("Input.dispatchMouseEvent", { type: "mousePressed", ...at });
      await call("Input.dispatchMouseEvent", { type: "mouseReleased", ...at });
      await settle();
    },
    async type(text: string) {
      for (const key of text) await call("Input.dispatchKeyEvent", { type: "char", text: key });
      await settle();
    },
    async press(key: string, code: number, text?: string) {
      await call("Input.dispatchKeyEvent", { type: "keyDown", key, windowsVirtualKeyCode: code, text });
      await call("Input.dispatchKeyEvent", { type: "keyUp", key, windowsVirtualKeyCode: code });
      await settle();
    },
    count: () => ui(`document.querySelector("#count").textContent`) as Promise<string>,
    first: () => ui(`document.querySelector("#icon-0")?.title`) as Promise<string>,
    async screenshot(name: string) {
      if (!process.env.SCREENSHOTS) return;
      const { data } = await call("Page.captureScreenshot", {
        clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT, scale: 2 },
      });
      await Bun.write(join(process.env.SCREENSHOTS, `${name}.png`), Buffer.from(data, "base64"));
    },
  };
}

const svgOf = (name: string, options: RenderIconOptions) =>
  renderIconSvg(icon(name), { size: 24, strokeWidth: 1.25, color: "#000000", forExport: true, ...options });

let passed = 0;
async function check(name: string, run: () => Promise<void>): Promise<void> {
  await run();
  passed++;
  console.log(`ok  ${name}`);
}

try {
  await call("Page.enable");
  await call("Runtime.enable");
  await call("Network.enable");
  await call("Emulation.setDeviceMetricsOverride", { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });

  let app = await open("ui.html");
  await check("shows every icon but keeps only the visible rows in the page", async () => {
    deepStrictEqual(await app.count(), "7,712 icons");
    const drawn = await app.ui(`document.querySelectorAll(".icon svg").length`);
    ok(drawn > 20 && drawn < 150, `${drawn} drawn`);
    ok(await app.ui(`document.querySelector(".controls").scrollWidth <= innerWidth`), "controls overflow");
    deepStrictEqual(await app.ui(`document.querySelector("#import-test").hidden`), true);
    await app.screenshot("outline-light");
  });

  await check("search ranks the exact name first, and a click posts its SVG", async () => {
    await app.click("#search");
    await app.type("arrow left");
    deepStrictEqual(await app.first(), "arrow-left");
    await app.messages();
    await app.click("#icon-0");
    deepStrictEqual(await app.messages(), [
      { pluginMessage: { type: "insert", icon: { name: "arrow-left", finish: "outline", corner: "rounded", svg: svgOf("arrow-left", {}) } } },
    ]);
  });

  await check("finish, corner and colour reach the inserted SVG", async () => {
    await app.click('#finish [value="duotone"]');
    await app.click('#corner [value="sharp"]');
    await app.click('#swatches [value="#E5484D"]');
    await app.messages();
    await app.click("#icon-0");
    const sent = (await app.messages()).find(({ pluginMessage }) => pluginMessage.type === "insert")!;
    deepStrictEqual(sent.pluginMessage.icon, {
      name: "arrow-left", finish: "duotone", corner: "sharp",
      svg: svgOf("arrow-left", { style: "duotone", corner: "sharp", color: "#E5484D" }),
    });
    await app.screenshot("duotone-sharp");
  });

  await check("the keyboard moves through the grid and inserts", async () => {
    await app.click("#search");
    await app.messages();
    await app.press("ArrowDown", 40);
    await app.press("ArrowRight", 39);
    const name = await app.ui(`document.querySelector(".icon.active").title`);
    await app.screenshot("keyboard");
    await app.press("Enter", 13, "\r");
    const sent = (await app.messages()).filter(({ pluginMessage }) => pluginMessage?.type === "insert");
    deepStrictEqual(sent.map(({ pluginMessage }) => pluginMessage.icon.name), [name]);
    ok(name !== "arrow-left");
  });

  await check("settings are saved shortly after a change", async () => {
    await app.click('#corner [value="rounded"]');
    await Bun.sleep(400);
    const saved = (await app.messages()).filter(({ pluginMessage }) => pluginMessage?.type === "save-settings");
    deepStrictEqual(saved.length, 1);
    deepStrictEqual(saved[0]!.pluginMessage.settings.corner, "rounded");
  });

  await check("a drag that ends outside the window posts a drop, one that ends inside does not", async () => {
    const drag = (x: number, y: number) =>
      app.ui(`document.querySelector("#icon-0").dispatchEvent(new DragEvent("dragend", { bubbles: true, clientX: ${x}, clientY: ${y} }))`);
    await drag(100, 300);
    deepStrictEqual(await app.messages(), []);
    await drag(-200, 150);
    const [{ pluginDrop }] = (await app.messages()) as [Json];
    deepStrictEqual([pluginDrop.clientX, pluginDrop.clientY], [-200, 150]);
    deepStrictEqual(pluginDrop.dropMetadata.svg, pluginDrop.items[0].data);
    deepStrictEqual(pluginDrop.dropMetadata.name, "arrow-left");
  });

  await check("no results has a way back", async () => {
    await app.click("#search");
    await app.type(" qqq");
    deepStrictEqual(await app.count(), "0 icons");
    await app.screenshot("empty");
    await app.click("#reset");
    deepStrictEqual(await app.count(), "7,712 icons");
  });

  await check("a bad hex value is marked and changes nothing", async () => {
    await app.ui(`{ const hex = document.querySelector("#hex"); hex.focus(); hex.value = '"><b>'; hex.dispatchEvent(new Event("change")); }`);
    deepStrictEqual(await app.ui(`document.querySelector("#hex").getAttribute("aria-invalid")`), "true");
    deepStrictEqual(await app.ui(`document.querySelector("#picker").value`), "#e5484d");
  });

  await check("scrolling and typing stay fast", async () => {
    const slowest: { type: number; scroll: number } = await app.ui(`(() => {
      const time = (run) => { const t = performance.now(); run(); document.body.offsetHeight; return performance.now() - t; };
      const search = document.querySelector("#search"), scroller = document.querySelector("#scroller");
      let type = 0, scroll = 0;
      for (const text of ["", "a", "ar", "arr", "arrow", "arrow l", "arrow left", ""]) {
        search.value = text;
        type = Math.max(type, time(() => search.dispatchEvent(new Event("input"))));
      }
      return new Promise((done) => {
        let step = 0;
        const next = () => {
          if (step++ === 40) return done({ type, scroll });
          scroller.scrollTop += 1200;
          const t = performance.now();
          requestAnimationFrame(() => { document.body.offsetHeight; scroll = Math.max(scroll, performance.now() - t); next(); });
        };
        next();
      });
    })()`);
    console.log(`    slowest keystroke ${slowest.type.toFixed(1)} ms, slowest scroll step ${slowest.scroll.toFixed(1)} ms`);
    ok(slowest.type < 100, "typing is slow");
  });

  app = await open("ui.html", { finish: "frost", corner: "sharp", frostColor: "#FF6400" }, "dark");
  if (ENABLE_FROST_IN_UI) {
    await check("remembered Frost shows only Frost icons and disables what it ignores", async () => {
      deepStrictEqual(await app.count(), "1,800 icons");
      deepStrictEqual(await app.ui(`[...document.querySelectorAll("#corner input, #stroke")].every((c) => c.disabled)`), true);
      await app.screenshot("frost-dark");
      await app.click("#search");
      await app.type("wallet");
      deepStrictEqual(await app.first(), "wallet");
      await app.messages();
      await app.click("#icon-0");
      const [{ pluginMessage }] = (await app.messages()) as [Json];
      deepStrictEqual(pluginMessage.icon.svg, svgOf("wallet", { style: "frost", color: "#FF6400" }));
    });
  } else {
    await check("Frost is marked as coming soon and cannot be picked", async () => {
      deepStrictEqual(await app.count(), "7,712 icons");
      deepStrictEqual(await app.ui(`document.querySelector('#finish [value="frost"]').disabled`), true);
    });
  }

  app = await open("ui.html", { lineColor: "#000000" }, "dark");
  await check("black icons stay visible on a dark window", async () => {
    deepStrictEqual(await app.ui(`getComputedStyle(document.querySelector(".icon")).color`), "rgb(255, 255, 255)");
    await app.screenshot("outline-dark");
  });

  app = await open("dev/ui.html");
  await check("the development window sends nine drawings for the import test", async () => {
    await app.messages();
    await app.ui(`Promise.all([...document.images].map((image) => image.decode()))`);
    await app.screenshot("import-test");
    await app.click("#import-test button");
    const [{ pluginMessage }] = (await app.messages()) as [Json];
    deepStrictEqual([pluginMessage.type, pluginMessage.icons.length], ["import-test", 9]);
  });

  await check("nothing was requested from the network and nothing was logged as an error", async () => {
    const requests = events
      .filter(({ method }) => method === "Network.requestWillBeSent")
      .map(({ params }) => params.request.url as string)
      .filter((url) => !/^(data:|about:)/.test(url));
    deepStrictEqual(requests, []);
    deepStrictEqual(events.filter(({ method }) => method === "Runtime.exceptionThrown"), []);
  });
  console.log(`${passed} checks passed`);
} finally {
  close();
  browser.kill();
  await browser.exited;
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}
