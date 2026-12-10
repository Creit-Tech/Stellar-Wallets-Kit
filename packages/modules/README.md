# @stellar-wallets-kit/modules

Built-in wallet modules for Stellar Wallets Kit V3, with one import path per
integration so custom setups can select only the wallets they use.

```ts
import { LedgerModule } from "@stellar-wallets-kit/modules/wallets/ledger";
```

Most applications should install the default kit
(`@stellar-wallets-kit/kit`) instead. It depends on this package and
re-exports wallet paths under `./modules/*`:

```ts
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";
```

In a standalone headless install, the equivalent helper is
`@stellar-wallets-kit/modules/wallets/utils` (also exported by this
package's root). The helper imports all default integrations; prefer individual
wallet entries when limiting dependency graphs or isolating strict-SSR client
code.

Modules implement `ModuleInterface` from
[`@stellar-wallets-kit/core`](https://www.npmjs.com/package/@stellar-wallets-kit/core).
Create a fresh module object per kit, and consult the documentation for
WalletConnect configuration, hardware polyfills/browser requirements, optional
signing methods, and cleanup.

The `wallets/freighter` path is a deprecated alias of `wallets/varial`; new code
should use `VarialModule` and `wallets/varial`.

Documentation: https://stellarwalletskit.dev/wallets/supported-wallets-v3
