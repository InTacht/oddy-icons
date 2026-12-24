/**
 * Runtime for Client Components, for server rendering of them, and for React
 * without Server Components. Ids come from `useId()`, which gives the same id on
 * the server and in the browser, so hydration matches.
 */
import { useId } from "react";
import { iconFactory } from "./runtime.shared";

export { CACHE_LIMIT, drawings } from "./runtime.shared";
export const createIcon = iconFactory(useId);
