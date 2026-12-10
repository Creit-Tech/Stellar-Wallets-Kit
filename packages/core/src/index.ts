/**
 * Headless, framework-independent core of Stellar Wallets Kit.
 *
 * Safe to import in Node.js/SSR: no `window`, `document` or `localStorage`
 * access happens at import time.
 */
export * from "./types.js";
export * from "./storage.js";
export * from "./events.js";
export * from "./errors.js";
export * from "./state/store.js";
export * from "./kit.js";
