import type { IconLibraryIndex } from "@oddy-ink/icons/engine";

/**
 * Search for the plugin. The engine's own search takes the query as one piece
 * and does not rank, so `arrow left` would find nothing.
 */

interface Entry {
  name: string;
  /** Aliases joined with spaces, so one word cannot match across two of them. */
  aliases: string;
  categoryIndex: number;
  hasFrost: boolean;
}

export interface SearchQuery {
  text?: string;
  /** Must be one of the library's categories. `All` means every icon. */
  category?: string;
  frostOnly?: boolean;
}

export type IconSearch = (query?: SearchQuery) => number[];

export function splitWords(text: string): string[] {
  return text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

/** Lower is better. Null when at least one word is in neither the name nor an alias. */
function rank({ name, aliases }: Entry, words: string[]): number | null {
  const parts = name.split("-");
  let worst = 0;
  for (const word of words) {
    if (parts.includes(word)) continue;
    if (parts.some((part) => part.startsWith(word))) worst = Math.max(worst, 1);
    else if (name.includes(word)) worst = Math.max(worst, 2);
    else if (aliases.includes(word)) worst = Math.max(worst, 3);
    else return null;
  }
  const phrase = words.join("-");
  if (name === phrase) return 0;
  if (worst < 2 && name.startsWith(phrase)) return 1 + worst;
  return 3 + worst;
}

/** Prepares a library once and returns a function that searches it, best matches first. */
export function createSearch(library: IconLibraryIndex): IconSearch {
  const aliasPosition = 2 + library.raw.F.length;
  const entries = library.raw.D.map((row, i): Entry => {
    const aliases = row[aliasPosition];
    return {
      name: row[0].toLowerCase(),
      aliases: Array.isArray(aliases) ? aliases.join(" ").toLowerCase() : "",
      categoryIndex: row[1],
      hasFrost: library.hasFrost(i),
    };
  });

  return ({ text = "", category = "All", frostOnly = false } = {}) => {
    const categoryIndex = library.categories.indexOf(category);
    if (categoryIndex < 0) throw new RangeError(`Unknown category: ${category}`);
    const words = splitWords(text);
    // Something was typed, but nothing that can be in a name: "***" is not "everything".
    if (!words.length && text.trim()) return [];

    const hits: { i: number; score: number; length: number }[] = [];
    entries.forEach((entry, i) => {
      if (frostOnly && !entry.hasFrost) return;
      if (categoryIndex > 0 && entry.categoryIndex !== categoryIndex) return;
      const score = rank(entry, words);
      if (score !== null) hits.push({ i, score, length: entry.name.length });
    });
    if (words.length) hits.sort((a, b) => a.score - b.score || a.length - b.length || a.i - b.i);
    return hits.map((hit) => hit.i);
  };
}
