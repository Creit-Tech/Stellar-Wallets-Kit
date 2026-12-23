# Starting the kit

Initialize the static facade with the wallet modules your application supports.
Keep browser initialization in the client path of an SSR application:

```ts
import { StellarWalletsKit } from "@stellar-wallets-kit/kit";
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";

StellarWalletsKit.init({ modules: defaultModules() });
```

Wallet modules and list helpers are not exported from the default package root.
`defaultModules()` includes integrations that need no constructor configuration;
add WalletConnect, Ledger, Trezor, HOT Wallet, or a custom module explicitly
when required.

## Initialization parameters

```ts
export interface StellarWalletsKitInitParams {
  modules: ModuleInterface[];
  selectedWalletId?: string;
  network?: Networks;
  theme?: SwkAppTheme;

  authModal?: {
    showInstallLabel?: boolean;
    hideUnsupportedWallets?: boolean;
  };

  sep60?: {
    enabled?: boolean; // default false
    settleMs?: number; // default 500
    extraRdnsMap?: Record<string, string>; // aliases: rdns -> registered module productId
  };
}
```

SEP-60 provider discovery is disabled by default. Set `sep60.enabled` to discover
announced SEP-43 wallets and add unclaimed providers as dynamic modules. See the
[SEP-60 guide](/wallets/sep60) for late announcements, legacy precedence, custom
`rdns` mappings, standalone usage, and security requirements. React
`KitProvider` and Angular `provideStellarWalletsKit()` accept the same option
through `KitConfigWithSep60`.

Only `modules` is required. The facade operates on a shared default `Kit`; use
`new Kit(config)` from core for independent ownership and storage options.
Independent kits default to memory-only sessions; set a unique
`storageNamespace` for each persistent multi-instance configuration.
