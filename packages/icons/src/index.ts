/**
 * Entry file of `@oddy-ink/icons`: counts, category names and types. It holds no
 * drawing code and no icon data, so importing it costs almost nothing.
 *
 * This file is a template. `scripts/build.ts` replaces the two constants and the
 * two name types below with values read from the icon data, so import the package
 * by name and not this file.
 */
import type { IconMetadata } from "./types";

export type * from "./types";

/** Every icon name, as a union of literals. */
export type IconName = string;

/** Every category name, as a union of literals. `All` is not a category. */
export type IconCategory = string;

export interface IconCounts {
  icons: number;
  /** Icons that also have Frost. */
  frost: number;
  /** Every icon in the four line finishes, plus Frost where it exists. */
  roundedVariants: number;
  /** Every icon in the four line finishes. Frost has no Sharp form. */
  sharpVariants: number;
  categories: number;
}

export interface IconCategorySummary {
  name: string;
  /** Icons in this category. */
  icons: number;
  /** How many of them have Frost. */
  frost: number;
}

/** Shape of `@oddy-ink/icons/icons.json`. */
export interface IconLibraryMetadata {
  /** Version of this package. */
  version: string;
  counts: IconCounts;
  categories: IconCategorySummary[];
  /** Same order as the data file: position here is the icon's index there. */
  icons: IconMetadata[];
}

declare const __ICON_COUNTS__: Readonly<IconCounts>;
declare const __ICON_CATEGORIES__: readonly IconCategory[];

export const ICON_COUNTS: Readonly<IconCounts> = __ICON_COUNTS__;

/** Category names in display order, without `All`. */
export const ICON_CATEGORIES: readonly IconCategory[] = __ICON_CATEGORIES__;
