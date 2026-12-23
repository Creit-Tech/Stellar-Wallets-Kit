# Release runbook (V3)

This is the operational runbook for the six canonical V3 workspace packages
and the mirrored legacy package name (seven published names total). Automation is
configured; a configured gate is not considered passed until its verification
is recorded below.

## Packages and channels

- Canonical packages: `@stellar-wallets-kit/{kit,core,modules,sep60,react,angular}`
- Mirrored legacy package: `@creit.tech/stellar-wallets-kit`
- Versioning: the six canonical packages use a fixed Changesets release line;
  the release pipeline mirrors the canonical kit at that exact version.
- Prerelease state: `.changeset/pre.json` is in `pre` mode and currently uses
  the **beta version identifier**.
- **All alpha, beta, and RC prereleases use the npm dist-tag `next`.** The
  beta/RC identifier remains in the SemVer version (for example,
  `3.0.0-beta.1`); it is not the supported installation channel.
- Stable releases use `latest`.

Angular has `publishConfig.directory: "dist"`. Changesets/pnpm therefore publish
only the generated ng-packagr package, not its source or test directories. Its
README and LICENSE are copied into that generated package as build assets.

## What the release command does

`pnpm release:publish` performs the publish phase only:

1. For each canonical and mirrored-legacy prerelease, record npm's versions and
   dist-tags.
2. Run **Changesets native publish** (`pnpm exec changeset publish`). Do not add
   `--tag`: Changesets rejects a custom tag in pre mode.
3. Confirm the exact canonical kit version exists in npm. Pack that kit, rewrite
   only the staged package name and default-package README references, and
   publish the mirrored legacy tarball on `next` for a prerelease or `latest`
   for a stable release. An existing legacy version is skipped.
4. Read npm again. Only exact versions confirmed as newly published are
   retagged; terminal output is not used to infer publication success.
5. Point `next` at each confirmed prerelease. If `latest` points at a
   prerelease, restore the previous stable version (or the highest available
   stable version). When every published version is a prerelease, npm still
   requires a `latest` tag, so preserve it until the first stable release rather
   than attempting a deletion that npm rejects. Remove a beta or RC dist-tag
   only when it points at that newly published version.
6. Read the tags once more and fail if `next` or the `latest` protection is
   wrong.

Changesets publishes a package's first prerelease with the pre-mode tag. Once
a scoped package has only prereleases of that identifier in npm, Changesets
uses `latest` for subsequent prereleases ("only-pre" behavior). Consequently
there can be a brief interval between native publication and step 5 in which
`latest` points at a beta/RC. The wrapper then removes or restores it and
verifies the final state; consumers must wait for a successful release run and
install prereleases explicitly with `@next`. This handoff window cannot be
removed while retaining native Changesets publishing.

If native publishing partially fails, only versions independently confirmed in
npm are repaired, and the command still exits unsuccessfully. Already-published
prereleases are not retagged by an ordinary no-op rerun; use repair mode below
when an earlier run was interrupted after publication.

The legacy mirror has no separately maintained sources or export map;
`scripts/legacy-kit.mjs` always derives it from the canonical kit tarball. If a
mirror publish fails, the canonical release remains published. Inspect npm and
rerun `pnpm release:publish`; the mirror command is retried only when that exact
legacy version is absent.

Canonical packages published in CI inherit `NPM_CONFIG_PROVENANCE=true`. The
mirror explicitly disables inherited provenance because it is a locally
rewritten tarball, not an independently built workspace package. When its
canonical source is published in CI, that canonical artifact remains
provenance-attested. Mirror publication behaves identically locally and in CI
instead of depending on npm's tarball-provenance support.

## Normal beta / RC flow

1. Add a changeset with `pnpm changeset`, then use the version-packages PR
   produced by the release workflow. Keep all six canonical workspace packages
   on the fixed line; the legacy mirror inherits the kit version.
2. Validate the exact intended artifacts with **Actions → Release → Run
   workflow**, leaving `dry_run` at its default value of `true`. This runs the
   full release gates but skips the Changesets action entirely: it creates no
   version PR, publishes no package, creates no git tag, performs no registry
   query, and changes no dist-tag.
3. Have representative consumers test the packed/published prerelease: at
   minimum vanilla, React/Next.js, Angular, WalletConnect, and hardware-wallet
   integrations that are relevant to the changes.
4. Merge the version-packages PR. The standard `push` to `main` path runs all
   release gates and publishes pending versions. A maintainer may instead
   dispatch the workflow from `main` explicitly with `dry_run: false`; real
   publication from a manually dispatched non-`main` ref is blocked.
5. Verify every package after publishing:

   ```sh
   npm view @stellar-wallets-kit/kit dist-tags --json
   npm view @creit.tech/stellar-wallets-kit dist-tags --json
   npm view @stellar-wallets-kit/core dist-tags --json
   npm view @stellar-wallets-kit/modules dist-tags --json
   npm view @stellar-wallets-kit/sep60 dist-tags --json
   npm view @stellar-wallets-kit/react dist-tags --json
   npm view @stellar-wallets-kit/angular dist-tags --json
   ```

   `next` must be the new prerelease. When a package has any stable version,
   `latest` must point to that stable release, never a beta/RC. While these new
   canonical packages have prereleases only, npm's required `latest` can
   temporarily point to the beta/RC; `@next` remains the documented prerelease
   installation channel. The legacy package must retain its previously
   published stable `latest`.

To switch version identifiers from beta to RC, use:

```sh
pnpm exec changeset pre enter rc
```

Then version and release through the same workflow. RC versions still belong
on `next`, not `rc` or `latest`. Never publish between `pre enter rc` and
`changeset version`: mismatched pre-mode and version identifiers would leave a
stray dist-tag. The release tests fail this state before publication.

## Stable release

1. Exit pre mode and let Changesets create the fixed stable versions:

   ```sh
   pnpm exec changeset pre exit
   pnpm exec changeset version
   ```

2. Review and merge those changes. Do not create/push package git tags before
   publication; Changesets creates tags only after successful publication.
3. Let the normal `main` push workflow publish. There are no local prerelease
   versions for the retag wrapper to alter, so Changesets uses `latest`.
4. Verify `latest` is `3.0.0` for all seven published names, then announce the release.
   Changesets creates one GitHub release per canonical package. The docs
   workflow runs only for the canonical kit release, so other package releases
   cannot start duplicate deployments. It can also be dispatched independently
   for a docs-only check; an explicit concurrency group serializes any
   overlapping manual and release-triggered deployments.

## Local and emergency publishing

Run the full gates before any real manual publish:

```sh
pnpm install --frozen-lockfile
pnpm verify:release
pnpm release:dry-run                 # sequencing only; no registry access
pnpm release:publish                 # real publish; requires authorized npm auth
pnpm release:push-tags               # push only the six verified canonical tags
```

Changesets creates package git tags locally but does not push them. In CI,
`changesets/action` pushes those tags and creates GitHub releases. After a
local publish, `release:push-tags` first verifies all six current versions in
npm and all six corresponding local tags, then pushes only those exact refs to
`origin`. It never uses `git push --tags`, so unrelated local tags are not
included. It also does not create GitHub releases or deploy docs; dispatch the
docs workflow manually if a local release needs a documentation update. For a
read-only preflight of that step, run `node scripts/push-release-tags.mjs
--dry-run`.

A maintainer performing a real publish must use the repository's protected npm
credential or trusted-publishing setup. The credential must be authorized to
publish publicly under both `@stellar-wallets-kit` and `@creit.tech`. No
credential is needed for dry runs.

To repair `next`/accidental prerelease `latest` tags after an interrupted run,
from correctly versioned and built sources run:

```sh
pnpm release:repair-tags
```

Repair mode still invokes native Changesets first, verifies that every local
prerelease exists in npm, and only then changes tags. Inspect the registry
output carefully before and after any emergency repair.

## Rollback / triage

- Never `npm unpublish`; publish a patch with a changeset instead.
- To restore the installation default, use
  `npm dist-tag add <package>@<verified-stable-version> latest`. Do not point
  `latest` at a prerelease when a stable version exists. Do not try to remove
  `latest` with `npm dist-tag rm`: npm rejects deletion even when every
  published version is a prerelease. In that case only, leave `latest` on the
  prerelease until the first stable release, and direct prerelease consumers
  to `@next`.
- Triage post-release issues by package (core, modules, sep60, kit, react, angular)
  and keep the adapter/core compatibility matrix updated.

## Release acceptance checklist

### V3 artifacts and consumers

- [ ] Fresh checkout works with documented Node/pnpm versions and no Deno. The
      local frozen install and full source run passed; independent execution in
      GitHub Actions remains required.
- [x] One frozen root lockfile reproduces CI and local installs.
- [x] Root build, typecheck, lint, format check, tests, docs build, and example
      builds pass on the release sources (`pnpm verify:release`). Independent
      fresh-checkout execution is covered by the unchecked Actions gate above.
- [x] No published source contains Deno references, `jsr:`/`npm:` specifiers,
      or workspace-source imports.
- [x] Publint, Are the Types Wrong, and artifact content checks pass for all six
      canonical packages (`pnpm pack:check`); the mirrored legacy tarball passes
      content, export, runtime, and declaration checks in the packed fixture.
- [x] The external packed-package fixture passes every export in Node ESM and
      supported CommonJS modes plus NodeNext/Bundler declaration resolution
      (`node scripts/test-packed-packages.mjs --skip-build`).
- [x] Core/default SSR and instance/storage/event/signing compatibility tests
      pass on the exact release sources.
- [x] Angular production/SSR builds, real prerendering, hydration, and modal
      interaction pass against the packed package; injector teardown tests pass
      on the same release sources.
- [ ] Manual/opt-in hardware-wallet and live-wallet checks are recorded for the
      intended release. These are deliberately excluded from ordinary CI.

### Registry and documentation

- [ ] Manual workflow dry run (default `dry_run: true`) has completed in GitHub
      Actions against the intended release commit.
- [ ] A real beta/RC publish and its `next` retagging/latest protection have
      been verified with authorized npm publishing. **Not performed here.**
- [ ] The stable publish, package git tags, GitHub release, and post-publish
      docs deployment have been verified on the intended stable commit.
- [ ] V2 migration/support docs and the coordinated V3 release note have been
      reviewed for the exact release contents.

## Local verification (2026-12-09)

- [x] `pnpm install --frozen-lockfile --offline --store-dir .pnpm-store`
      completed with the pinned pnpm 12.14.0 and an up-to-date root lockfile.
- [x] `CI=true npm_config_network_concurrency=1 pnpm verify:release` passed:
      all package builds, typechecks, lint, formatting, unit/DOM tests, release
      tests, artifact checks, size budgets, external packed-package fixtures,
      ordinary and packed examples, browser tests, and the docs build.
- [x] The package suites passed 184 tests in 29 files: core 31, modules 102,
      default kit 31, React 12, and Angular 8. Thirteen additional Node tests
      passed for packaging, size accounting, dry-run sequencing, prerelease tag
      planning, partial-publish handling, and explicit repair mode.
- [x] All five packed packages passed Publint and ATTW. The external fixture
      passed every public ESM/CJS runtime entry and NodeNext/Bundler declaration
      check; packed manifests and contents also passed inspection.
- [x] Vanilla, Preact, React/Vite, Next.js, Angular, and Webpack 5 examples
      built both in the workspace and externally from packed packages. Seven
      Chromium tests passed in both modes, covering modal lifecycle, focus
      trapping/restoration, scoped themes, fake-provider connect/disconnect,
      React StrictMode, Preact direct components, Next.js/Angular SSR and
      hydration, and Webpack 5 without Node.js browser polyfills. No live
      wallet, hardware device, or project credential was used.
- [x] `pnpm release:dry-run` completed for all five beta packages without
      invoking Changesets, registry queries, package publication, git tags, or
      dist-tag writes.
- [x] `pnpm audit --prod --audit-level=high` passed the high/critical gate. The
      audit reported one low and four moderate findings, and no high or critical
      findings.

These results support beta/RC candidate validation; they are not stable-release
approval. No GitHub Actions run, real registry publish/retag, credential use,
live-wallet/hardware check, or stable promotion was performed. Every unchecked
item above remains a release gate.
