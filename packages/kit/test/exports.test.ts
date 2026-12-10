import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { entries } from "../tsup.config.js";

/**
 * The V2 (Deno/JSR) export map, taken verbatim from `src/deno.json` at the
 * start of the V3 migration. The npm package must expose exactly these
 * entry points: the list drifted once before (the MetaMask module was
 * missing from the npm build), so this test exists to make that class of
 * regression impossible.
 */
const V2_EXPORT_PATHS = [
  ".",
  "./components",
  "./state",
  "./types",
  "./sdk",
  "./modules/albedo",
  "./modules/bitget",
  "./modules/fordefi",
  "./modules/freighter",
  "./modules/varial",
  "./modules/ghostsig",
  "./modules/hana",
  "./modules/hotwallet",
  "./modules/klever",
  "./modules/ledger",
  "./modules/locker",
  "./modules/lobstr",
  "./modules/metamask",
  "./modules/noir",
  "./modules/onekey",
  "./modules/rabet",
  "./modules/scopuly",
  "./modules/trezor",
  "./modules/wallet-connect",
  "./modules/xbull",
  "./modules/xbull-v2",
  "./modules/cactuslink",
  "./modules/dcent",
  "./modules/utils",
];

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

it("exposes exactly the V2 export paths (no additions, no omissions)", () => {
  expect(Object.keys(pkg.exports).sort()).toEqual([...V2_EXPORT_PATHS].sort());
});

it("every export entry has types, import and require targets", () => {
  for (const [key, value] of Object.entries<any>(pkg.exports)) {
    const entry = value.import ? value : { import: value, require: value };
    // V3 shape: condition-specific objects with their own types targets.
    expect(entry.import?.types ?? entry.types, `types target missing for ${key} (import)`).toBeTruthy();
    expect(entry.import?.default ?? entry.import, `import target missing for ${key}`).toBeTruthy();
    expect(entry.require?.types ?? entry.types, `types target missing for ${key} (require)`).toBeTruthy();
    expect(entry.require?.default ?? entry.require, `require target missing for ${key}`).toBeTruthy();
  }
});

it("every built entry maps to a declared export target", () => {
  const exportTargets = new Set<string>();
  for (const value of Object.values<any>(pkg.exports)) {
    const entry = value.import ? value : { import: value, require: value };
    const importTarget: string = entry.import?.default ?? entry.import;
    const requireTarget: string = entry.require?.default ?? entry.require;
    exportTargets.add(importTarget.replace(/^\.\/dist\//, ""));
    exportTargets.add(requireTarget.replace(/^\.\/dist\//, "").replace(/\.cjs$/, ".js"));
  }
  const built = new Set(Object.keys(entries).map((key) => `${key}.js`));
  expect([...built].sort()).toEqual([...exportTargets].sort());
});

it("every ./modules/* compat entry maps to a real module package subpath", () => {
  const modulesPkg = JSON.parse(readFileSync(new URL("../../modules/package.json", import.meta.url), "utf8"));

  for (const [key, value] of Object.entries<any>(pkg.exports)) {
    if (!key.startsWith("./modules/")) continue;
    const importTarget: string = value.import?.default ?? value.import;
    // The kit's ESM target re-exports from the modules package; resolve the
    // re-export file and check the subpath it points at exists.
    const source = readFileSync(
      new URL(`../${importTarget.replace(/^\.\/dist\//, "").replace(/\.js$/, ".ts")}`, import.meta.url),
      "utf8",
    );
    const match = source.match(/from "([^"]+)"/);
    expect(match, `compat entry ${key} must re-export from the modules package`).toBeTruthy();
    expect(match![1].startsWith(`${modulesPkg.name}/wallets/`)).toBe(true);
    const subpath = `./${match![1].slice(modulesPkg.name.length + 1)}`;
    expect(
      modulesPkg.exports[subpath],
      `modules package is missing the ${subpath} subpath used by ${key}`,
    ).toBeTruthy();
  }
});
