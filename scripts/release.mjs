import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { getPrereleaseTag, isPrereleaseVersion, readPublicPackages, ROOT_DIR } from "./public-packages.mjs";
import { CANONICAL_KIT_NAME, getLegacyKitCandidate, LEGACY_KIT_NAME } from "./legacy-kit.mjs";

function liveCommand(command, args, { cwd = ROOT_DIR, capture = false } = {}) {
  return new Promise((resolveCommand, rejectCommand) => {
    const child = spawn(command, args, {
      cwd,
      env: process.env,
      stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
    });
    let stdout = "";
    let stderr = "";
    if (capture) {
      child.stdout.setEncoding("utf8");
      child.stderr.setEncoding("utf8");
      child.stdout.on("data", (chunk) => (stdout += chunk));
      child.stderr.on("data", (chunk) => (stderr += chunk));
    }
    child.on("error", rejectCommand);
    child.on("close", (status) => resolveCommand({ status: status ?? 1, stdout, stderr }));
  });
}

function normalizeVersions(versions) {
  if (Array.isArray(versions)) return versions;
  return typeof versions === "string" ? [versions] : [];
}

export function normalizeRegistryState(value = {}) {
  return {
    tags: value["dist-tags"] && typeof value["dist-tags"] === "object" ? value["dist-tags"] : {},
    versions: normalizeVersions(value.versions),
  };
}

function createLiveRegistry(logger) {
  async function snapshot(name) {
    const result = await liveCommand("npm", ["view", name, "dist-tags", "versions", "--json"], { capture: true });
    if (result.status !== 0) {
      // A package with no registry presence yet has no stable latest tag to
      // preserve. Changesets remains responsible for the actual first publish.
      if (/\bE404\b/.test(result.stderr)) return normalizeRegistryState();
      throw new Error(`Unable to read registry state for ${name}: ${result.stderr || result.stdout}`);
    }
    try {
      return normalizeRegistryState(JSON.parse(result.stdout));
    } catch {
      throw new Error(`npm returned invalid registry JSON for ${name}.`);
    }
  }

  return {
    snapshot,
    async addTag(name, version, tag) {
      const result = await liveCommand("npm", ["dist-tag", "add", `${name}@${version}`, tag]);
      if (result.status !== 0) throw new Error(`Failed to set ${tag} for ${name}@${version}.`);
    },
    async removeTag(name, tag) {
      const result = await liveCommand("npm", ["dist-tag", "rm", name, tag]);
      if (result.status !== 0) throw new Error(`Failed to remove ${tag} from ${name}.`);
    },
    logger,
  };
}

function compareStableVersions(left, right) {
  const leftParts = left.split("-")[0].split("+")[0].split(".").map(Number);
  const rightParts = right.split("-")[0].split("+")[0].split(".").map(Number);
  for (let index = 0; index < 3; index += 1) {
    if (leftParts[index] !== rightParts[index]) return leftParts[index] - rightParts[index];
  }
  return 0;
}

function latestStableReplacement(before, after) {
  const previousLatest = before.tags.latest;
  if (
    typeof previousLatest === "string" &&
    !isPrereleaseVersion(previousLatest) &&
    after.versions.includes(previousLatest)
  ) {
    return previousLatest;
  }
  return after.versions
    .filter((version) => !isPrereleaseVersion(version))
    .sort(compareStableVersions)
    .at(-1);
}

function hasStableVersion(before, after) {
  return [before, after].some((state) => state.versions.some((version) => !isPrereleaseVersion(version)));
}

/**
 * Return an ordered, deterministic tag repair plan for one newly published
 * prerelease. No mutable dist-tag is changed unless the exact prerelease is
 * visible in the registry snapshot taken after publication.
 */
export function planPrereleaseRetag({ name, version, prereleaseTag, before, after }) {
  if (!isPrereleaseVersion(version)) throw new Error(`${name}@${version} is not a prerelease.`);
  if (!after.versions.includes(version)) throw new Error(`${name}@${version} is not present in the registry.`);

  const actions = [];
  if (after.tags.next !== version) actions.push({ type: "add", name, version, tag: "next" });

  // npm/Changesets can assign latest on a first prerelease or a registry with
  // prereleases only. Restore a stable release whenever one exists. npm
  // requires every package to have latest, however, so a prerelease-only
  // package must keep that tag until its first stable release is published.
  if (typeof after.tags.latest === "string" && isPrereleaseVersion(after.tags.latest)) {
    const replacement = latestStableReplacement(before, after);
    if (replacement) actions.push({ type: "add", name, version: replacement, tag: "latest" });
  }

  // Version identifiers remain beta/rc, but prerelease consumers have one
  // documented channel: next. Do not remove an older beta/rc tag target.
  if (
    prereleaseTag &&
    prereleaseTag !== "next" &&
    prereleaseTag !== "latest" &&
    after.tags[prereleaseTag] === version
  ) {
    actions.push({ type: "remove", name, tag: prereleaseTag });
  }

  return actions;
}

async function applyRetagPlan(candidate, before, after, registry, logger) {
  const actions = planPrereleaseRetag({ ...candidate, before, after });
  if (
    typeof after.tags.latest === "string" &&
    isPrereleaseVersion(after.tags.latest) &&
    !hasStableVersion(before, after)
  ) {
    logger.log(
      `No stable ${candidate.name} release exists; keeping npm's required latest tag on ${after.tags.latest}.`,
    );
  }
  for (const action of actions) {
    logger.log(
      action.type === "add"
        ? `Retagging ${action.name}@${action.version} as ${action.tag}`
        : `Removing accidental ${action.tag} dist-tag from ${action.name}`,
    );
    if (action.type === "add") await registry.addTag(action.name, action.version, action.tag);
    else await registry.removeTag(action.name, action.tag);
  }

  const verified = await registry.snapshot(candidate.name);
  if (verified.tags.next !== candidate.version) {
    throw new Error(`Verification failed: ${candidate.name} next does not point to ${candidate.version}.`);
  }
  if (
    typeof verified.tags.latest === "string" &&
    isPrereleaseVersion(verified.tags.latest) &&
    hasStableVersion(before, after)
  ) {
    throw new Error(
      `Verification failed: ${candidate.name} latest points to a prerelease despite a stable version being available.`,
    );
  }
  if (candidate.prereleaseTag && verified.tags[candidate.prereleaseTag] === candidate.version) {
    throw new Error(`Verification failed: ${candidate.name} ${candidate.prereleaseTag} tag was not removed.`);
  }
  return actions;
}

function parseArguments(argv) {
  const allowed = new Set(["--dry-run", "--repair-tags"]);
  for (const argument of argv) {
    if (!allowed.has(argument)) throw new Error(`Unknown argument ${argument}; use --dry-run or --repair-tags.`);
  }
  return { dryRun: argv.includes("--dry-run"), repairTags: argv.includes("--repair-tags") };
}

export async function runRelease({
  argv = [],
  packages = readPublicPackages(),
  runCommand = liveCommand,
  registry,
  logger = console,
} = {}) {
  const { dryRun, repairTags } = parseArguments(argv);
  const candidates = packages
    .filter((pkg) => isPrereleaseVersion(pkg.version))
    .map((pkg) => ({
      name: pkg.name,
      version: pkg.version,
      prereleaseTag: getPrereleaseTag(pkg.version),
    }));
  const legacyKit = getLegacyKitCandidate(packages);
  if (legacyKit?.prereleaseTag) candidates.push(legacyKit);

  if (dryRun) {
    logger.log("DRY RUN: no registry queries, package publication, git tags, or dist-tag changes will be performed.");
    logger.log("Would run Changesets native publish: pnpm exec changeset publish");
    if (legacyKit) {
      logger.log(
        `After confirming ${CANONICAL_KIT_NAME}@${legacyKit.version} in npm, would publish a mirrored tarball as ` +
          `${LEGACY_KIT_NAME}@${legacyKit.version} on ${legacyKit.prereleaseTag ? "next" : "latest"}.`,
      );
    }
    for (const candidate of candidates) {
      logger.log(
        `After registry-confirmed publication, would set ${candidate.name}@${candidate.version} on next, ` +
          `protect latest, and remove a matching ${candidate.prereleaseTag} tag.`,
      );
    }
    if (candidates.length === 0)
      logger.log("No local prereleases found; Changesets would use the stable latest channel.");
    if (repairTags) logger.log("Repair mode would also retag already-published local prereleases after verification.");
    return { dryRun: true, candidates, retagged: [] };
  }

  registry ??= createLiveRegistry(logger);
  const before = new Map();
  for (const candidate of candidates) {
    before.set(candidate.name, await registry.snapshot(candidate.name));
  }
  const legacyBefore = legacyKit
    ? (before.get(legacyKit.name) ?? (await registry.snapshot(legacyKit.name)))
    : undefined;

  // Deliberately no custom --tag: Changesets disallows it in pre mode. The
  // registry before/after snapshots tell us exactly which versions it really
  // published, without scraping terminal output or guessing on a no-op rerun.
  const publishResult = await runCommand("pnpm", ["exec", "changeset", "publish"], { cwd: ROOT_DIR });
  const publishStatus = typeof publishResult === "number" ? publishResult : publishResult.status;

  let mirrorStatus = 0;
  let mirrorFailure = "";
  if (legacyKit && legacyBefore && publishStatus === 0 && !legacyBefore.versions.includes(legacyKit.version)) {
    // Never publish the legacy name for source that is not already available
    // under its canonical name. A rerun repairs an earlier missing mirror.
    const canonicalRegistry = await registry.snapshot(CANONICAL_KIT_NAME);
    if (!canonicalRegistry.versions.includes(legacyKit.version)) {
      mirrorStatus = 1;
      mirrorFailure = `${CANONICAL_KIT_NAME}@${legacyKit.version} was not confirmed in npm`;
    } else {
      const mirrorResult = await runCommand("node", ["scripts/publish-legacy-kit.mjs"], { cwd: ROOT_DIR });
      mirrorStatus = typeof mirrorResult === "number" ? mirrorResult : mirrorResult.status;
      if (mirrorStatus !== 0) mirrorFailure = `the mirror command exited with status ${mirrorStatus}`;
    }
  }

  const newlyPublished = [];
  const missing = [];
  for (const candidate of candidates) {
    const previous = before.get(candidate.name);
    const current = await registry.snapshot(candidate.name);
    const existedBefore = previous.versions.includes(candidate.version);
    const existsAfter = current.versions.includes(candidate.version);
    if ((repairTags || !existedBefore) && existsAfter) {
      newlyPublished.push({ candidate, before: previous, after: current });
    } else if (!existedBefore && !existsAfter) {
      missing.push(`${candidate.name}@${candidate.version}`);
    }
  }

  // If native publishing partially succeeded, repair tags only for versions
  // independently confirmed by the post-publish registry snapshots, then keep
  // the original failure status. Dry runs never reach this code.
  const retagged = [];
  for (const entry of newlyPublished) {
    const actions = await applyRetagPlan(entry.candidate, entry.before, entry.after, registry, logger);
    retagged.push({ ...entry.candidate, actions });
  }

  if (publishStatus !== 0) {
    throw new Error(
      `Changesets publish failed with status ${publishStatus}. ` +
        "Only registry-confirmed successful prereleases were retagged; inspect npm before retrying.",
    );
  }
  if (mirrorStatus !== 0) {
    throw new Error(
      `Legacy kit mirror publication failed: ${mirrorFailure || "unknown mirror error"}. ` +
        "The canonical release was not rolled back; rerun release:publish after inspecting npm.",
    );
  }
  if (missing.length > 0) {
    throw new Error(`Changesets exited successfully but these versions are absent from npm: ${missing.join(", ")}.`);
  }
  if (retagged.length === 0) {
    logger.log("No newly published prereleases require retagging.");
  }
  return { dryRun: false, candidates, retagged };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runRelease({ argv: process.argv.slice(2) }).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
