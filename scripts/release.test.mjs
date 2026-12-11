import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pushReleaseTags } from "./push-release-tags.mjs";
import { normalizeRegistryState, planPrereleaseRetag, runRelease } from "./release.mjs";

const quietLogger = { log() {} };
const betaPackage = { name: "@example/beta", version: "3.0.0-beta.2" };

function fakeRegistry(initialState) {
  let state = normalizeRegistryState(structuredClone(initialState));
  const writes = [];
  return {
    writes,
    setState(value) {
      state = normalizeRegistryState(structuredClone(value));
    },
    async snapshot() {
      return structuredClone(state);
    },
    async addTag(name, version, tag) {
      writes.push({ type: "add", name, version, tag });
      state.tags[tag] = version;
    },
    async removeTag(name, tag) {
      writes.push({ type: "remove", name, tag });
      delete state.tags[tag];
    },
    get state() {
      return state;
    },
  };
}

const afterFirstBetaPublish = {
  "dist-tags": { latest: "3.0.0-beta.2", beta: "3.0.0-beta.2", next: "3.0.0-beta.1" },
  versions: ["2.9.0", "3.0.0-beta.1", "3.0.0-beta.2"],
};

describe("prerelease retag planning", () => {
  it("uses next, restores the previous stable latest, and removes the matching beta tag", () => {
    const actions = planPrereleaseRetag({
      name: betaPackage.name,
      version: betaPackage.version,
      prereleaseTag: "beta",
      before: normalizeRegistryState({
        "dist-tags": { latest: "2.9.0", beta: "3.0.0-beta.1", next: "3.0.0-beta.1" },
        versions: ["2.9.0", "3.0.0-beta.1"],
      }),
      after: normalizeRegistryState(afterFirstBetaPublish),
    });
    assert.deepEqual(actions, [
      { type: "add", name: betaPackage.name, version: "3.0.0-beta.2", tag: "next" },
      { type: "add", name: betaPackage.name, version: "2.9.0", tag: "latest" },
      { type: "remove", name: betaPackage.name, tag: "beta" },
    ]);
  });

  it("preserves npm's required latest when only prerelease versions exist", () => {
    const actions = planPrereleaseRetag({
      name: betaPackage.name,
      version: betaPackage.version,
      prereleaseTag: "beta",
      before: normalizeRegistryState({
        "dist-tags": { latest: "0.0.0-stage" },
        versions: ["0.0.0-stage"],
      }),
      after: normalizeRegistryState({
        "dist-tags": { latest: "3.0.0-beta.2", beta: "3.0.0-beta.2" },
        versions: ["0.0.0-stage", "3.0.0-beta.2"],
      }),
    });
    assert.deepEqual(actions, [
      { type: "add", name: betaPackage.name, version: "3.0.0-beta.2", tag: "next" },
      { type: "remove", name: betaPackage.name, tag: "beta" },
    ]);
  });
});

describe("release dry-run and publish sequencing", () => {
  it("does not call Changesets or the registry in dry-run mode", async () => {
    let commands = 0;
    const result = await runRelease({
      argv: ["--dry-run"],
      packages: [betaPackage],
      logger: quietLogger,
      runCommand: async () => {
        commands += 1;
        throw new Error("must not run");
      },
      registry: {
        async snapshot() {
          throw new Error("must not access registry");
        },
      },
    });
    assert.equal(commands, 0);
    assert.equal(result.dryRun, true);
    assert.deepEqual(result.retagged, []);
  });

  it("retags only after the exact prerelease appears in npm", async () => {
    const registry = fakeRegistry({
      "dist-tags": { latest: "2.9.0", beta: "3.0.0-beta.1", next: "3.0.0-beta.1" },
      versions: ["2.9.0", "3.0.0-beta.1"],
    });
    let published = false;
    const result = await runRelease({
      packages: [betaPackage],
      logger: quietLogger,
      registry,
      runCommand: async (command, args) => {
        assert.equal(command, "pnpm");
        assert.deepEqual(args, ["exec", "changeset", "publish"]);
        published = true;
        registry.setState(afterFirstBetaPublish);
        return { status: 0 };
      },
    });
    assert.equal(published, true);
    assert.equal(registry.state.tags.next, "3.0.0-beta.2");
    assert.equal(registry.state.tags.latest, "2.9.0");
    assert.equal(registry.state.tags.beta, undefined);
    assert.equal(result.retagged.length, 1);
    assert.deepEqual(
      registry.writes.map(({ type, tag }) => ({ type, tag })),
      [
        { type: "add", tag: "next" },
        { type: "add", tag: "latest" },
        { type: "remove", tag: "beta" },
      ],
    );
  });

  it("accepts a prerelease latest when no stable version can replace it", async () => {
    const registry = fakeRegistry({
      "dist-tags": { latest: "0.0.0-stage", beta: "0.0.0-stage" },
      versions: ["0.0.0-stage"],
    });
    const result = await runRelease({
      packages: [betaPackage],
      logger: quietLogger,
      registry,
      runCommand: async () => {
        registry.setState({
          "dist-tags": { latest: "3.0.0-beta.2", beta: "3.0.0-beta.2" },
          versions: ["0.0.0-stage", "3.0.0-beta.2"],
        });
        return { status: 0 };
      },
    });
    assert.equal(result.retagged.length, 1);
    assert.equal(registry.state.tags.next, "3.0.0-beta.2");
    assert.equal(registry.state.tags.latest, "3.0.0-beta.2");
    assert.equal(registry.state.tags.beta, undefined);
    assert.equal(
      registry.writes.some(({ tag }) => tag === "latest"),
      false,
    );
  });

  it("repairs a confirmed partial publish but preserves Changesets failure", async () => {
    const registry = fakeRegistry({
      "dist-tags": { latest: "2.9.0", beta: "3.0.0-beta.1" },
      versions: ["2.9.0", "3.0.0-beta.1"],
    });
    await assert.rejects(
      runRelease({
        packages: [betaPackage],
        logger: quietLogger,
        registry,
        runCommand: async () => {
          registry.setState(afterFirstBetaPublish);
          return { status: 1 };
        },
      }),
      /Changesets publish failed with status 1/,
    );
    assert.equal(registry.state.next, undefined);
    assert.equal(registry.state.tags.next, "3.0.0-beta.2");
    assert.equal(registry.state.tags.latest, "2.9.0");
  });

  it("never emits dist-tag writes when publication did not occur", async () => {
    const registry = fakeRegistry({
      "dist-tags": { latest: "2.9.0", beta: "3.0.0-beta.1" },
      versions: ["2.9.0", "3.0.0-beta.1"],
    });
    await assert.rejects(
      runRelease({
        packages: [betaPackage],
        logger: quietLogger,
        registry,
        runCommand: async () => ({ status: 1 }),
      }),
      /Changesets publish failed/,
    );
    assert.deepEqual(registry.writes, []);
  });

  it("supports explicit repair of an already-published prerelease", async () => {
    const registry = fakeRegistry(afterFirstBetaPublish);
    const result = await runRelease({
      argv: ["--repair-tags"],
      packages: [betaPackage],
      logger: quietLogger,
      registry,
      runCommand: async () => ({ status: 0 }),
    });
    assert.equal(result.retagged.length, 1);
    assert.equal(registry.state.tags.next, "3.0.0-beta.2");
    assert.equal(registry.state.tags.latest, "2.9.0");
    assert.equal(registry.state.tags.beta, undefined);
  });

  it("publishes the legacy mirror only after canonical registry confirmation", async () => {
    const canonicalName = "@stellar-wallets-kit/kit";
    const legacyName = "@creit.tech/stellar-wallets-kit";
    const canonicalRegistry = fakeRegistry({
      "dist-tags": { latest: "2.9.0", beta: "3.0.0-beta.1", next: "3.0.0-beta.1" },
      versions: ["2.9.0", "3.0.0-beta.1"],
    });
    const legacyRegistry = fakeRegistry({
      "dist-tags": { latest: "2.9.0", beta: "3.0.0-beta.1", next: "3.0.0-beta.1" },
      versions: ["2.9.0", "3.0.0-beta.1"],
    });
    const registryFor = (name) => (name === canonicalName ? canonicalRegistry : legacyRegistry);
    const registry = {
      snapshot: (name) => registryFor(name).snapshot(),
      addTag: (name, version, tag) => registryFor(name).addTag(name, version, tag),
      removeTag: (name, tag) => registryFor(name).removeTag(name, tag),
    };
    const commands = [];
    const result = await runRelease({
      packages: [{ name: canonicalName, version: "3.0.0-beta.2" }],
      logger: quietLogger,
      registry,
      runCommand: async (command, args) => {
        commands.push([command, args]);
        if (command === "pnpm") {
          assert.deepEqual(args, ["exec", "changeset", "publish"]);
          canonicalRegistry.setState(afterFirstBetaPublish);
        } else {
          assert.equal(command, "node");
          assert.deepEqual(args, ["scripts/publish-legacy-kit.mjs"]);
          assert.ok(canonicalRegistry.state.versions.includes("3.0.0-beta.2"));
          legacyRegistry.setState(afterFirstBetaPublish);
        }
        return { status: 0 };
      },
    });

    assert.deepEqual(
      commands.map(([command]) => command),
      ["pnpm", "node"],
    );
    assert.equal(canonicalRegistry.state.tags.next, "3.0.0-beta.2");
    assert.equal(legacyRegistry.state.tags.next, "3.0.0-beta.2");
    assert.equal(canonicalRegistry.state.tags.latest, "2.9.0");
    assert.equal(legacyRegistry.state.tags.latest, "2.9.0");
    assert.equal(legacyRegistry.state.tags.beta, undefined);
    assert.ok(result.candidates.some(({ name }) => name === legacyName));
    assert.equal(result.retagged.length, 2);
  });

  it("leaves stable releases to Changesets without prerelease registry reads or retags", async () => {
    let snapshots = 0;
    const registry = fakeRegistry();
    const originalSnapshot = registry.snapshot;
    registry.snapshot = async (...args) => {
      snapshots += 1;
      return originalSnapshot(...args);
    };
    const result = await runRelease({
      packages: [{ name: "@example/stable", version: "3.0.0" }],
      logger: quietLogger,
      registry,
      runCommand: async () => ({ status: 0 }),
    });
    assert.equal(snapshots, 0);
    assert.deepEqual(registry.writes, []);
    assert.deepEqual(result.retagged, []);
  });
});

describe("local canonical release tags", () => {
  const packages = [
    { name: "@example/core", version: "3.0.0-beta.2" },
    { name: "@example/kit", version: "3.0.0-beta.2" },
  ];

  function confirmedCommands(pushes, { failSecondRegistryCheck = false } = {}) {
    let registryChecks = 0;
    return async (command, args) => {
      if (command === "npm") {
        registryChecks += 1;
        const pkg = packages.find(({ name, version }) => args[1] === `${name}@${version}`);
        assert.ok(pkg);
        if (failSecondRegistryCheck && registryChecks === 2) return { status: 1, stdout: "", stderr: "E404" };
        return { status: 0, stdout: `${pkg.version}\n`, stderr: "" };
      }
      assert.equal(command, "git");
      if (args[0] === "rev-parse") return { status: 0, stdout: "tag-object-id\n", stderr: "" };
      assert.equal(args[0], "push");
      pushes.push(args);
      return { status: 0, stdout: "", stderr: "" };
    };
  }

  it("verifies every version and local tag before pushing only exact refs", async () => {
    const pushes = [];
    const result = await pushReleaseTags({
      packages,
      logger: quietLogger,
      runCommand: confirmedCommands(pushes),
    });
    assert.deepEqual(pushes, [
      ["push", "origin", "refs/tags/@example/core@3.0.0-beta.2:refs/tags/@example/core@3.0.0-beta.2"],
      ["push", "origin", "refs/tags/@example/kit@3.0.0-beta.2:refs/tags/@example/kit@3.0.0-beta.2"],
    ]);
    assert.equal(
      pushes.some((args) => args.includes("--tags")),
      false,
    );
    assert.equal(result.releases.length, 2);
  });

  it("performs registry and local tag checks but no pushes in dry-run mode", async () => {
    const pushes = [];
    const result = await pushReleaseTags({
      argv: ["--dry-run"],
      packages,
      logger: quietLogger,
      runCommand: confirmedCommands(pushes),
    });
    assert.equal(result.dryRun, true);
    assert.deepEqual(pushes, []);
  });

  it("makes no pushes when any current version is absent from npm", async () => {
    const pushes = [];
    await assert.rejects(
      pushReleaseTags({
        packages,
        logger: quietLogger,
        runCommand: confirmedCommands(pushes, { failSecondRegistryCheck: true }),
      }),
      /Refusing to push @example\/kit@3\.0\.0-beta\.2/,
    );
    assert.deepEqual(pushes, []);
  });
});
