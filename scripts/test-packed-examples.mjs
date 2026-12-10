import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readPublicPackages, SECURITY_OVERRIDES } from "./public-packages.mjs";
import { ROOT_DIR } from "./public-packages.mjs";

const EXAMPLES = ["vanilla-vite", "vite-preact", "vite-react", "nextjs", "angular", "webpack"];
const EXCLUDED = new Set(["node_modules", "dist", ".next", ".angular", "out-tsc", "test-results", "playwright-report"]);

const packageManager = JSON.parse(await readFile(resolve(ROOT_DIR, "package.json"), "utf8")).packageManager;

function run(command, args, cwd, env = process.env) {
  if (command === "pnpm") {
    command = "corepack";
    args = [`pnpm@${packageManager.split("@").at(-1)}`, ...args];
  }
  const result = spawnSync(command, args, {
    cwd,
    env: { CI: "true", ...env },
    encoding: "utf8",
    stdio: "inherit",
    maxBuffer: 30 * 1024 * 1024,
    timeout: 300_000,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} failed in ${cwd}.`);
}

async function packAll(tarballsDir) {
  const records = [];
  for (const pkg of readPublicPackages()) {
    const before = new Set(await readdir(tarballsDir));
    run("pnpm", ["pack", "--pack-destination", tarballsDir], pkg.dir);
    const created = (await readdir(tarballsDir)).filter((file) => file.endsWith(".tgz") && !before.has(file));
    if (created.length !== 1) throw new Error(`Expected a tarball for ${pkg.name}.`);
    records.push({ pkg, tarball: resolve(tarballsDir, created[0]) });
  }
  return records;
}

function replaceWorkspaceRanges(manifest, records) {
  const copy = structuredClone(manifest);
  for (const section of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) {
    for (const [name, range] of Object.entries(copy[section] ?? {})) {
      if (typeof range !== "string" || !range.startsWith("workspace:")) continue;
      const record = records.find(({ pkg }) => pkg.name === name);
      if (!record) throw new Error(`No packed artifact for workspace dependency ${name}.`);
      copy[section][name] = `file:${record.tarball}`;
    }
  }
  return copy;
}

async function main() {
  const noBuild = process.argv.includes("--skip-build");
  const keep = process.argv.includes("--keep") || process.env.SWK_PACKED_EXAMPLES_KEEP === "1";
  if (!noBuild) run("pnpm", ["build"], ROOT_DIR);
  const parent = process.env.SWK_PACKED_EXAMPLES_TMP ?? join(tmpdir(), "opencode");
  await mkdir(parent, { recursive: true });
  const work = await mkdtemp(join(parent, "swk-packed-examples-"));
  const keepArtifacts = keep;
  try {
    const tarballsDir = resolve(work, "tarballs");
    await mkdir(tarballsDir);
    const records = await packAll(tarballsDir);
    const overrides = [
      ...Object.entries(SECURITY_OVERRIDES),
      ...records.map(({ pkg, tarball }) => [pkg.name, `file:${tarball}`]),
    ];
    const packedRoots = {};
    for (const example of EXAMPLES) {
      const source = resolve(ROOT_DIR, "examples", example);
      const destination = resolve(work, example);
      await cp(source, destination, {
        recursive: true,
        filter: (path) => !EXCLUDED.has(basename(path)) && !path.endsWith(".tsbuildinfo"),
      });
      const manifestPath = resolve(destination, "package.json");
      const manifest = replaceWorkspaceRanges(JSON.parse(await readFile(manifestPath, "utf8")), records);
      await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
      await writeFile(
        resolve(destination, "pnpm-workspace.yaml"),
        `packages: []\nverifyDepsBeforeRun: false\nallowBuilds:\n  esbuild: true\n  "@reown/appkit": true\n  bufferutil: false\n  secp256k1: false\n  utf-8-validate: false\n  "@parcel/watcher": false\n  lmdb: false\n  msgpackr-extract: false\n  sharp: false\noverrides:\n${overrides
          .map(([name, version]) => `  ${JSON.stringify(name)}: ${JSON.stringify(version)}`)
          .join("\n")}\n`,
      );
      console.log(`\nInstalling and building ${example} outside the workspace from packed packages...`);
      run("pnpm", ["install", "--prefer-offline", "--no-lockfile"], destination);
      run("pnpm", ["build"], destination);
      packedRoots[example] = destination;
    }

    console.log("\nRunning the browser consumers against packed example builds...");
    run("pnpm", ["--filter", "v3-e2e-tests", "test"], ROOT_DIR, {
      ...process.env,
      SWK_E2E_PACKED_ROOTS: JSON.stringify(packedRoots),
    });
    if (keepArtifacts) console.log(`Packed example artifacts: ${work}`);
  } finally {
    if (!keepArtifacts) await rm(work, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? (error.cause ?? error) : error);
    process.exitCode = 1;
  });
}
