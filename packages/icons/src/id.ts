/** Returns the next id for a named part of one drawing, such as `<prefix>-ya1`. */
export type MakeId = (part: string) => string;

/**
 * Creates the id source for a single render call: `<idPrefix>-<part><n>`.
 *
 * The count lives in the returned function, never in the module, so the same
 * input gives the same ids whatever was drawn before it.
 */
export function createIdFactory(idPrefix: string): MakeId {
  let n = 0;
  return (part) => `${idPrefix}-${part}${++n}`;
}
