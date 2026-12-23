import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// Keep the external fixtures on the same security-patched transitive versions
// as the workspace, rather than accepting the oldest allowed vendor versions.
export const SECURITY_OVERRIDES = {
  axios: "^1.20.0",
  postcss: "^8.5.18",
  sharp: "^0.35.5",
  zod: "^4.6.6",
};

const DEFINITIONS = [
  ["core", "@stellar-wallets-kit/core"],
  ["modules", "@stellar-wallets-kit/modules"],
  ["sep60", "@stellar-wallets-kit/sep60"],
  ["kit", "@stellar-wallets-kit/kit"],
  ["react", "@stellar-wallets-kit/react"],
  ["angular", "@stellar-wallets-kit/angular"],
];

/** The explicit public allowlist is shared by package checks and release tooling. */
export function readPublicPackages(rootDir = ROOT_DIR) {
  return DEFINITIONS.map(([directory, expectedName]) => {
    const dir = resolve(rootDir, "packages", directory);
    const manifestPath = resolve(dir, "package.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));

    if (manifest.name !== expectedName) {
      throw new Error(`${manifestPath} must name ${expectedName}; found ${manifest.name ?? "<missing>"}.`);
    }
    if (manifest.private === true) {
      throw new Error(`${expectedName} is in the public release allowlist but is marked private.`);
    }

    return {
      directory,
      dir,
      manifestPath,
      manifest,
      name: manifest.name,
      version: manifest.version,
    };
  });
}

export function getPublishDirectory(pkg) {
  return resolve(pkg.dir, pkg.manifest.publishConfig?.directory ?? ".");
}

export function isPrereleaseVersion(version) {
  return /^\d+\.\d+\.\d+-[0-9A-Za-z-]/.test(version);
}

export function getPrereleaseTag(version) {
  if (!isPrereleaseVersion(version)) return undefined;
  return version.slice(version.indexOf("-") + 1).split(".")[0];
}
