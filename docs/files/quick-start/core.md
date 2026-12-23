# Quick start: headless core

The core package provides framework-independent `Kit` instances for custom UI,
explicit ownership, and multi-instance applications. Install both core and the
wallet-module provider:

```shell
npm install @stellar-wallets-kit/core @stellar-wallets-kit/modules
```

## Create, connect, and sign

```ts
import { Kit, KitEventType, Networks, parseError } from "@stellar-wallets-kit/core";
import { defaultModules } from "@stellar-wallets-kit/modules/wallets/utils";
import { XBULL_V2_ID } from "@stellar-wallets-kit/modules/wallets/xbull-v2";

const kit = new Kit({
  modules: defaultModules(),
  network: Networks.TESTNET,
  // A unique namespace opts this independent instance into guarded browser persistence.
  storageNamespace: "my-app:primary-wallet:",
});

// Selecting and requesting access are separate application decisions.
kit.setWallet(XBULL_V2_ID);
const { address } = await kit.fetchAddress();

async function sign(unsignedTransactionXdr: string): Promise<string | undefined> {
  try {
    const { signedTxXdr } = await kit.signTransaction(unsignedTransactionXdr, { address });
    return signedTxXdr;
  } catch (error) {
    const parsed = parseError(error);
    console.error(`Wallet error ${parsed.code}: ${parsed.message}`);
    return undefined;
  }
}

const unsubscribeState = kit.subscribe((snapshot) => {
  console.log(snapshot.activeAddress, snapshot.selectedNetwork);
});

const unsubscribeDisconnect = kit.on(KitEventType.DISCONNECT, () => {
  console.log("Wallet disconnected");
});
```

`signAuthEntry`, `signMessage`, `getNetwork`, and `signAndSubmitTransaction` are
also exposed, but support depends on the selected module and connected wallet.
Catch the same normalized errors rather than assuming every wallet implements
every operation.

## Storage and instance isolation

An independent `new Kit()` uses memory-only session state by default. Choose one
of these explicit alternatives when needed:

- `storageNamespace: "a-unique-prefix:"` enables guarded browser persistence
  under that prefix.
- `storage` supplies a custom `StorageLike` adapter.
- `persistSession: true` explicitly requests the legacy key family and should
  generally be reserved for a deliberately shared/default session, not multiple
  independent kits.

Use a unique namespace for every persistent multi-instance panel. State,
storage, modules, and subscriptions are otherwise instance-owned. A module
object cannot be shared between kits: call `defaultModules()` again or construct
fresh modules for each instance.

## Add configured or custom modules

Individual modules come from the modules package's `/wallets/*` entries:

```ts
import { WalletConnectModule } from "@stellar-wallets-kit/modules/wallets/wallet-connect";

const configuredKit = new Kit({
  modules: [
    ...defaultModules(),
    new WalletConnectModule({
      projectId: "YOUR_OWN_PROJECT_ID",
      metadata: {
        name: "Your application",
        description: "Your application description",
        url: window.location.origin,
        icons: [],
      },
    }),
  ],
  storageNamespace: "my-app:bridge-wallet:",
});
```

A custom integration follows the same pattern: implement `ModuleInterface` from
core and add a fresh instance to `modules`. Optional `attach(context)` and
`detach()` hooks provide instance context and cleanup; `onChange` can return an
unsubscribe function. See [creating a wallet module](/wallets/create-wallet-module).

For a default-package application, the canonical helper path is
`@stellar-wallets-kit/kit/modules/utils`; the direct
`@stellar-wallets-kit/modules/wallets/utils` path above avoids installing the
built-in UI for a standalone headless setup.

## Register modules after initialization

Use `registerModules()` for providers discovered at runtime. It adds modules
without replacing or reattaching existing ones, and rejects duplicate module
instances and product IDs:

```ts
kit.registerModules([runtimeModule]);
const supportedWallets = await kit.refreshSupportedWallets();
```

The `@stellar-wallets-kit/sep60` package supplies the discovery listener and a
SEP-43-to-`ModuleInterface` adapter for announced providers. Use
`configureSep60(kit, options)` from `@stellar-wallets-kit/kit/sdk` to reuse the
default/framework coordinator on an existing kit, or integrate discovery and
registration manually as shown in the
[standalone SEP-60 example](/wallets/sep60#standalone-headless-usage). Core's
`KitConfig` itself remains browser-agnostic and does not interpret `sep60`.

## Cleanup and SSR

Unsubscribe listeners and dispose explicitly owned kits. `dispose()` awaits
wallet disconnection, runs module listener/lifecycle cleanup, unregisters
modules, and releases the kit's subscriptions. Treat disposal as final.

```ts
async function closeKit(): Promise<void> {
  unsubscribeState();
  unsubscribeDisconnect();
  await kit.dispose();
}
```

The core entry is safe to import in Node.js/SSR. That statement does not extend
to every vendor-backed wallet entry or operation; keep module configuration and
wallet interactions in the browser path and consult the [SSR guide](/ssr).
