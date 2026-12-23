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
| [`@stellar-wallets-kit/sep60`](./packages/sep60)     | SEP-60 provider discovery and SEP-43 module adapter                     |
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

## SEP-60 wallet discovery (opt in)

[SEP-60](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0060.md)
provider discovery is disabled by default. Enable it during initialization to
add wallets that announce a [SEP-43](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0043.md)
provider, including wallets that do not have a built-in kit module:

```ts
StellarWalletsKit.init({
  modules: defaultModules(),
  sep60: {
    enabled: true,
    settleMs: 500, // optional; this is the default
    extraRdnsMap: {
      "com.example.wallet": "my-custom-module-id",
    },
  },
});
```

Announced providers become regular modules and late announcements update the
picker. The kit requests providers again when refreshing the picker, but does
not auto-connect when only one provider announces.

React `KitProvider` and Angular `provideStellarWalletsKit()` accept the same
`sep60` block through `KitConfigWithSep60`. For an existing kit instance, use
`configureSep60(kit, options)` from `@stellar-wallets-kit/kit/sdk`. Disposing any
configured kit makes its discovery listener inert automatically.

**Precedence policy:** this kit intentionally keeps an already registered
legacy module when its `productId` equals the announcement's `rdns` or is mapped
to it as an alias. This deviates from SEP-60's recommendation to prefer the
announced provider and avoids silently changing an application's existing wallet
transport. If that legacy transport is unavailable, the picker suppresses its
install/open action rather than offering an installation for a wallet that has
announced itself. Unclaimed announcements use the announced provider and its exact
lowercase `rdns` as the dynamic module ID.

Built-in modules use their documented canonical `rdns` as `productId` when one is
known. For example, `VARIAL_ID` is `app.freighter` (formerly `varial`), so no
registry entry is needed. Use `extraRdnsMap` for custom IDs or published aliases;
explicit alias mappings take precedence over direct claims. The Varial import path
is unchanged, but persisted selections containing `varial` require reselection.

Announcement metadata is self-attested and grants no authority. Every wallet
operation still uses the provider's approval flow. Provider icons must be
rendered with `<img>` and never inlined as SVG. Wallet publishers should document
their stable `rdns` so it can be used as a canonical ID or mapped as an alias.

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
with a fixed version line across the six canonical workspace packages. The
release pipeline also mirrors the kit tarball as
`@creit.tech/stellar-wallets-kit` at the same version. Prereleases publish under
the `next` dist-tag.

## License

[MIT](./LICENSE)
