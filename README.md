# Stellar Wallets Kit

A kit to handle Stellar wallets through one API - vanilla JavaScript,
TypeScript, React, Angular, Preact, Vue, Svelte, or your own UI.

> **This branch hosts V3** (npm-first monorepo). V2 source and documentation
> remain available on the [`maint/2.x`](https://github.com/Creit-Tech/Stellar-Wallets-Kit/tree/maint/2.x)
> branch and V2 release tags. See the
> [V2 → V3 migration guide](https://stellarwalletskit.dev/migration).

## Packages

| Package                                              | Purpose                                                                 |
| ---------------------------------------------------- | ----------------------------------------------------------------------- |
| [`@stellar-wallets-kit/kit`](./packages/kit)         | Built-in UI, lightweight static facade root, and V2-compatible subpaths |
| [`@stellar-wallets-kit/core`](./packages/core)       | Headless instances, module contracts, state, and guarded storage        |
| [`@stellar-wallets-kit/modules`](./packages/modules) | Built-in wallet integrations and module-list helpers                    |
| [`@stellar-wallets-kit/react`](./packages/react)     | React provider, hooks, and components                                   |
| [`@stellar-wallets-kit/angular`](./packages/angular) | Angular provider, service, signals, and components                      |

`@creit.tech/stellar-wallets-kit` remains available as a mirrored publication
of the same kit artifact, with the same version and root/subpath imports. Use
only one default-package name per application; importing both names loads two
copies with separate default-kit state. The other legacy package names are not
mirrored, so use the canonical names above when migrating them.

## Default-package quick start

```sh
npm install @stellar-wallets-kit/kit
```

```ts
import { StellarWalletsKit, SwkAppDarkTheme } from "@stellar-wallets-kit/kit";
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";

StellarWalletsKit.init({
  modules: defaultModules(),
  theme: SwkAppDarkTheme,
});

const button = StellarWalletsKit.mountButton(container);
const { address } = await StellarWalletsKit.authModal();

// Final UI/owner teardown:
button.unmount();
await StellarWalletsKit.instance.dispose();
```

The package root deliberately does not export wallet modules or
`defaultModules()`. Import individual integrations from `./modules/<wallet>` or
the list helper from `./modules/utils`.

For independent headless kits, install core plus the module provider. New `Kit`
instances default to memory-only sessions; set a unique `storageNamespace`
when an instance needs browser persistence, especially in a multi-instance
application.

```sh
npm install @stellar-wallets-kit/core @stellar-wallets-kit/modules
```

See the [V3 documentation](https://stellarwalletskit.dev) for signing, custom
modules, SSR constraints, complete cleanup, and framework quick starts.

## Examples

- [`examples/vanilla-vite`](./examples/vanilla-vite) - framework-free TypeScript,
  state, theming, signing errors, and teardown.
- [`examples/vite-preact`](./examples/vite-preact) - Preact UI with optional
  environment-configured WalletConnect.
- `examples/vite-react`, `examples/nextjs`, and `examples/angular` - framework
  adapter consumers.
- [`examples/webpack`](./examples/webpack) - Webpack 5 production consumption
  without Node.js browser polyfills.

## Development

This repository is a pnpm workspace (Node ≥ 24, pnpm ≥ 10 - no Deno needed):

```sh
pnpm install
pnpm build           # build all packages
pnpm test            # run all unit tests (Vitest)
pnpm typecheck       # TypeScript across the workspace
pnpm lint            # ESLint
pnpm format          # Prettier
pnpm docs:dev        # V3 documentation site
pnpm examples:build  # build all example apps
pnpm test:e2e        # browser SSR/hydration/modal checks
pnpm pack:test       # packed-package runtime and declaration exports
pnpm test:packed-examples  # install/build examples from packed artifacts
pnpm size:check      # bundle and tarball budgets
```

See [CONTRIBUTING.md](./.github/CONTRIBUTING.md) for details.

## Releases

Releases are coordinated with [Changesets](https://github.com/changesets/changesets)
with a fixed version line across the five canonical workspace packages. The
release pipeline also mirrors the kit tarball as
`@creit.tech/stellar-wallets-kit` at the same version. Prereleases publish under
the `next` dist-tag.

## License

[MIT](./LICENSE)
