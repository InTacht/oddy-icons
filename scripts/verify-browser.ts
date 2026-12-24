/**
 * Opens pages in an installed Chrome, without any package or download, and
 * reports what the page logged. Talks to Chrome over its DevTools protocol.
 */
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PLACES = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
];

export function findChrome(): string | undefined {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  for (const name of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]) {
    const path = Bun.which(name);
    if (path) return path;
  }
  return PLACES.find((path) => existsSync(path));
}

async function until<T>(what: string, seconds: number, attempt: () => Promise<T | undefined>): Promise<T> {
  const deadline = Date.now() + seconds * 1000;
  while (Date.now() < deadline) {
    const value = await attempt().catch(() => undefined);
    if (value !== undefined) return value;
    await Bun.sleep(50);
  }
  throw new Error(`Timed out after ${seconds} s waiting for ${what}`);
}

interface Message {
  id?: number;
  sessionId?: string;
  method?: string;
  params?: any;
  result?: any;
  error?: { message: string };
}

export class Browser {
  private next = 1;
  private readonly waiting = new Map<number, (message: Message) => void>();
  private readonly logs = new Map<string, string[]>();

  private constructor(
    private readonly child: Bun.Subprocess,
    private readonly profile: string,
    private readonly socket: WebSocket,
  ) {
    socket.onmessage = ({ data }) => this.receive(JSON.parse(String(data)));
  }

  static async open(chrome: string): Promise<Browser> {
    const profile = await mkdtemp(join(tmpdir(), "oddy-chrome-"));
    const flags = ["--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run", "--disable-extensions"];
    const child = Bun.spawn(
      [chrome, ...flags, "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"],
      { stdout: "ignore", stderr: "ignore" },
    );
    try {
      const address = await until("Chrome to start", 30, async () => {
        const [port, path] = (await Bun.file(join(profile, "DevToolsActivePort")).text()).trim().split("\n");
        return path ? `ws://127.0.0.1:${port}${path}` : undefined;
      });
      const socket = new WebSocket(address);
      await new Promise<void>((done, fail) => {
        socket.onopen = () => done();
        socket.onerror = () => fail(new Error("Could not connect to Chrome"));
      });
      return new Browser(child, profile, socket);
    } catch (error) {
      child.kill();
      await child.exited;
      await rm(profile, { recursive: true, force: true });
      throw error;
    }
  }

  private receive(message: Message): void {
    if (message.id !== undefined) {
      this.waiting.get(message.id)?.(message);
      this.waiting.delete(message.id);
      return;
    }
    const log = this.logs.get(message.sessionId ?? "");
    if (!log) return;
    const { method, params } = message;
    if (method === "Runtime.consoleAPICalled" && ["error", "warning", "assert"].includes(params.type)) {
      log.push(params.args.map((arg: any) => String(arg.value ?? arg.description ?? "")).join(" "));
    } else if (method === "Runtime.exceptionThrown") {
      const { text, exception } = params.exceptionDetails;
      log.push(exception?.description ?? text);
    } else if (method === "Log.entryAdded" && params.entry.level === "error") {
      log.push(`${params.entry.text} ${params.entry.url ?? ""}`);
    }
  }

  private async send(method: string, params: object = {}, sessionId?: string): Promise<any> {
    const id = this.next++;
    const reply = new Promise<Message>((done) => this.waiting.set(id, done));
    this.socket.send(JSON.stringify({ id, method, params, sessionId }));
    const { result, error } = await reply;
    if (error) throw new Error(`${method}: ${error.message}`);
    return result;
  }

  /**
   * Loads a page, waits until `ready` (a JavaScript expression) is true, and
   * returns the page as it then is, with the errors and warnings it logged.
   */
  async visit(url: string, ready: string): Promise<{ html: string; messages: string[] }> {
    const { targetId } = await this.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await this.send("Target.attachToTarget", { targetId, flatten: true });
    const messages: string[] = [];
    this.logs.set(sessionId, messages);
    const evaluate = async (expression: string): Promise<any> =>
      (await this.send("Runtime.evaluate", { expression, returnByValue: true }, sessionId)).result.value;

    await this.send("Runtime.enable", {}, sessionId);
    await this.send("Log.enable", {}, sessionId);
    await this.send("Page.enable", {}, sessionId);
    await this.send("Page.navigate", { url }, sessionId);
    await until(`${url} to be ready (${ready})\n${messages.join("\n")}`, 60, async () =>
      (await evaluate(`document.readyState === "complete" && Boolean(${ready})`)) ? true : undefined,
    );
    // React reports a mismatch right after hydrating. Leave it time to do so.
    await Bun.sleep(500);
    const html = await evaluate("document.documentElement.outerHTML");
    this.logs.delete(sessionId);
    await this.send("Target.closeTarget", { targetId });
    return { html, messages };
  }

  async close(): Promise<void> {
    this.socket.close();
    this.child.kill();
    await this.child.exited;
    await rm(this.profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}
