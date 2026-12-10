import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readPublicPackages, ROOT_DIR, SECURITY_OVERRIDES } from "./public-packages.mjs";
import { LEGACY_KIT_NAME, mirrorLegacyKitTarball } from "./legacy-kit.mjs";

const packageManager = JSON.parse(readFileSync(resolve(ROOT_DIR, "package.json"), "utf8")).packageManager;

function run(command, args, { cwd = ROOT_DIR, capture = false } = {}) {
  if (command === "pnpm") {
    command = "corepack";
    args = [`pnpm@${packageManager.split("@").at(-1)}`, ...args];
  }
  if (capture) console.log(`> ${command} ${args.join(" ")}`);
  const result = spawnSync(command, args, {
    cwd,
    env: { CI: "true", ...process.env },
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
    maxBuffer: 20 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    if (capture) process.stderr.write(`${result.stdout ?? ""}${result.stderr ?? ""}`);
    throw new Error(`${command} ${args.join(" ")} failed with status ${result.status ?? "unknown"}.`);
  }
  return result;
}

function publicSpecifier(name, subpath) {
  return subpath === "." ? name : `${name}/${subpath.slice(2)}`;
}

async function inspectTarball(pkg, tarball) {
  const listing = run("tar", ["-tf", tarball], { capture: true }).stdout.trim().split("\n").filter(Boolean);
  for (const required of ["package/package.json", "package/README.md", "package/LICENSE"]) {
    if (!listing.includes(required)) throw new Error(`${pkg.name} tarball is missing ${required}.`);
  }
  const forbidden = listing.find(
    (entry) =>
      /(?:^|\/)package\/(?:src|test|tests)\//.test(entry) ||
      (/\.tsx?$/.test(entry) && !/\.d\.(?:ts|cts|mts)$/.test(entry)),
  );
  if (forbidden) throw new Error(`${pkg.name} tarball contains raw source/test TypeScript: ${forbidden}.`);

  const manifest = JSON.parse(run("tar", ["-xOf", tarball, "package/package.json"], { capture: true }).stdout);
  if (JSON.stringify(manifest).includes("workspace:")) {
    throw new Error(`${pkg.name} packed manifest still contains a workspace: dependency.`);
  }
  if (manifest.name !== pkg.name || manifest.version !== pkg.version) {
    throw new Error(`${pkg.name} packed manifest identity/version does not match its source manifest.`);
  }
  if (pkg.manifest.publishConfig?.directory && listing.some((entry) => entry.startsWith("package/dist/"))) {
    throw new Error(`${pkg.name} tarball contains a nested dist directory instead of generated package contents.`);
  }
  return manifest;
}

async function installFixture(tempDir, records) {
  const fixtureDir = join(tempDir, "fixture");
  const tarballsDir = join(tempDir, "tarballs");
  await mkdir(fixtureDir);
  const dependencies = Object.fromEntries(
    records.map(({ pkg, tarball }) => [pkg.name, `file:${resolve(tarballsDir, tarball)}`]),
  );
  const angular = records.find(({ manifest }) => manifest.name === "@stellar-wallets-kit/angular");
  if (angular) {
    // Raw Node/JIT probing needs the compiler provided by a supported Angular
    // application. Do not silently rely on another transitive package to supply it.
    dependencies["@angular/compiler"] = angular.manifest.peerDependencies["@angular/compiler"];
  }
  await writeFile(
    join(fixtureDir, "package.json"),
    `${JSON.stringify(
      {
        name: "stellar-wallets-kit-packed-probe",
        private: true,
        type: "module",
        dependencies,
      },
      null,
      2,
    )}\n`,
  );
  // Internal workspace ranges must resolve to these same tarballs, never to
  // source packages or previously published registry versions. Current pnpm
  // reads overrides from workspace settings, not package.json's pnpm field.
  await writeFile(
    join(fixtureDir, "pnpm-workspace.yaml"),
    `packages: []\noverrides:\n${Object.entries({ ...SECURITY_OVERRIDES, ...dependencies })
      .map(([name, tarball]) => `  ${JSON.stringify(name)}: ${JSON.stringify(tarball)}`)
      .join("\n")}\n`,
  );
  console.log("Installing the external fixture from packed tarballs (offline cache first)...");
  run(
    "pnpm",
    ["install", "--prefer-offline", "--no-lockfile", "--ignore-scripts", "--config.auto-install-peers=true"],
    { cwd: fixtureDir },
  );
  return fixtureDir;
}

async function writeRuntimeProbes(fixtureDir, records) {
  const esmEntries = records.flatMap(({ pkg, manifest }) =>
    Object.entries(manifest.exports ?? {}).map(([subpath, conditions]) => ({
      specifier: publicSpecifier(pkg.name, subpath),
      json: subpath === "./package.json" || (typeof conditions === "string" && conditions.endsWith(".json")),
    })),
  );
  const cjsEntries = records.flatMap(({ pkg, manifest }) =>
    Object.entries(manifest.exports ?? {})
      .filter(([, conditions]) => typeof conditions === "object" && conditions.require)
      .map(([subpath]) => publicSpecifier(pkg.name, subpath)),
  );

  const legacy = records.find(({ pkg }) => pkg.name === "@creit.tech/stellar-wallets-kit");
  const canonical = records.find(({ pkg }) => pkg.name === "@stellar-wallets-kit/kit");
  let parityEntries = [];
  if (legacy || canonical) {
    if (!legacy || !canonical)
      throw new Error("Both canonical and legacy kit tarballs are required for parity checks.");
    const legacySubpaths = Object.keys(legacy.manifest.exports ?? {}).sort();
    const canonicalSubpaths = Object.keys(canonical.manifest.exports ?? {}).sort();
    if (JSON.stringify(legacySubpaths) !== JSON.stringify(canonicalSubpaths)) {
      throw new Error("The legacy and canonical kit export maps expose different subpaths.");
    }
    parityEntries = legacySubpaths.map((subpath) => ({
      legacy: publicSpecifier(legacy.pkg.name, subpath),
      canonical: publicSpecifier(canonical.pkg.name, subpath),
    }));
  }

  const angularCompiler = records.some(({ manifest }) => manifest.name === "@stellar-wallets-kit/angular")
    ? `await import("@angular/compiler");\n`
    : "";
  const esmSource =
    `${angularCompiler}const entries = ${JSON.stringify(esmEntries)};\n` +
    `for (const { specifier, json } of entries) {\n` +
    `  try {\n` +
    `    await import(specifier, json ? { with: { type: "json" } } : undefined);\n` +
    `    console.log("ESM OK", specifier);\n` +
    `  } catch (error) {\n` +
    `    throw new Error("ESM import failed for " + specifier, { cause: error });\n` +
    `  }\n` +
    `}\n` +
    `const parityEntries = ${JSON.stringify(parityEntries)};\n` +
    `for (const { legacy, canonical } of parityEntries) {\n` +
    `  const [legacyEntry, canonicalEntry] = await Promise.all([import(legacy), import(canonical)]);\n` +
    `  const legacyKeys = Object.keys(legacyEntry).sort();\n` +
    `  const canonicalKeys = Object.keys(canonicalEntry).sort();\n` +
    `  if (JSON.stringify(legacyKeys) !== JSON.stringify(canonicalKeys)) {\n` +
    `    throw new Error("Legacy/canonical named exports differ for " + legacy);\n` +
    `  }\n` +
    `}\n` +
    (parityEntries.length
      ? `const legacyRoot = await import(${JSON.stringify("@creit.tech/stellar-wallets-kit")});\n` +
        `const canonicalRoot = await import(${JSON.stringify("@stellar-wallets-kit/kit")});\n` +
        `if (legacyRoot.StellarWalletsKit.instance !== legacyRoot.getDefaultKit()) throw new Error("Legacy facade/default Kit mismatch");\n` +
        `if (canonicalRoot.StellarWalletsKit.instance !== canonicalRoot.getDefaultKit()) throw new Error("Canonical facade/default Kit mismatch");\n` +
        `console.log("Legacy/canonical ESM export and per-package facade parity passed.");\n`
      : "");
  const cjsSource =
    `const entries = ${JSON.stringify(cjsEntries)};\n` +
    `for (const specifier of entries) {\n` +
    `  try {\n` +
    `    require(specifier);\n` +
    `    console.log("CJS OK", specifier);\n` +
    `  } catch (error) {\n` +
    `    throw new Error("CommonJS require failed for " + specifier, { cause: error });\n` +
    `  }\n` +
    `}\n` +
    `const parityEntries = ${JSON.stringify(parityEntries)};\n` +
    `for (const { legacy, canonical } of parityEntries) {\n` +
    `  const legacyEntry = require(legacy);\n` +
    `  const canonicalEntry = require(canonical);\n` +
    `  const legacyKeys = Object.keys(legacyEntry).sort();\n` +
    `  const canonicalKeys = Object.keys(canonicalEntry).sort();\n` +
    `  if (JSON.stringify(legacyKeys) !== JSON.stringify(canonicalKeys)) {\n` +
    `    throw new Error("Legacy/canonical CommonJS named exports differ for " + legacy);\n` +
    `  }\n` +
    `}\n` +
    (parityEntries.length
      ? `const legacyRoot = require(${JSON.stringify("@creit.tech/stellar-wallets-kit")});\n` +
        `const canonicalRoot = require(${JSON.stringify("@stellar-wallets-kit/kit")});\n` +
        `if (legacyRoot.StellarWalletsKit.instance !== legacyRoot.getDefaultKit()) throw new Error("Legacy CommonJS facade/default Kit mismatch");\n` +
        `if (canonicalRoot.StellarWalletsKit.instance !== canonicalRoot.getDefaultKit()) throw new Error("Canonical CommonJS facade/default Kit mismatch");\n` +
        `console.log("Legacy/canonical CommonJS export and per-package facade parity passed.");\n`
      : "");
  await writeFile(join(fixtureDir, "probe.mjs"), esmSource);
  await writeFile(join(fixtureDir, "probe.cjs"), cjsSource);
  run(process.execPath, ["probe.mjs"], { cwd: fixtureDir });
  run(process.execPath, ["probe.cjs"], { cwd: fixtureDir });
}

async function writeTypeProbes(fixtureDir, records) {
  const imports = [];
  const lines = [];
  let index = 0;
  for (const { pkg, manifest } of records) {
    for (const subpath of Object.keys(manifest.exports ?? {})) {
      const specifier = publicSpecifier(pkg.name, subpath);
      if (subpath === "./package.json") {
        lines.push(`const json${index} = await import(${JSON.stringify(specifier)}, { with: { type: "json" } });`);
        lines.push(`void json${index};`);
      } else {
        imports.push(`import * as entry${index} from ${JSON.stringify(specifier)};`);
        lines.push(`void entry${index};`);
      }
      index += 1;
    }
  }
  await writeFile(join(fixtureDir, "probe.mts"), `${[...imports, ...lines].join("\n")}\n`);

  index = 0;
  const cjsLines = [];
  for (const { pkg, manifest } of records) {
    for (const [subpath, conditions] of Object.entries(manifest.exports ?? {})) {
      if (typeof conditions !== "object" || !conditions.require) continue;
      cjsLines.push(`import entry${index} = require(${JSON.stringify(publicSpecifier(pkg.name, subpath))});`);
      cjsLines.push(`void entry${index};`);
      index += 1;
    }
  }
  await writeFile(join(fixtureDir, "probe.cts"), `${cjsLines.join("\n")}\n`);

  const shared = {
    compilerOptions: {
      target: "ES2022",
      lib: ["ES2022", "DOM", "DOM.Iterable"],
      strict: true,
      noEmit: true,
      resolveJsonModule: true,
      allowSyntheticDefaultImports: true,
      skipLibCheck: true,
      types: [],
    },
  };
  await writeFile(
    join(fixtureDir, "tsconfig.nodenext.json"),
    `${JSON.stringify(
      {
        ...shared,
        compilerOptions: { ...shared.compilerOptions, module: "NodeNext", moduleResolution: "NodeNext" },
        files: ["probe.mts", "probe.cts"],
      },
      null,
      2,
    )}\n`,
  );
  await writeFile(
    join(fixtureDir, "tsconfig.bundler.json"),
    `${JSON.stringify(
      {
        ...shared,
        compilerOptions: { ...shared.compilerOptions, module: "ESNext", moduleResolution: "Bundler" },
        files: ["probe.mts"],
      },
      null,
      2,
    )}\n`,
  );

  // Angular owns the newest supported TypeScript in the workspace. Using its
  // installed compiler avoids resolving types against workspace source files.
  const tsc = join(ROOT_DIR, "packages/angular/node_modules/typescript/bin/tsc");
  if (!existsSync(tsc)) throw new Error("Run pnpm install first; the workspace TypeScript compiler is missing.");
  run(process.execPath, [tsc, "-p", "tsconfig.nodenext.json"], { cwd: fixtureDir });
  run(process.execPath, [tsc, "-p", "tsconfig.bundler.json"], { cwd: fixtureDir });
}

export async function testPackedPackages({ skipBuild = false, keep = false } = {}) {
  const packages = readPublicPackages();
  if (!skipBuild) run("pnpm", ["build"]);

  await mkdir(tmpBase(), { recursive: true });
  const tempDir = await mkdtemp(join(tmpBase(), "swk-packed-"));
  console.log(`Packed-package test directory: ${tempDir}`);
  try {
    const tarballsDir = join(tempDir, "tarballs");
    await mkdir(tarballsDir);
    const records = [];
    for (const pkg of packages) {
      const before = new Set(await readdir(tarballsDir));
      // Pack through pnpm from the source package. In particular this honors
      // Angular's publishConfig.directory and rewrites workspace protocols.
      run("pnpm", ["pack", "--pack-destination", tarballsDir], { cwd: pkg.dir });
      const created = (await readdir(tarballsDir)).filter((file) => !before.has(file) && file.endsWith(".tgz"));
      if (created.length !== 1)
        throw new Error(`Expected one new tarball for ${pkg.name}; found ${created.join(", ")}.`);
      const tarball = created[0];
      const manifest = await inspectTarball(pkg, join(tarballsDir, tarball));
      records.push({ pkg, tarball, manifest });
    }

    const canonicalKit = records.find(({ pkg }) => pkg.directory === "kit");
    if (canonicalKit) {
      const mirrored = mirrorLegacyKitTarball({
        canonicalTarball: join(tarballsDir, canonicalKit.tarball),
        workDirectory: join(tempDir, "legacy-mirror"),
        packDestination: tarballsDir,
      });
      const legacyPkg = { ...canonicalKit.pkg, name: LEGACY_KIT_NAME, manifest: mirrored.manifest };
      const manifest = await inspectTarball(legacyPkg, mirrored.tarball);
      if (JSON.stringify(manifest.exports) !== JSON.stringify(canonicalKit.manifest.exports)) {
        throw new Error("The mirrored legacy tarball changed the canonical kit export map.");
      }
      if (JSON.stringify(manifest.dependencies) !== JSON.stringify(canonicalKit.manifest.dependencies)) {
        throw new Error("The mirrored legacy tarball changed the canonical kit dependencies.");
      }
      records.push({ pkg: legacyPkg, tarball: mirrored.tarball, manifest });
    }

    await writeFile(join(tempDir, "packed-records.json"), `${JSON.stringify(records, null, 2)}\n`);

    const fixtureDir = await installFixture(tempDir, records);
    await writeRuntimeProbes(fixtureDir, records);
    await writeTypeProbes(fixtureDir, records);
    console.log("All packed exports passed ESM/CJS runtime and NodeNext/Bundler declaration checks.");
  } finally {
    if (keep || process.env.SWK_PACKED_TEST_KEEP === "1") console.log(`Keeping temporary fixture: ${tempDir}`);
    else await rm(tempDir, { recursive: true, force: true });
  }
}

function tmpBase() {
  return process.env.SWK_PACKED_TEST_TMP ?? join(tmpdir(), "opencode");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const unknown = process.argv.slice(2).filter((argument) => !["--skip-build", "--keep"].includes(argument));
  if (unknown.length > 0) {
    console.error(`Unknown arguments: ${unknown.join(", ")}`);
    process.exitCode = 1;
  } else {
    testPackedPackages({
      skipBuild: process.argv.includes("--skip-build"),
      keep: process.argv.includes("--keep"),
    }).catch((error) => {
      console.error(error instanceof Error ? (error.cause ?? error) : error);
      process.exitCode = 1;
    });
  }
}
