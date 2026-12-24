/**
 * Runtime for Server Components, chosen by the `react-server` condition. It has
 * no `"use client"` and calls no hooks.
 *
 * `useId()` is not used here. In a Server Component it counts from the start of
 * each server render, and one page is often put together from several: a cached
 * part beside a fresh one, or a layout kept while a new page arrives. Those parts
 * would repeat each other's ids. A count alone would repeat too, once the server
 * restarts beside output it cached earlier. So an id is a count behind a random
 * word chosen when this module loads. Server Components are not rendered again in
 * the browser, so these ids need not be the same anywhere else.
 */
import { iconFactory } from "./runtime.shared";

export { CACHE_LIMIT, drawings } from "./runtime.shared";

const word = Math.random().toString(36).slice(2, 10);
let count = 0;

export const createIcon = iconFactory(() => `${word}-${(count++).toString(36)}-`);
