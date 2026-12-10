import { readFile, writeFile } from "node:fs/promises";
import { readPublicPackages } from "./public-packages.mjs";

const manifestPath = new URL("../packages/angular/dist/package.json", import.meta.url);
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
const publicPackages = readPublicPackages();

// `publishConfig.directory` belongs only to the source workspace manifest.
// Changesets uses it to find this generated APF package; retaining it in the
// artifact itself would incorrectly point tools and consumers to `dist/dist`.
if (manifest.publishConfig?.directory) delete manifest.publishConfig.directory;

// ng-packagr preserves workspace protocols instead of resolving them. Rewrite
// every internal range against the fixed release line before any packer runs.
for (const section of ["dependencies", "peerDependencies", "optionalDependencies", "devDependencies"]) {
  for (const [name, range] of Object.entries(manifest[section] ?? {})) {
    if (typeof range !== "string" || !range.startsWith("workspace:")) continue;
    const workspacePackage = publicPackages.find((pkg) => pkg.name === name);
    if (!workspacePackage) throw new Error(`Angular publish manifest references unknown workspace package ${name}.`);
    const protocol = range.slice("workspace:".length);
    const version = workspacePackage.version;
    const publishRange =
      protocol === "*" ? version : protocol === "^" ? `^${version}` : protocol === "~" ? `~${version}` : undefined;
    if (!publishRange) throw new Error(`Unsupported workspace range ${range} for ${name}.`);
    manifest[section][name] = publishRange;
  }
}

await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
