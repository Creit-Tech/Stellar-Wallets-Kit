import { defineConfig } from "tsup";

/**
 * Build the 29 public entry points of the package. This list must stay in
 * sync with the `exports` map in `package.json`; the export map is what
 * consumers resolve, and these entries are what produce the files it points
 * to. (The V2 map previously drifted from the build - see the MetaMask
 * omission - so treat a mismatch between the two as a bug.)
 */
export const entries = {
  index: "index.ts",
  "components/index": "components/index.ts",
  "state/index": "state/index.ts",
  "types/index": "types/index.ts",
  "sdk/index": "sdk/index.ts",
  "sdk/modules/albedo.module": "sdk/modules/albedo.module.ts",
  "sdk/modules/bitget.module": "sdk/modules/bitget.module.ts",
  "sdk/modules/fordefi.module": "sdk/modules/fordefi.module.ts",
  "sdk/modules/varial.module": "sdk/modules/varial.module.ts",
  "sdk/modules/ghostsig.module": "sdk/modules/ghostsig.module.ts",
  "sdk/modules/hana.module": "sdk/modules/hana.module.ts",
  "sdk/modules/hotwallet.module": "sdk/modules/hotwallet.module.ts",
  "sdk/modules/klever.module": "sdk/modules/klever.module.ts",
  "sdk/modules/ledger.module": "sdk/modules/ledger.module.ts",
  "sdk/modules/locker.module": "sdk/modules/locker.module.ts",
  "sdk/modules/lobstr.module": "sdk/modules/lobstr.module.ts",
  "sdk/modules/metamask.module": "sdk/modules/metamask.module.ts",
  "sdk/modules/noir.module": "sdk/modules/noir.module.ts",
  "sdk/modules/onekey.module": "sdk/modules/onekey.module.ts",
  "sdk/modules/rabet.module": "sdk/modules/rabet.module.ts",
  "sdk/modules/scopuly.module": "sdk/modules/scopuly.module.ts",
  "sdk/modules/trezor.module": "sdk/modules/trezor.module.ts",
  "sdk/modules/wallet-connect.module": "sdk/modules/wallet-connect.module.ts",
  "sdk/modules/xbull.module": "sdk/modules/xbull.module.ts",
  "sdk/modules/xbull-v2.module": "sdk/modules/xbull-v2.module.ts",
  "sdk/modules/cactuslink.module": "sdk/modules/cactuslink.module.ts",
  "sdk/modules/dcent.module": "sdk/modules/dcent.module.ts",
  "sdk/modules/utils": "sdk/modules/utils.ts",
};

export default defineConfig({
  entry: entries,
  outDir: "dist",
  format: ["esm", "cjs"],
  target: "es2022",
  // Bundle each entry; shared code is split into shared ESM chunks (like DNT
  // did). CommonJS entries are self-contained per entry point.
  splitting: true,
  sourcemap: true,
  clean: true,
  // Dependencies and peer dependencies from package.json stay external.
  external: [],
});
