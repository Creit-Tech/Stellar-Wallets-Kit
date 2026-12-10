import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CANONICAL_KIT_NAME, getLegacyKitCandidate, LEGACY_KIT_NAME, packMirroredLegacyKit } from "./legacy-kit.mjs";
import { getPublishDirectory, isPrereleaseVersion, readPublicPackages } from "./public-packages.mjs";

function commandFailure(command, args, result) {
  const status = result.status === null ? `signal ${result.signal ?? "unknown"}` : `status ${result.status}`;
  const output = [
    result.stdout ? `stdout:\n${result.stdout.trimEnd()}` : "",
    result.stderr ? `stderr:\n${result.stderr.trimEnd()}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  const cause = result.error ? ` (${result.error.message})` : "";
  return new Error(`${command} ${args.join(" ")} failed with ${status}${cause}.${output ? `\n${output}` : ""}`, {
    cause: result.error,
  });
}

export function legacyMirrorPublishEnvironment(environment = process.env) {
  // Canonical workspace packages receive CI provenance through Changesets. The
  // legacy package is a locally rewritten tarball, so attest its canonical
  // source rather than mixing provenance behavior across local/CI publishes.
  return { ...environment, NPM_CONFIG_PROVENANCE: "false", npm_config_provenance: "false" };
}

function run(command, args, { cwd, capture = false, env = process.env } = {}) {
  const result = spawnSync(command, args, {
    cwd,
    env,
    encoding: capture ? "utf8" : undefined,
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
    maxBuffer: 20 * 1024 * 1024,
  });
  if (result.error || result.status !== 0) throw commandFailure(command, args, result);
  return result;
}

/**
 * release.mjs calls this only after independently confirming that the exact
 * canonical kit name and version are present in npm. This command deliberately
 * does not repeat that canonical registry check: it mirrors the local packed
 * artifact, publishes the legacy name, then verifies that exact legacy version.
 */
export function publishLegacyKit({ packages = readPublicPackages(), logger = console } = {}) {
  const kit = packages.find(({ name }) => name === CANONICAL_KIT_NAME);
  const candidate = getLegacyKitCandidate(packages);
  if (!kit || !candidate) throw new Error(`Unable to find the canonical ${CANONICAL_KIT_NAME} package.`);

  const temporaryBase = join(tmpdir(), "opencode");
  mkdirSync(temporaryBase, { recursive: true });
  const temporaryDirectory = mkdtempSync(join(temporaryBase, "swk-legacy-kit-"));
  try {
    const { tarball } = packMirroredLegacyKit({
      kitDirectory: getPublishDirectory(kit),
      workDirectory: join(temporaryDirectory, "work"),
      packDestination: join(temporaryDirectory, "tarballs"),
    });
    const tag = isPrereleaseVersion(candidate.version) ? "next" : "latest";
    logger.log(`Publishing ${LEGACY_KIT_NAME}@${candidate.version} on the ${tag} tag from ${tarball}.`);
    run("npm", ["publish", tarball, "--access", "public", "--tag", tag], {
      cwd: temporaryDirectory,
      env: legacyMirrorPublishEnvironment(),
    });

    const verification = run("npm", ["view", `${LEGACY_KIT_NAME}@${candidate.version}`, "version"], {
      cwd: temporaryDirectory,
      capture: true,
    });
    const publishedVersion = verification.stdout.trim();
    if (publishedVersion !== candidate.version) {
      throw new Error(
        `Legacy kit registry verification failed: expected ${candidate.version}, npm returned ` +
          `${publishedVersion || "<empty output>"}.`,
      );
    }
    logger.log(`Verified ${LEGACY_KIT_NAME}@${publishedVersion} in npm.`);
    return { ...candidate, tarball, tag };
  } finally {
    if (process.env.SWK_LEGACY_PACK_KEEP === "1") {
      logger.log(`Keeping legacy kit pack directory: ${temporaryDirectory}`);
    } else {
      rmSync(temporaryDirectory, { recursive: true, force: true });
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length > 2) throw new Error("publish-legacy-kit.mjs does not accept command-line arguments.");
    publishLegacyKit();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
