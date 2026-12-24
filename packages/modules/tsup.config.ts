import { defineConfig } from "tsup";

export const entries: Record<string, string> = {
  index: "index.ts",
  sep60: "sep60.ts",
};

// One entry per wallet, so consumers do not load every integration from the root.
const wallets = [
  "albedo",
  "bitget",
  "fordefi",
  "varial",
  "ghostsig",
  "hana",
  "hotwallet",
  "klever",
  "ledger",
  "locker",
  "lobstr",
  "metamask",
  "nido",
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

for (const wallet of wallets) {
  entries[`wallets/${wallet}`] = `wallets/${wallet}.ts`;
}
entries["wallets/utils"] = "wallets/utils.ts";
entries["wallets/trezor-transform"] = "wallets/trezor-transform.ts";

export default defineConfig({
  entry: entries,
  outDir: "dist",
  format: ["esm", "cjs"],
  target: "es2022",
  splitting: true,
  sourcemap: true,
  clean: true,
});
