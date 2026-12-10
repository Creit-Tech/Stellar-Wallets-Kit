# The kit's structure

V3 separates headless state and wallet operations from the built-in UI:

- **`@stellar-wallets-kit/core`** owns `Kit` instances, module
  contracts, events, signing operations, snapshots, and storage adapters.
- **`@stellar-wallets-kit/modules`** provides the built-in wallet
  modules and module-list helpers.
- **`@stellar-wallets-kit/kit`** provides the static
  `StellarWalletsKit` facade, default instance, modal/button UI, themes, and
  compatibility exports.
- **React and Angular adapters** connect an existing instance or a configured
  instance to framework state APIs.

## Static facade and themes

Import the facade and shared UI values from the default package root:

```ts
import { StellarWalletsKit, SwkAppDarkTheme } from "@stellar-wallets-kit/kit";
```

The V2-compatible `/sdk`, `/types`, `/components`, and `/state` subpaths remain
available during V3. Direct mutable `/state` signals are a compatibility API;
new instance-based code should use snapshots and subscriptions.

## Wallet modules

Wallet implementations and `defaultModules()` are deliberately **not**
exported from the default package root. Import only the modules you need:

```ts
import { StellarWalletsKit, SwkAppDarkTheme } from "@stellar-wallets-kit/kit";
import { AlbedoModule } from "@stellar-wallets-kit/kit/modules/albedo";
import { VarialModule } from "@stellar-wallets-kit/kit/modules/varial";
import { LobstrModule } from "@stellar-wallets-kit/kit/modules/lobstr";
import { xBullModule } from "@stellar-wallets-kit/kit/modules/xbull";

StellarWalletsKit.init({
  theme: SwkAppDarkTheme,
  modules: [new AlbedoModule(), new VarialModule(), new LobstrModule(), new xBullModule()],
});
```

For the standard list of integrations that need no constructor configuration,
import the helper from its canonical subpath:

```ts
import { StellarWalletsKit, SwkAppDarkTheme } from "@stellar-wallets-kit/kit";
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";

StellarWalletsKit.init({
  theme: SwkAppDarkTheme,
  modules: defaultModules(),
});
```

The default list is not the complete wallet list. Ledger, Trezor, HOT Wallet,
and WalletConnect have additional requirements; consult the
[wallet matrix](/wallets/supported-wallets-v3). Importing a list helper also
loads its dependency graph, so strict SSR consumers may prefer individual
module imports or client-only setup.

A standalone headless application can instead import modules directly from
`@stellar-wallets-kit/modules/wallets/<name>` and the helpers from
`.../wallets/utils`.
