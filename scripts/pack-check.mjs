import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { getPublishDirectory, readPublicPackages, ROOT_DIR } from "./public-packages.mjs";

function walk(directory) {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

function validatePackage(pkg) {
  const failures = [];
  if (typeof pkg.manifest.scripts?.["pack:check"] !== "string") {
    failures.push(`${pkg.name} has no pack:check script`);
  }
  if (pkg.manifest.publishConfig?.access !== "public") {
    failures.push(`${pkg.name} must set publishConfig.access to public`);
  }

  const publishDir = getPublishDirectory(pkg);
  for (const file of ["package.json", "README.md", "LICENSE"]) {
    if (!existsSync(join(publishDir, file))) {
      failures.push(`${pkg.name} is missing ${relative(ROOT_DIR, join(publishDir, file))}; build the package first`);
    }
  }

  // Angular is the only package published from generated output. Its output
  // must never accidentally include source or test TypeScript files.
  if (pkg.manifest.publishConfig?.directory && existsSync(publishDir)) {
    for (const path of walk(publishDir)) {
      const relativePath = relative(publishDir, path).replaceAll("\\", "/");
      const isRawTypeScript = /\.tsx?$/.test(path) && !/\.d\.(?:ts|cts|mts)$/.test(path);
      if (isRawTypeScript || /^(?:src|test|tests)\//.test(relativePath)) {
        failures.push(`${pkg.name} generated publish directory contains ${relativePath}`);
      }
    }
  }

  return failures;
}

export function validatePublicPackages() {
  const packages = readPublicPackages();
  const failures = packages.flatMap(validatePackage);
  if (failures.length > 0) {
    throw new Error(`Public package validation failed:\n- ${failures.join("\n- ")}`);
  }
  return packages;
}

function runPackageChecks() {
  // Validate every script before running any of them. Unlike a recursive pnpm
  // invocation, a package without pack:check is a hard failure, never a skip.
  const packages = validatePublicPackages();
  for (const pkg of packages) {
    console.log(`\nRunning pack:check for ${pkg.name}`);
    const result = spawnSync("pnpm", ["pack:check"], {
      cwd: pkg.dir,
      stdio: "inherit",
      env: process.env,
    });
    if (result.error) throw result.error;
    if (result.status !== 0) {
      process.exitCode = result.status ?? 1;
      return;
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    runPackageChecks();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
