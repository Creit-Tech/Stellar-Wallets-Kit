/**
 * Built-in wallet modules for Stellar Wallets Kit.
 *
 * Importing the root entry pulls in every wallet integration (it powers
 * `defaultModules()`); prefer the per-wallet subpaths (`.../wallets/<id>`)
 * when you only need specific modules.
 */
export * from "./wallets/utils.js";
export * from "./sep60.js";
