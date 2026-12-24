/**
 * How an icon name becomes export names.
 *
 * - `arrow-left` becomes `ArrowLeft`, and is also exported as `ArrowLeftIcon`.
 * - A name that starts with a digit gets the prefix `Icon`: `3d-printer` becomes
 *   `Icon3dPrinter`.
 * - A component name that already starts or ends with `Icon` gets no second name,
 *   so nothing is ever called `IconIcon`.
 */

/** Names the package uses for its types. No icon may take one. */
export const RESERVED_NAMES: readonly string[] = ["IconCorner", "IconVariant", "OddyIcon", "OddyIconProps"];

export interface IconExports {
  /** Kebab-case icon name, also the file name and the import address. */
  icon: string;
  /** Component name. */
  name: string;
  /** The same component under its `Icon` name. Absent when `name` already says `Icon`. */
  alias?: string;
}

export function componentName(icon: string): string {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(icon)) {
    throw new Error(`Icon name "${icon}" is not kebab case, so it cannot be turned into an export name`);
  }
  const pascal = icon
    .split("-")
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join("");
  return /^\d/.test(pascal) ? `Icon${pascal}` : pascal;
}

export function exportNames(icon: string): IconExports {
  const name = componentName(icon);
  return name.startsWith("Icon") || name.endsWith("Icon") ? { icon, name } : { icon, name, alias: `${name}Icon` };
}

/** Export names for every icon. Throws when two exports would share a name. */
export function planExports(icons: readonly string[]): IconExports[] {
  const owners = new Map<string, string>(RESERVED_NAMES.map((name) => [name, "a type of this package"]));
  const claim = (name: string, icon: string): void => {
    const owner = owners.get(name);
    if (owner !== undefined) {
      throw new Error(`Export name collision: "${name}" is wanted by the icon "${icon}" and by ${owner}`);
    }
    if (name.endsWith("IconIcon")) throw new Error(`Export name "${name}" of the icon "${icon}" ends in IconIcon`);
    owners.set(name, `the icon "${icon}"`);
  };
  return icons.map((icon) => {
    const names = exportNames(icon);
    claim(names.name, icon);
    if (names.alias) claim(names.alias, icon);
    return names;
  });
}
