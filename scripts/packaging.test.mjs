import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { getPrereleaseTag, readPublicPackages, ROOT_DIR } from "./public-packages.mjs";

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

describe("public packaging configuration", () => {
  it("requires publint and ATTW checks for all six canonical packages", () => {
    const packages = readPublicPackages();
    assert.equal(packages.length, 6);
    for (const pkg of packages) {
      const check = pkg.manifest.scripts?.["pack:check"];
      assert.equal(typeof check, "string", `${pkg.name} must define pack:check`);
      assert.match(check, /publint/, `${pkg.name} must run publint`);
      assert.match(check, /attw/, `${pkg.name} must run Are The Types Wrong`);
    }
  });

  it("builds public packages after their internal dependencies with Wireit", () => {
    const packages = readPublicPackages();
    const expectedDependencies = {
      core: [],
      modules: ["../core:build"],
      sep60: ["../core:build"],
      kit: ["../core:build", "../modules:build", "../sep60:build"],
      react: ["../core:build", "../kit:build"],
      angular: ["../core:build", "../kit:build"],
    };
    const rootManifest = readJson(join(ROOT_DIR, "package.json"));

    assert.equal(rootManifest.scripts.build, "wireit");
    assert.deepEqual(
      rootManifest.wireit.build.dependencies,
      packages.map(({ directory }) => `./packages/${directory}:build`),
    );
    for (const pkg of packages) {
      assert.equal(pkg.manifest.scripts.build, "wireit", `${pkg.name} must build with Wireit`);
      assert.deepEqual(
        pkg.manifest.wireit.build.dependencies ?? [],
        expectedDependencies[pkg.directory],
        `${pkg.name} has incorrect build dependencies`,
      );
    }
  });

  it("publishes only generated Angular output and supplies its assets", () => {
    const pkg = readPublicPackages().find(({ directory }) => directory === "angular");
    assert.equal(pkg.manifest.publishConfig.directory, "dist");
    for (const asset of ["README.md", "LICENSE"]) {
      assert.ok(readJson(join(pkg.dir, "ng-package.json")).assets.includes(asset));
      assert.ok(existsSync(join(pkg.dir, asset)), `${asset} must exist before ng-packagr runs`);
    }
    assert.equal(pkg.manifest.wireit.build.command.includes("ng-packagr"), true);
  });

  it("keeps the Changesets fixed group aligned with the release allowlist", () => {
    const config = readJson(join(ROOT_DIR, ".changeset/config.json"));
    const fixedNames = config.fixed.flat().sort();
    assert.deepEqual(
      fixedNames,
      readPublicPackages()
        .map(({ name }) => name)
        .sort(),
      "Update both .changeset/config.json and scripts/public-packages.mjs when adding a public package",
    );
  });

  it("has the modules license and prerelease identifiers aligned with Changesets", () => {
    assert.ok(existsSync(join(ROOT_DIR, "packages/modules/LICENSE")));
    const pre = readJson(join(ROOT_DIR, ".changeset/pre.json"));
    let expectedIdentifier;
    if (pre.mode === "pre") {
      assert.ok(["alpha", "beta", "rc"].includes(pre.tag), `Unsupported prerelease identifier: ${pre.tag}`);
      expectedIdentifier = pre.tag;
    } else {
      assert.equal(pre.mode, "exit");
    }
    for (const pkg of readPublicPackages()) {
      assert.equal(
        getPrereleaseTag(pkg.version),
        expectedIdentifier,
        `${pkg.name}@${pkg.version} is inconsistent with Changesets pre mode ${pre.mode}; run changeset version first`,
      );
    }
  });
});

describe("release CLI", () => {
  it("executes the real dry-run entry point without a registry or credentials", () => {
    const result = spawnSync(process.execPath, ["scripts/release.mjs", "--dry-run"], {
      cwd: ROOT_DIR,
      encoding: "utf8",
      env: { ...process.env, NPM_TOKEN: "", NODE_AUTH_TOKEN: "" },
    });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /DRY RUN: no registry queries/);
    assert.match(result.stdout, /Would run Changesets native publish/);
    assert.doesNotMatch(result.stdout, /^Retagging /m);
  });
});
