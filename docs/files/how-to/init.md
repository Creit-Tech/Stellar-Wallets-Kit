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
}
```

Only `modules` is required. The facade operates on a shared default `Kit`; use
`new Kit(config)` from core for independent ownership and storage options.
Independent kits default to memory-only sessions; set a unique
`storageNamespace` for each persistent multi-instance configuration.
