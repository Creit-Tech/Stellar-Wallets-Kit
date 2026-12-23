# Creating a wallet module

A wallet module adapts a wallet or signing service to the kit. Import the
current V3 contracts from the headless core package (or from the default
package's compatibility `/types` entry):

```ts
import {
  Kit,
  ModuleType,
  type HardwareWalletModuleInterface,
  type IOnChangeEvent,
  type ModuleContext,
  type ModuleInterface,
  type Unsubscribe,
} from "@stellar-wallets-kit/core";
```

Third-party module packages should declare
`@stellar-wallets-kit/core` as a peer dependency. Do not import
workspace-internal source paths.

## Required module contract

Each hot/bridge module exposes product metadata and these operations:

```ts
interface RequiredModuleMembers {
  moduleType: ModuleType;
  productId: string;
  productName: string;
  productUrl: string;
  productIcon: string;

  // Resolve within the kit's availability budget. Return false on unsupported platforms.
  isAvailable(): Promise<boolean>;

  // Request access/read an address. `path` is primarily for hardware wallets.
  getAddress(params?: { path?: string; skipRequestAccess?: boolean }): Promise<{ address: string }>;

  signTransaction(
    xdr: string,
    opts?: { networkPassphrase?: string; address?: string; path?: string },
  ): Promise<{ signedTxXdr: string; signerAddress?: string }>;

  signAuthEntry(
    authEntry: string,
    opts?: { networkPassphrase?: string; address?: string; path?: string },
  ): Promise<{ signedAuthEntry: string; signerAddress?: string }>;

  signMessage(
    message: string,
    opts?: { networkPassphrase?: string; address?: string; path?: string },
  ): Promise<{ signedMessage: string; signerAddress?: string }>;

  getNetwork(): Promise<{ network: string; networkPassphrase: string }>;
}
```

If an operation is unsupported, reject with the kit/vendor error shape (or use
`parseError` to normalize errors) rather than returning an empty successful
result. Keep `productId` stable and unique. `isAvailable()` should complete in
under one second, and optional `isPlatformWrapper()` should complete in under
500 ms so availability discovery is not stalled.

For a hardware module, `HardwareWalletModuleInterface` adds:

```ts
getAddresses(page?: number): Promise<Array<{ publicKey: string; index: number }>>;
```

## Optional methods and lifecycle hooks

The full `ModuleInterface` also supports:

```ts
interface OptionalModuleMembers {
  isPlatformWrapper?(): Promise<boolean>;
  onChange?(callback: (event: IOnChangeEvent) => void): void | Unsubscribe;
  attach?(context: ModuleContext): void;
  detach?(): void;
  disconnect?(): Promise<void>;
  signAndSubmitTransaction?(
    xdr: string,
    opts?: { networkPassphrase?: string; address?: string },
  ): Promise<{ status: "success" | "pending" }>;
}
```

These hooks are optional; an existing V2 module does not need to add instance
hooks just to satisfy V3.

- **`attach(context)`** runs when a module is registered. Use the context for
  the owning kit's network, active address, hardware/WalletConnect mappings,
  disconnect action, and guarded `storage` rather than global kit state.
- **`onChange(callback)`** reports account/network changes. Return an
  unsubscribe function when possible. V2-style `void` implementations are
  accepted, but must clean up their own listeners in `detach()` or
  `disconnect()`.
- **`detach()`** runs when the module is removed or its kit is disposed. Clear
  context references and release listeners/resources that are not already
  covered by the returned unsubscribe.
- **`disconnect()`** closes wallet-owned asynchronous sessions/transports. The
  kit awaits it and resets session state even if vendor cleanup fails.
- **`signAndSubmitTransaction`** is for wallets that coordinate submission
  themselves. It is not required for normal sign-then-submit application flows.

## Account-change cleanup outline

The following is a lifecycle excerpt; a real module also implements all
required signing and address methods above:

```ts
class ExampleModule implements ModuleInterface {
  // Product fields and required wallet methods are omitted in this excerpt.
  private context?: ModuleContext;
  private stopVendorListener?: Unsubscribe;

  attach(context: ModuleContext): void {
    this.context = context;
  }

  onChange(callback: (event: IOnChangeEvent) => void): Unsubscribe {
    // `vendorSubscribe` must call the callback after address/network changes
    // and return its own cleanup function.
    const unsubscribeVendor = vendorSubscribe(callback);
    let active = true;

    const unsubscribe = (): void => {
      if (!active) return;
      active = false;
      unsubscribeVendor();
    };
    this.stopVendorListener = unsubscribe;
    return unsubscribe;
  }

  detach(): void {
    this.stopVendorListener?.();
    this.stopVendorListener = undefined;
    this.context = undefined;
  }

  async disconnect(): Promise<void> {
    this.stopVendorListener?.();
    this.stopVendorListener = undefined;
    await vendorDisconnect();
  }
}
```

Make cleanup idempotent and ensure a second subscription does not leave the
first listener active. If a vendor requires polling or late-injected-provider
discovery, stop its timers in both the returned unsubscribe and `detach()`.

## Registration and ownership

Create a new module object for every kit. Sharing one object between kits would
also share its context, listeners, and wallet session, so registration rejects
that usage:

```ts
const firstKit = new Kit({
  modules: [new ExampleModule()],
  storageNamespace: "my-app:first-wallet:",
});
const secondKit = new Kit({
  modules: [new ExampleModule()],
  storageNamespace: "my-app:second-wallet:",
});
```

When a provider is discovered after initialization, use
`kit.registerModules([module])` instead of replacing the full list with
`setModules()`. Additive registration preserves existing modules and selection,
notifies subscribers, and rejects duplicate instances/product IDs. Follow it
with `kit.refreshSupportedWallets()` to update availability data.

For event-based SEP-43 provider discovery, the
[SEP-60 guide](/wallets/sep60#standalone-headless-usage) includes a complete
headless registration example. Wallet publishers should document their stable
`rdns` so applications and the kit registry can map it accurately.

Finally, test availability timeouts, rejected requests, account/network change
cleanup, repeated unsubscribe/detach calls, disconnect failures, and disposal
with your wallet SDK mocked. These tests do not replace manual compatibility
checks with a real wallet/device before publishing the integration.
