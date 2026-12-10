import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { getPrereleaseTag } from "./public-packages.mjs";

export const CANONICAL_KIT_NAME = "@stellar-wallets-kit/kit";
export const LEGACY_KIT_NAME = "@creit.tech/stellar-wallets-kit";

const CORE_NAME = "@stellar-wallets-kit/core";
const MODULES_NAME = "@stellar-wallets-kit/modules";

export function getLegacyKitCandidate(packages) {
  const kit = packages.find(({ name }) => name === CANONICAL_KIT_NAME);
  if (!kit) return undefined;
  return {
    name: LEGACY_KIT_NAME,
    version: kit.version,
    prereleaseTag: getPrereleaseTag(kit.version),
  };
}

function run(command, args, { cwd } = {}) {
  const result = spawnSync(command, args, {
    cwd,
    env: process.env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 20 * 1024 * 1024,
  });
  if (result.error || result.status !== 0) {
    const status = result.status === null ? `signal ${result.signal ?? "unknown"}` : `status ${result.status}`;
    const output = [
      result.stdout ? `stdout:\n${result.stdout.trimEnd()}` : "",
      result.stderr ? `stderr:\n${result.stderr.trimEnd()}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    const cause = result.error ? ` (${result.error.message})` : "";
    throw new Error(`${command} ${args.join(" ")} failed with ${status}${cause}.${output ? `\n${output}` : ""}`, {
      cause: result.error,
    });
  }
  return result;
}

function tarballsIn(directory) {
  return readdirSync(directory).filter((file) => file.endsWith(".tgz"));
}

function packPackage(packageDirectory, packDestination) {
  mkdirSync(packDestination, { recursive: true });
  const before = new Set(tarballsIn(packDestination));
  run("pnpm", ["pack", "--pack-destination", packDestination], { cwd: packageDirectory });
  const created = tarballsIn(packDestination).filter((file) => !before.has(file));
  if (created.length !== 1) {
    throw new Error(
      `Expected pnpm pack in ${packageDirectory} to create exactly one new tarball in ${packDestination}; ` +
        `found ${created.length === 0 ? "none" : created.join(", ")}.`,
    );
  }
  return resolve(packDestination, created[0]);
}

function readPackedFile(tarball, path) {
  return run("tar", ["-xOf", tarball, path]).stdout;
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validateCanonicalManifest(manifest, manifestPath) {
  if (manifest.name !== CANONICAL_KIT_NAME) {
    throw new Error(`${manifestPath} must name ${CANONICAL_KIT_NAME}; found ${manifest.name ?? "<missing>"}.`);
  }
  if (typeof manifest.version !== "string" || manifest.version.length === 0) {
    throw new Error(`${manifestPath} must contain a version.`);
  }
  if (!isRecord(manifest.exports) || Object.keys(manifest.exports).length === 0) {
    throw new Error(`${manifestPath} must contain the canonical kit export map.`);
  }
  if (!isRecord(manifest.dependencies)) {
    throw new Error(`${manifestPath} must contain the canonical kit dependencies.`);
  }
  for (const name of [CORE_NAME, MODULES_NAME]) {
    if (typeof manifest.dependencies[name] !== "string" || manifest.dependencies[name].length === 0) {
      throw new Error(`${manifestPath} must preserve the ${name} dependency range.`);
    }
  }
}

function validateMirroredManifest(canonical, mirrored) {
  if (mirrored.name !== LEGACY_KIT_NAME) {
    throw new Error(`Repacked legacy kit must name ${LEGACY_KIT_NAME}; found ${mirrored.name ?? "<missing>"}.`);
  }
  if (mirrored.version !== canonical.version) {
    throw new Error("Repacked legacy kit version differs from the canonical packed version.");
  }
  if (!isDeepStrictEqual(mirrored.exports, canonical.exports)) {
    throw new Error("Repacked legacy kit export map differs from the canonical packed export map.");
  }
  if (!isDeepStrictEqual(mirrored.dependencies, canonical.dependencies)) {
    throw new Error("Repacked legacy kit dependencies differ from the canonical packed dependency ranges.");
  }
  if (!isDeepStrictEqual(mirrored, { ...canonical, name: LEGACY_KIT_NAME })) {
    throw new Error("Repacked legacy kit manifest differs from the canonical manifest beyond its package name.");
  }
}

/**
 * Rewrite only the packed package identity and its default-package README
 * references. All executable files, declarations, and export targets come
 * directly from the canonical tarball; no parallel legacy source tree exists.
 */
export function mirrorLegacyKitTarball({ canonicalTarball, workDirectory, packDestination }) {
  canonicalTarball = resolve(canonicalTarball);
  workDirectory = resolve(workDirectory);
  packDestination = resolve(packDestination);
  mkdirSync(workDirectory, { recursive: true });
  mkdirSync(packDestination, { recursive: true });

  run("tar", ["-xzf", canonicalTarball, "-C", workDirectory]);
  const packageDir = resolve(workDirectory, "package");
  const manifestPath = resolve(packageDir, "package.json");
  if (!existsSync(manifestPath)) {
    throw new Error(`${canonicalTarball} does not contain package/package.json.`);
  }

  const canonicalManifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  validateCanonicalManifest(canonicalManifest, manifestPath);

  const readmePath = resolve(packageDir, "README.md");
  if (!existsSync(readmePath)) throw new Error(`${canonicalTarball} does not contain package/README.md.`);
  const canonicalReadme = readFileSync(readmePath, "utf8");
  const legacyReadme = canonicalReadme.replaceAll(CANONICAL_KIT_NAME, LEGACY_KIT_NAME);

  writeFileSync(manifestPath, `${JSON.stringify({ ...canonicalManifest, name: LEGACY_KIT_NAME }, null, 2)}\n`);
  writeFileSync(readmePath, legacyReadme);

  const tarball = packPackage(packageDir, packDestination);
  const packedManifest = readPackedFile(tarball, "package/package.json");
  let manifest;
  try {
    manifest = JSON.parse(packedManifest);
  } catch (error) {
    throw new Error(`Repacked legacy kit ${tarball} contains invalid manifest JSON.`, { cause: error });
  }
  validateMirroredManifest(canonicalManifest, manifest);
  const packedReadme = readPackedFile(tarball, "package/README.md");
  if (packedReadme !== legacyReadme) {
    throw new Error("Repacked legacy kit README differs from the rewritten canonical README.");
  }
  if (packedReadme.includes(CANONICAL_KIT_NAME)) {
    throw new Error("Repacked legacy kit README still references the canonical default package name.");
  }

  return { tarball, manifest, packageDir };
}

export function packMirroredLegacyKit({ kitDirectory, workDirectory, packDestination }) {
  kitDirectory = resolve(kitDirectory);
  workDirectory = resolve(workDirectory);
  packDestination = resolve(packDestination);
  mkdirSync(workDirectory, { recursive: true });
  const canonicalTarball = packPackage(kitDirectory, packDestination);
  return {
    canonicalTarball,
    ...mirrorLegacyKitTarball({
      canonicalTarball,
      workDirectory: resolve(workDirectory, "canonical-extract"),
      packDestination,
    }),
  };
}
