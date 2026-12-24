/**
 * Hydration and refs, in a DOM. Server markup of icons is hydrated in the same
 * process and React must find nothing to complain about. Needs the build to have run.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { act, createRef, useState, type ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { Card, Wallet } from "../dist/index.js";
import { VARIANTS, captureErrors } from "./helpers";

type Client = typeof import("react-dom/client");
let client: Client;

beforeAll(async () => {
  GlobalRegistrator.register();
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  // Loaded only now: React looks for a DOM when this module starts.
  client = await import("react-dom/client");
});

afterAll(async () => {
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  await GlobalRegistrator.unregister();
});

/** The same icon twice in every finish, once inside a hidden element. */
function Page(): ReactElement {
  return (
    <main>
      {VARIANTS.map((variant) => (
        <section key={variant}>
          <Wallet variant={variant} />
          <div style={{ display: "none" }}>
            <Wallet variant={variant} />
          </div>
          <Wallet variant={variant} corner="sharp" size="1em" title={`Wallet in ${variant}`} />
          <Card variant={variant} color="#2563EB" strokeWidth={1.5} />
        </section>
      ))}
    </main>
  );
}

function mount(): HTMLElement {
  const container = document.createElement("div");
  document.body.append(container);
  return container;
}

function idsIn(container: Element): string[] {
  return [...container.querySelectorAll("[id]")].map((element) => element.id);
}

describe("hydration", () => {
  test("of server markup gives no warning and changes nothing, with two copies of an icon in all five finishes", async () => {
    const container = mount();
    const server = renderToString(<Page />);
    container.innerHTML = server;
    const before = container.innerHTML;
    const recovered: unknown[] = [];
    let root: ReturnType<Client["hydrateRoot"]> | undefined;
    const errors = await captureErrors(async () => {
      await act(async () => {
        root = client.hydrateRoot(container, <Page />, { onRecoverableError: (error) => void recovered.push(error) });
      });
    });
    expect(errors).toEqual([]);
    expect(recovered).toEqual([]);
    expect(container.innerHTML).toBe(before);

    const ids = idsIn(container);
    expect(container.querySelectorAll("svg")).toHaveLength(20);
    expect(ids.length).toBeGreaterThan(40);
    expect(new Set(ids).size).toBe(ids.length);
    // Every reference points at an element of the same icon.
    for (const svg of container.querySelectorAll("svg")) {
      for (const [, id] of svg.innerHTML.matchAll(/url\(#([^)]+)\)/g)) {
        expect(svg.querySelector(`[id="${id}"]`)).not.toBeNull();
      }
    }
    await act(async () => root!.unmount());
    container.remove();
  });

  test("ids stay the same across updates, and a changed finish is drawn", async () => {
    const container = mount();
    let setVariant: (variant: "filled" | "duotone") => void = () => {};
    function Switcher(): ReactElement {
      const [variant, set] = useState<"filled" | "duotone">("filled");
      setVariant = set;
      return (
        <p>
          <Wallet variant={variant} />
          <Wallet variant="filled" />
        </p>
      );
    }
    container.innerHTML = renderToString(<Switcher />);
    const errors = await captureErrors(async () => {
      let root: ReturnType<Client["hydrateRoot"]> | undefined;
      await act(async () => {
        root = client.hydrateRoot(container, <Switcher />);
      });
      const second = container.querySelectorAll("svg")[1]!.outerHTML;
      await act(async () => setVariant("duotone"));
      expect(container.querySelectorAll("svg")[0]!.innerHTML).toContain('opacity=".4"');
      expect(container.querySelectorAll("svg")[1]!.outerHTML).toBe(second);
      const ids = idsIn(container);
      expect(new Set(ids).size).toBe(ids.length);
      await act(async () => root!.unmount());
    });
    expect(errors).toEqual([]);
    container.remove();
  });
});

describe("ref", () => {
  test("points at the svg element", async () => {
    const container = mount();
    const ref = createRef<SVGSVGElement>();
    const errors = await captureErrors(async () => {
      const root = client.createRoot(container);
      await act(async () => root.render(<Wallet ref={ref} variant="duotone" className="mine" />));
      expect(ref.current).toBe(container.querySelector("svg"));
      expect(ref.current!.tagName.toLowerCase()).toBe("svg");
      expect(ref.current!.getAttribute("class")).toBe("mine");
      await act(async () => root.unmount());
      expect(ref.current).toBeNull();
    });
    expect(errors).toEqual([]);
    container.remove();
  });

  test("a function ref is called with the element", async () => {
    const container = mount();
    const seen: Array<string | null> = [];
    const root = client.createRoot(container);
    await act(async () => root.render(<Wallet ref={(element) => void seen.push(element ? element.tagName.toLowerCase() : null)} />));
    await act(async () => root.unmount());
    expect(seen).toEqual(["svg", null]);
    container.remove();
  });
});
