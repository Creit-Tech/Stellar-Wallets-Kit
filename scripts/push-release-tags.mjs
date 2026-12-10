import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readPublicPackages, ROOT_DIR } from "./public-packages.mjs";

const REMOTE = "origin";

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

function commandStatus(result) {
  return typeof result === "number" ? result : result.status;
}

function parseArguments(argv) {
  for (const argument of argv) {
    if (argument !== "--dry-run") throw new Error(`Unknown argument ${argument}; use --dry-run.`);
  }
  return { dryRun: argv.includes("--dry-run") };
}

/**
 * Push only the canonical tags Changesets created locally during publish.
 * Every current package version and local tag is verified before the first
 * push. Use this after a local publish; changesets/action handles this in CI.
 */
export async function pushReleaseTags({
  argv = [],
  packages = readPublicPackages(),
  runCommand = liveCommand,
  logger = console,
} = {}) {
  const { dryRun } = parseArguments(argv);
  const releases = [];

  for (const pkg of packages) {
    const name = pkg.name;
    const version = pkg.version;
    const tag = `${name}@${version}`;
    const expectedSpecifier = `${name}@${version}`;
    const registryResult = await runCommand("npm", ["view", expectedSpecifier, "version"], {
      cwd: ROOT_DIR,
      capture: true,
    });
    if (commandStatus(registryResult) !== 0 || registryResult.stdout.trim() !== version) {
      throw new Error(
        `Refusing to push ${tag}: ${expectedSpecifier} was not confirmed in npm. ` +
          "Publish and inspect the registry before pushing release tags.",
      );
    }

    const tagResult = await runCommand("git", ["rev-parse", "--verify", `refs/tags/${tag}`], {
      cwd: ROOT_DIR,
      capture: true,
    });
    if (commandStatus(tagResult) !== 0) {
      throw new Error(
        `Refusing to push ${tag}: the local tag does not exist. ` +
          "Changesets creates canonical tags after a successful publish; do not create substitute tags.",
      );
    }
    releases.push({ name, version, tag });
  }

  for (const release of releases) {
    logger.log(`${dryRun ? "Would push" : "Pushing"} ${release.tag} to ${REMOTE}`);
    if (!dryRun) {
      const refspec = `refs/tags/${release.tag}:refs/tags/${release.tag}`;
      const result = await runCommand("git", ["push", REMOTE, refspec], { cwd: ROOT_DIR });
      if (commandStatus(result) !== 0) {
        throw new Error(`Failed to push ${release.tag} to ${REMOTE}; inspect the remote before retrying.`);
      }
    }
  }

  logger.log(
    `${dryRun ? "Verified" : "Pushed"} ${releases.length} canonical release tags. ` +
      "No other local tags were included and no GitHub releases were created.",
  );
  return { dryRun, releases };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  pushReleaseTags({ argv: process.argv.slice(2) }).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
