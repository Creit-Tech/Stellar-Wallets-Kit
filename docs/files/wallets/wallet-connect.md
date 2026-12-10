# WalletConnect

WalletConnect requires your own project ID and accurate application metadata.
It is not included in `defaultModules()` because those values are application
specific.

```ts
import { StellarWalletsKit } from "@stellar-wallets-kit/kit";
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";
import { WalletConnectModule, WalletConnectTargetChain } from "@stellar-wallets-kit/kit/modules/wallet-connect";

StellarWalletsKit.init({
  modules: [
    ...defaultModules(),
    new WalletConnectModule({
      projectId: "YOUR_PROJECT_ID",
      metadata: {
        name: "Your application",
        description: "Your application description",
        icons: ["https://your-app.example/icon.png"],
        url: "https://your-app.example",
      },
      allowedChains: [WalletConnectTargetChain.PUBLIC, WalletConnectTargetChain.TESTNET],
    }),
  ],
});
```

For a Vite application, put the ID in `.env.local` and read it with
`import.meta.env.VITE_WALLETCONNECT_PROJECT_ID`; do not commit a shared/private
project ID. See `examples/vite-preact/.env.example` for an optional-module
pattern. Register the ID and allowed application origins in your WalletConnect
dashboard according to its current service rules.

## Parameters

```ts
import type { SignClientTypes } from "@walletconnect/types";
import type { CreateAppKit } from "@reown/appkit/core";

export type TWalletConnectModuleParams = {
  projectId: string;
  metadata: Required<CreateAppKit>["metadata"];
  allowedChains?: WalletConnectTargetChain[];
  signClientOptions?: SignClientTypes.Options;
  appKitOptions?: CreateAppKit;
};

export enum WalletConnectTargetChain {
  PUBLIC = "stellar:pubnet",
  TESTNET = "stellar:testnet",
}
```

When `allowedChains` is omitted, connection requests target PUBLIC. Include the
chain(s) your application actually uses and pass the matching network
passphrase to signing calls.

## Capabilities and sessions

Transaction signing is requested as a required method. Message,
authorization-entry, and sign-and-submit methods are requested through optional
namespaces, so availability depends on the wallet and approved session. Handle
unsupported-method and expired-session errors instead of assuming all three
operations are available.

The kit maps connected addresses to WalletConnect topics on its owning
instance. Use a unique `storageNamespace` for an independently owned persistent
kit, create a fresh `WalletConnectModule` per kit, and call `disconnect()` (or
final `dispose()`) to run the module's session cleanup. Browser persistence does
not guarantee that the remote wallet session remains valid.

The constructor retains configuration without starting SignClient or Reown.
Those resources are dynamically imported and initialized during availability
discovery or wallet use. Initialization and presentation still require browser
services/UI: keep wallet operations in the client path of an SSR application and
consult the [SSR guide](/ssr). Lazy initialization does not guarantee that the
remote service/project configuration is valid or that a remote session persists.
