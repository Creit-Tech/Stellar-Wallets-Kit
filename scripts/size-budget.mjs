import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { ROOT_DIR } from "./public-packages.mjs";
import { packMirroredLegacyKit } from "./legacy-kit.mjs";

const BASELINE = resolve(ROOT_DIR, "size-baselines.json");
const ENTRIES = {
  "default-root": "packages/kit/dist/index.js",
  "default-modules": "packages/modules/dist/index.js",
  sep60: "packages/sep60/dist/index.js",
  "wallet-connect": "packages/modules/dist/wallets/wallet-connect.js",
  ledger: "packages/modules/dist/wallets/ledger.js",
  trezor: "packages/modules/dist/wallets/trezor.js",
};

function entryGraph(entry) {
  const files = new Set();
  const visit = (file) => {
    const absolute = resolve(file);
    if (files.has(absolute) || !existsSync(absolute)) return;
    files.add(absolute);
    const source = readFileSync(absolute, "utf8");
    const imports = [
      ...source.matchAll(/(?:import|export)[\s\S]*?from\s*["'](\.{1,2}\/[^"']+)["']/g),
      ...source.matchAll(/import\s*["'](\.{1,2}\/[^"']+)["']/g),
      ...source.matchAll(/import\s*\(\s*["'](\.{1,2}\/[^"']+)["']\s*\)/g),
    ];
    for (const match of imports) visit(resolve(dirname(absolute), match[1]));
  };
  visit(entry);
  return [...files];
}

export function measureEntry(entry) {
  const graph = entryGraph(entry);
  return {
    rawBytes: graph.reduce((total, file) => total + statSync(file).size, 0),
    gzipBytes: graph.reduce((total, file) => total + gzipSync(readFileSync(file)).length, 0),
    fileCount: graph.length,
  };
}

function pack(packageDirectory, destination) {
  const before = new Set(readdirSync(destination));
  const result = spawnSync("pnpm", ["pack", "--pack-destination", destination], {
    cwd: packageDirectory,
    stdio: "ignore",
  });
  if (result.status !== 0) throw new Error(`Unable to measure package tarball in ${packageDirectory}.`);
  const created = readdirSync(destination).filter((file) => file.endsWith(".tgz") && !before.has(file));
  if (created.length !== 1) throw new Error(`Expected one tarball in ${packageDirectory}.`);
  return statSync(join(destination, created[0])).size;
}

export function currentSizeReport() {
  const temporary = mkdtempSync(join(tmpdir(), "swk-size-"));
  try {
    return {
      entries: Object.fromEntries(
        Object.entries(ENTRIES).map(([name, entry]) => [name, measureEntry(resolve(ROOT_DIR, entry))]),
      ),
      tarballs: {
        core: pack(resolve(ROOT_DIR, "packages/core"), temporary),
        modules: pack(resolve(ROOT_DIR, "packages/modules"), temporary),
        sep60: pack(resolve(ROOT_DIR, "packages/sep60"), temporary),
        kit: pack(resolve(ROOT_DIR, "packages/kit"), temporary),
        legacy: statSync(
          packMirroredLegacyKit({
            kitDirectory: resolve(ROOT_DIR, "packages/kit"),
            workDirectory: join(temporary, "legacy-mirror"),
            packDestination: join(temporary, "legacy-tarballs"),
          }).tarball,
        ).size,
        react: pack(resolve(ROOT_DIR, "packages/react"), temporary),
        angular: pack(resolve(ROOT_DIR, "packages/angular"), temporary),
      },
    };
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

function allowed(baseline, multiplier, overhead) {
  return Math.max(Math.ceil(baseline * multiplier), baseline + overhead);
}

export function sizeViolations(current, baseline) {
  const failures = [];
  for (const [name, actual] of Object.entries(current.entries)) {
    const expected = baseline.entries[name];
    if (!expected) {
      failures.push(`${name} has no baseline`);
      continue;
    }
    if (actual.rawBytes > allowed(expected.rawBytes, 1.1, 2048)) failures.push(`${name} raw budget exceeded`);
    if (actual.gzipBytes > allowed(expected.gzipBytes, 1.1, 512)) failures.push(`${name} gzip budget exceeded`);
  }
  for (const [name, actual] of Object.entries(current.tarballs)) {
    if (actual > allowed(baseline.tarballs[name] ?? 0, 1.15, 8192)) failures.push(`${name} tarball budget exceeded`);
  }
  return failures;
}

function main() {
  const update = process.argv.includes("--update-baseline");
  const current = currentSizeReport();
  if (update) {
    const baseline = {
      version: 1,
      description:
        "V3 owned ESM import-graph raw/gzip bytes and packed tarball bytes. Vendor implementations externalized by the build are represented by dependency/package checks, not double-counted here. This is a new V3 baseline, not a fabricated V2 comparison.",
      entries: current.entries,
      tarballs: current.tarballs,
    };
    writeFileSync(BASELINE, `${JSON.stringify(baseline, null, 2)}\n`);
    console.log(`Updated ${BASELINE}`);
    return;
  }
  if (!existsSync(BASELINE)) throw new Error("Run pnpm size:update after establishing the V3 size baseline.");
  const failures = sizeViolations(current, JSON.parse(readFileSync(BASELINE, "utf8")));
  for (const [name, metrics] of Object.entries(current.entries)) {
    console.log(`${name}: ${metrics.rawBytes} raw / ${metrics.gzipBytes} gzip (${metrics.fileCount} owned files)`);
  }
  for (const [name, bytes] of Object.entries(current.tarballs)) console.log(`${name} tarball: ${bytes} bytes`);
  if (failures.length) throw new Error(failures.join("\n"));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
