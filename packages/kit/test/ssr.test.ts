import { expect, it } from "vitest";

/**
 * SSR safety: importing every public entry of the three packages in Node
 * must not throw for DOM/storage reasons.
 *
 * Known exception: entries that statically import the CommonJS-mislabeled
 * vendor SDKs (`@stellar/freighter-api`, `@hot-wallet/sdk`,
 * `@lobstrco/signer-extension-api`) cannot be loaded by strict Node ESM at
 * all. That is a vendor packaging bug (tracked for the V3 interop
 * workstream); browsers and bundlers load them fine.
 */
const VENDOR_CJS_INTEROP_ENTRIES = new Set<string>([]);

const CORE_ENTRIES = [
  "@stellar-wallets-kit/core",
  "@stellar-wallets-kit/core/types",
  "@stellar-wallets-kit/core/state",
  "@stellar-wallets-kit/core/storage",
];

const WALLETS = [
  "albedo",
  "bitget",
  "fordefi",
  "varial",
  "freighter",
  "ghostsig",
  "hana",
  "hotwallet",
  "klever",
  "ledger",
  "locker",
  "lobstr",
  "metamask",
  "noir",
  "onekey",
  "rabet",
  "scopuly",
  "trezor",
  "wallet-connect",
  "xbull",
  "xbull-v2",
  "cactuslink",
  "dcent",
];

const MODULES_ENTRIES = [
  "@stellar-wallets-kit/modules",
  "@stellar-wallets-kit/modules/sep60",
  "@stellar-wallets-kit/sep60",
  ...WALLETS.map((w) => `@stellar-wallets-kit/modules/wallets/${w}`),
  // Nido ships in the modules package only; the kit export map is frozen to the V2 paths.
  "@stellar-wallets-kit/modules/wallets/nido",
  "@stellar-wallets-kit/modules/wallets/utils",
  "@stellar-wallets-kit/modules/wallets/trezor-transform",
];

const KIT_ENTRIES = [
  "../index.js",
  "../sdk/index.js",
  "../state/index.js",
  "../types/index.js",
  "../components/index.js",
  ...WALLETS.map((w) => `../sdk/modules/${w}.module.js`),
  "../sdk/modules/utils.js",
];

async function importInNodeWithoutBrowserGlobals(specifier: string): Promise<void> {
  const document = globalThis.document;
  const window = (globalThis as { window?: unknown }).window;
  const localStorage = (globalThis as { localStorage?: unknown }).localStorage;
  delete (globalThis as { document?: unknown }).document;
  delete (globalThis as { window?: unknown }).window;
  delete (globalThis as { localStorage?: unknown }).localStorage;

  try {
    await import(specifier);
  } finally {
    if (document) globalThis.document = document;
    if (window) (globalThis as { window?: unknown }).window = window;
    if (localStorage) (globalThis as { localStorage?: unknown }).localStorage = localStorage;
  }
}

it("core entries import cleanly in Node without browser globals", async () => {
  for (const entry of CORE_ENTRIES) {
    await expect(importInNodeWithoutBrowserGlobals(entry)).resolves.toBeUndefined();
  }
});

it("module entries import cleanly in Node without browser globals", async () => {
  for (const entry of MODULES_ENTRIES) {
    const wallet = entry.split("/wallets/")[1]?.replace(/\.js$/, "") ?? "";
    if (VENDOR_CJS_INTEROP_ENTRIES.has(wallet)) {
      // Expected: the vendor interop failure, not a DOM failure.
      const error = await importInNodeWithoutBrowserGlobals(entry).catch((e) => e);
      expect(error, `${entry} must fail with a vendor interop error, not a DOM error`).toBeInstanceOf(Error);
      expect(String(error.message)).toMatch(/does not provide an export named/);
    } else {
      await expect(importInNodeWithoutBrowserGlobals(entry)).resolves.toBeUndefined();
    }
  }
});

it("enabled SEP-60 initialization and refresh fall back to core during SSR", async () => {
  const { StellarWalletsKit } = await import("../sdk/kit.js");
  const { resetDefaultKit } = await import("../state/default-instance.js");
  resetDefaultKit();
  try {
    StellarWalletsKit.init({ modules: [], sep60: { enabled: true } });
    await expect(StellarWalletsKit.refreshSupportedWallets()).resolves.toEqual([]);
  } finally {
    resetDefaultKit();
  }
});

it("default kit entries import cleanly in Node without browser globals", async () => {
  for (const entry of KIT_ENTRIES) {
    const wallet =
      entry
        .split("/modules/")[1]
        ?.replace(/\.module\.js$/, "")
        .replace(/\.js$/, "") ?? "";
    if (VENDOR_CJS_INTEROP_ENTRIES.has(wallet)) {
      const error = await importInNodeWithoutBrowserGlobals(entry).catch((e) => e);
      expect(error, `${entry} must fail with a vendor interop error, not a DOM error`).toBeInstanceOf(Error);
      expect(String(error.message)).toMatch(/does not provide an export named/);
    } else {
      await expect(importInNodeWithoutBrowserGlobals(entry)).resolves.toBeUndefined();
    }
  }
});
