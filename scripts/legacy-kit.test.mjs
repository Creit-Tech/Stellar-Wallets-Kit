import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { CANONICAL_KIT_NAME, getLegacyKitCandidate, LEGACY_KIT_NAME, packMirroredLegacyKit } from "./legacy-kit.mjs";
import { legacyMirrorPublishEnvironment } from "./publish-legacy-kit.mjs";

describe("legacy kit release candidate", () => {
  it("mirrors the canonical version and uses the first prerelease identifier", () => {
    assert.deepEqual(
      getLegacyKitCandidate([
        { name: "@example/other", version: "9.0.0" },
        { name: CANONICAL_KIT_NAME, version: "3.0.0-beta.2" },
      ]),
      { name: LEGACY_KIT_NAME, version: "3.0.0-beta.2", prereleaseTag: "beta" },
    );
    assert.deepEqual(getLegacyKitCandidate([{ name: CANONICAL_KIT_NAME, version: "3.0.0" }]), {
      name: LEGACY_KIT_NAME,
      version: "3.0.0",
      prereleaseTag: undefined,
    });
  });

  it("does not invent a legacy candidate without the canonical kit", () => {
    assert.equal(getLegacyKitCandidate([]), undefined);
    assert.equal(getLegacyKitCandidate([{ name: LEGACY_KIT_NAME, version: "3.0.0" }]), undefined);
  });
});

describe("legacy mirror publish environment", () => {
  it("never inherits CI provenance for a locally rewritten mirror tarball", () => {
    const environment = { NPM_CONFIG_PROVENANCE: "true", npm_config_provenance: "true", NODE_AUTH_TOKEN: "token" };
    assert.deepEqual(legacyMirrorPublishEnvironment(environment), {
      NPM_CONFIG_PROVENANCE: "false",
      npm_config_provenance: "false",
      NODE_AUTH_TOKEN: "token",
    });
    assert.equal(environment.NPM_CONFIG_PROVENANCE, "true");
  });
});

function tar(tarball, path) {
  const result = spawnSync("tar", ["-xOf", tarball, path], { maxBuffer: 20 * 1024 * 1024 });
  assert.equal(result.status, 0, result.stderr?.toString());
  return result.stdout;
}

function tarListing(tarball) {
  const result = spawnSync("tar", ["-tf", tarball], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout
    .split("\n")
    .filter((entry) => entry && !entry.endsWith("/"))
    .sort();
}

describe("legacy kit tarball mirroring", () => {
  it("preserves the canonical payload and manifest apart from the legacy name and README", () => {
    const temporaryBase = join(tmpdir(), "opencode");
    mkdirSync(temporaryBase, { recursive: true });
    const temporary = mkdtempSync(join(temporaryBase, "swk-legacy-kit-test-"));
    try {
      const source = join(temporary, "source");
      mkdirSync(join(source, "dist"), { recursive: true });
      const sourceManifest = {
        name: CANONICAL_KIT_NAME,
        version: "1.2.3-rc.4",
        type: "module",
        exports: {
          ".": {
            import: { types: "./dist/index.d.ts", default: "./dist/index.js" },
            require: { types: "./dist/index.d.cts", default: "./dist/index.cjs" },
          },
          "./feature": "./dist/feature.js",
        },
        files: ["dist", "README.md", "LICENSE"],
        dependencies: {
          "@stellar-wallets-kit/core": "1.2.3-rc.4",
          "@stellar-wallets-kit/modules": "^1.2.0",
        },
      };
      const readme = [
        `# ${CANONICAL_KIT_NAME}`,
        "",
        `import { Kit } from "${CANONICAL_KIT_NAME}";`,
        "Uses @stellar-wallets-kit/core and @stellar-wallets-kit/modules.",
        "",
      ].join("\n");
      writeFileSync(join(source, "package.json"), `${JSON.stringify(sourceManifest, null, 2)}\n`);
      writeFileSync(join(source, "README.md"), readme);
      writeFileSync(join(source, "LICENSE"), "MIT\n");
      writeFileSync(join(source, "dist/index.js"), "export const implementation = 'canonical';\n");
      writeFileSync(join(source, "dist/index.cjs"), "exports.implementation = 'canonical';\n");
      writeFileSync(join(source, "dist/index.d.ts"), "export declare const implementation: string;\n");
      writeFileSync(join(source, "dist/index.d.cts"), "export declare const implementation: string;\n");
      writeFileSync(join(source, "dist/feature.js"), "export const feature = true;\n");

      const mirrored = packMirroredLegacyKit({
        kitDirectory: source,
        workDirectory: join(temporary, "work"),
        packDestination: join(temporary, "tarballs"),
      });
      assert.ok(mirrored.canonicalTarball.endsWith(".tgz"));
      assert.ok(mirrored.tarball.endsWith(".tgz"));
      assert.equal(mirrored.manifest.name, LEGACY_KIT_NAME);
      assert.equal(mirrored.manifest.version, sourceManifest.version);
      assert.deepEqual(mirrored.manifest.exports, sourceManifest.exports);
      assert.deepEqual(mirrored.manifest.dependencies, sourceManifest.dependencies);

      const canonicalManifest = JSON.parse(tar(mirrored.canonicalTarball, "package/package.json").toString("utf8"));
      assert.deepEqual(mirrored.manifest, { ...canonicalManifest, name: LEGACY_KIT_NAME });
      assert.deepEqual(tarListing(mirrored.tarball), tarListing(mirrored.canonicalTarball));

      const expectedReadme = readme.replaceAll(CANONICAL_KIT_NAME, LEGACY_KIT_NAME);
      const mirroredReadme = tar(mirrored.tarball, "package/README.md").toString("utf8");
      assert.equal(mirroredReadme, expectedReadme);
      assert.ok(mirroredReadme.includes(LEGACY_KIT_NAME));
      assert.ok(!mirroredReadme.includes(CANONICAL_KIT_NAME));
      assert.ok(mirroredReadme.includes("@stellar-wallets-kit/core"));
      assert.ok(mirroredReadme.includes("@stellar-wallets-kit/modules"));

      for (const entry of tarListing(mirrored.canonicalTarball)) {
        if (entry === "package/package.json" || entry === "package/README.md") continue;
        assert.deepEqual(tar(mirrored.tarball, entry), tar(mirrored.canonicalTarball, entry), entry);
      }
    } finally {
      rmSync(temporary, { recursive: true, force: true });
    }
  });
});
