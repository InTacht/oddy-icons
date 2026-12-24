import { describe, expect, test } from "bun:test";
import { createSearch, splitWords, type SearchQuery } from "../src/search";
import { library } from "./library";

const search = createSearch(library);
const names = (query: SearchQuery) => search(query).map((i) => library.getRecord(i).name);

describe("search", () => {
  test("an empty query returns every icon in data order", () => {
    expect(search()).toEqual(Array.from({ length: 7712 }, (_, i) => i));
    expect(search({ text: "   " })).toHaveLength(7712);
  });

  test("splits words on anything that is not a letter or digit", () => {
    expect(splitWords("  Arrow_left, 24-Hours ")).toEqual(["arrow", "left", "24", "hours"]);
  });

  test("spaces, hyphens and case do not matter, and the exact name comes first", () => {
    const hyphen = names({ text: "arrow-left" });
    expect(hyphen[0]).toBe("arrow-left");
    expect(names({ text: "arrow left" })).toEqual(hyphen);
    expect(names({ text: "ARROW  Left" })).toEqual(hyphen);
  });

  test("word order does not matter for what is found", () => {
    expect(names({ text: "left arrow" }).sort()).toEqual(names({ text: "arrow left" }).sort());
  });

  test("every word must match the name or an alias", () => {
    for (const i of search({ text: "arrow left" })) {
      const { name, aliases } = library.getRecord(i);
      for (const word of ["arrow", "left"]) expect([name, ...aliases].some((n) => n.includes(word))).toBe(true);
    }
    expect(search({ text: "arrow zzzz" })).toEqual([]);
  });

  test("whole words rank above parts of words, and names above aliases", () => {
    const found = names({ text: "car" });
    expect(found[0]).toBe("car");
    const lastWhole = found.map((n) => n.startsWith("car-")).lastIndexOf(true);
    const firstInside = found.findIndex((n) => !n.split("-").some((part) => part.startsWith("car")));
    expect(lastWhole).toBeGreaterThan(0);
    expect(firstInside).toBeGreaterThan(lastWhole);
  });

  test("finds every icon by each of its aliases, after the icons whose name matches", () => {
    let checked = 0;
    for (let i = 0; i < library.totalBase; i++) {
      for (const alias of library.getRecord(i).aliases) {
        const found = search({ text: alias });
        expect(found).toContain(i);
        const words = splitWords(alias);
        const byName = found.map((k) => words.every((word) => library.getRecord(k).name.includes(word)));
        expect(byName.lastIndexOf(true)).toBeLessThan(byName.includes(false) ? byName.indexOf(false) : found.length);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });

  test("symbols alone find nothing", () => {
    expect(search({ text: "***" })).toEqual([]);
  });

  test("filters by each real category and rejects an unknown one", () => {
    const categories = library.categories.slice(1);
    expect(categories).toHaveLength(25);
    const sizes = categories.map((category) => {
      const found = search({ category });
      expect(found.every((i) => library.getRecord(i).category === category)).toBe(true);
      return found.length;
    });
    expect(sizes.reduce((a, b) => a + b)).toBe(7712);
    expect(() => search({ category: "Nope" })).toThrow(RangeError);
  });

  test("Frost returns only the 1,800 icons that have it", () => {
    const found = search({ frostOnly: true });
    expect(found).toHaveLength(1800);
    expect(found.every((i) => library.getRecord(i).hasFrost)).toBe(true);
  });
});
