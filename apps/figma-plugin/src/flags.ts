/**
 * Whether people can pick Frost. Set to `false` and rebuild to show the Frost
 * button as "Coming soon". The import test always draws Frost, whatever this says.
 */
export const ENABLE_FROST_IN_UI: boolean = true;

declare global {
  /** Set by `scripts/build.ts`: true only in the development build. */
  const ENABLE_IMPORT_TEST: boolean;
}
