# The kit's structure

V3 separates headless state and wallet operations from the built-in UI:

- **`@stellar-wallets-kit/core`** owns `Kit` instances, module
  contracts, events, signing operations, snapshots, and storage adapters.
- **`@stellar-wallets-kit/modules`** provides the built-in wallet
  modules and module-list helpers.
- **`@stellar-wallets-kit/kit`** provides the static
  `StellarWalletsKit` facade, default instance, modal/button UI, themes, and
  compatibility exports.
- **`@stellar-wallets-kit/sep60`** provides browser provider discovery and a
  SEP-43-to-module adapter. The default kit lazy-loads it only when SEP-60 is enabled.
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

## Dynamic registration and SEP-60

Use `kit.registerModules([module])` when a module becomes available after the
kit was initialized. Registration preserves existing modules and selection,
validates duplicate instances/product IDs, and notifies state subscribers.
Call `kit.refreshSupportedWallets()` afterward to refresh availability data.

The default facade, React `KitProvider`, and Angular `provideStellarWalletsKit()`
can perform that flow automatically for announced SEP-43 providers when
`sep60.enabled` is true. They coalesce refreshes and update an already-open
picker for late announcements. See the
[SEP-60 discovery guide](/wallets/sep60) for the opt-in configuration and
legacy-first precedence policy.
