/** The rules that turn icon names into export names. */
import { describe, expect, test } from "bun:test";
import metadata from "@oddy-ink/icons/icons.json";
import { RESERVED_NAMES, componentName, exportNames, planExports } from "../scripts/names";

const ICONS = metadata.icons.map(({ name }) => name);

describe("export names", () => {
  test("are the icon name in Pascal case, plus the same with Icon", () => {
    expect(exportNames("wallet")).toEqual({ icon: "wallet", name: "Wallet", alias: "WalletIcon" });
    expect(exportNames("arrow-left")).toEqual({ icon: "arrow-left", name: "ArrowLeft", alias: "ArrowLeftIcon" });
    expect(exportNames("map")).toEqual({ icon: "map", name: "Map", alias: "MapIcon" });
  });

  test("a name that starts with a digit gets the prefix Icon and no second name", () => {
    expect(exportNames("24-hours")).toEqual({ icon: "24-hours", name: "Icon24Hours" });
    expect(exportNames("3d-printer")).toEqual({ icon: "3d-printer", name: "Icon3dPrinter" });
    const digitLed = ICONS.filter((icon) => /^\d/.test(icon));
    expect(digitLed.sort()).toEqual(["24-hours", "3d-printer"]);
  });

  test("a name that already starts or ends with Icon gets no second name", () => {
    expect(exportNames("badge-app-icon")).toEqual({ icon: "badge-app-icon", name: "BadgeAppIcon" });
    expect(exportNames("icon-keyline-grid")).toEqual({ icon: "icon-keyline-grid", name: "IconKeylineGrid" });
    const single = planExports(ICONS).filter(({ alias }) => alias === undefined);
    expect(single.map(({ name }) => name).sort()).toEqual([
      "BadgeAppIcon",
      "Icon24Hours",
      "Icon3dPrinter",
      "IconKeylineGrid",
    ]);
  });

  test("every icon gets valid, unique names and none ends in IconIcon", () => {
    const plan = planExports(ICONS);
    const names = plan.flatMap(({ name, alias }) => (alias ? [name, alias] : [name]));
    expect(plan).toHaveLength(7712);
    expect(names).toHaveLength(2 * 7712 - 4);
    expect(new Set(names).size).toBe(names.length);
    expect(names.filter((name) => !/^[A-Z][A-Za-z0-9]*$/.test(name))).toEqual([]);
    expect(names.filter((name) => name.endsWith("IconIcon"))).toEqual([]);
    expect(names.filter((name) => RESERVED_NAMES.includes(name))).toEqual([]);
  });

  test("the 17 names that hide a built-in all have an Icon name to use instead", () => {
    const builtIns = ["Lock", "Key", "Document", "Notification", "History", "Link", "Location", "Image", "Map"];
    builtIns.push("Text", "Component", "Atom", "Math", "Infinity", "Window", "Function", "Record");
    const plan = new Map(planExports(ICONS).map(({ name, alias }) => [name, alias]));
    expect(builtIns).toHaveLength(17);
    for (const name of builtIns) expect([name, plan.get(name)]).toEqual([name, `${name}Icon`]);
  });
});

describe("the generator stops", () => {
  test("when two icons want the same name", () => {
    expect(() => planExports(["wallet", "wallet"])).toThrow(/collision: "Wallet"/);
    // `map` is also exported as MapIcon, which is the only name of `map-icon`.
    expect(() => planExports(["map", "map-icon"])).toThrow(/collision: "MapIcon".*"map-icon".*"map"/);
    expect(() => planExports(["map-icon", "map"])).toThrow(/collision: "MapIcon"/);
    expect(() => planExports(["a-b", "ab"])).not.toThrow();
    expect(() => planExports(["a-b", "a--b"])).toThrow(/kebab case/);
  });

  test("when a name would end in IconIcon", () => {
    expect(() => planExports(["x-icon-icon"])).toThrow(/IconIcon/);
    expect(planExports(["icon"])).toEqual([{ icon: "icon", name: "Icon" }]);
  });

  test("when an icon takes the name of one of the package's types", () => {
    expect(() => planExports(["oddy-icon"])).toThrow(/collision: "OddyIcon"/);
    expect(() => planExports(["oddy"])).toThrow(/collision: "OddyIcon"/);
    expect(() => planExports(["icon-variant"])).toThrow(/collision: "IconVariant"/);
  });

  test("when a name cannot be an identifier", () => {
    for (const bad of ["", "Wallet", "wal let", "wallet_add", "-wallet", "wallet-", "wället"]) {
      expect(() => componentName(bad)).toThrow(/kebab case/);
    }
  });
});
