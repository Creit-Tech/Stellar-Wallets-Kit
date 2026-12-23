# Quick start: React

Install the default UI, React adapter, and core contracts used by the explicit
ownership examples below (React ≥ 18 is a peer dependency):

```shell
npm install @stellar-wallets-kit/kit @stellar-wallets-kit/react @stellar-wallets-kit/core
```

## Provider, state, and actions

Create module configuration once. The explicit namespace prevents this
provider-owned instance from sharing persistent state with another kit:

```tsx
import { KitConnectButton, KitProvider, useAddress, useKitActions, useKitModals } from "@stellar-wallets-kit/react";
import { parseError, SwkAppDarkTheme } from "@stellar-wallets-kit/kit";
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";
import type { KitConfigWithSep60 } from "@stellar-wallets-kit/kit/types";

const config: KitConfigWithSep60 = {
  modules: defaultModules(),
  storageNamespace: "my-react-app:wallet:",
  sep60: { enabled: true }, // Optional; discovery is off unless enabled.
};

function WalletPanel() {
  const address = useAddress();
  const { disconnect, getAddress, signTransaction } = useKitActions();
  const { authModal } = useKitModals();

  async function sign(unsignedTransactionXdr: string): Promise<void> {
    try {
      const current = await getAddress();
      const { signedTxXdr } = await signTransaction(unsignedTransactionXdr, {
        address: current.address,
      });
      console.log("Signed, but not submitted:", signedTxXdr);
    } catch (error) {
      const parsed = parseError(error);
      console.error(`Signing failed (${parsed.code}): ${parsed.message}`);
    }
  }

  return (
    <>
      <KitConnectButton />
      <button onClick={() => void authModal().catch(console.error)}>Connect</button>
      <button onClick={() => void disconnect()}>Disconnect</button>
      <p>{address ? `${address.slice(0, 4)}…${address.slice(-6)}` : "Not connected"}</p>
      {/* Pass an unsigned XDR string from your transaction-building flow to sign(). */}
    </>
  );
}

export default function App() {
  return (
    <KitProvider config={config} theme={SwkAppDarkTheme}>
      <WalletPanel />
    </KitProvider>
  );
}
```

Pass `theme` to the provider when using `config` or a custom `kit`; it themes the
button and modals mounted by that exact kit. `StellarWalletsKit.setTheme()` only
updates the shared default kit used by a provider without `config` or `kit`.

The optional `sep60` block enables announced-provider discovery for this exact
kit. `useSupportedWallets()` and mounted modals use the shared coordinator, so
late announcements update hooks and the open picker. See the
[React SEP-60 section](/wallets/sep60#react-and-angular) for existing instances.

Not every module supports every signing method. Handle the same rejections for
`signMessage`, `signAuthEntry`, and optional `signAndSubmitTransaction`.

## Hooks

| Hook                    | What it gives you                                        |
| ----------------------- | -------------------------------------------------------- |
| `useKit()`              | The kit instance in scope                                |
| `useKitState()`         | The full snapshot through `useSyncExternalStore`         |
| `useAddress()`          | The connected address, if any                            |
| `useWallet()`           | The selected module, if any                              |
| `useNetwork()`          | The selected network passphrase                          |
| `useSupportedWallets()` | The evaluated wallet list plus `refresh()`               |
| `useKitEvent(type, cb)` | Kit events with React effect cleanup                     |
| `useKitActions()`       | Address, wallet/network, signing, and disconnect actions |
| `useKitModals()`        | The shared authentication/profile modals                 |

## Configured and custom modules

A configured module is added to the same array as the defaults. Custom wallet
modules implement `ModuleInterface` from core and are instantiated fresh for
the kit:

```ts
const configWithCustomModule: KitConfigWithSep60 = {
  modules: [
    ...defaultModules(),
    new MyWalletModule(), // Your ModuleInterface implementation
  ],
  storageNamespace: "my-react-app:wallet:",
};
```

See [creating a wallet module](/wallets/create-wallet-module) for the complete
contract and listener cleanup, and the [wallet guides](/wallets/supported-wallets-v3)
for WalletConnect/hardware constructor options.

## Ownership and cleanup

- No provider props: use the shared default kit behind the static facade.
- `kit`: use an instance owned by your application.
- `config`: create a dedicated instance for the provider tree.

Provider event hooks and mounted button components clean up their own React
work. A kit itself is **not** disposed automatically on provider unmount, which
avoids tearing down a session during StrictMode's development remounts.

For deterministic ownership, create the kit outside the provider, pass it with
`kit`, and dispose it only when the application is permanently finished with
it:

```ts
import { Kit } from "@stellar-wallets-kit/core";
import { configureSep60 } from "@stellar-wallets-kit/kit/sdk";

const { sep60, ...coreConfig } = config;
const ownedKit = new Kit(coreConfig);
configureSep60(ownedKit, sep60);
// <KitProvider kit={ownedKit}>...</KitProvider>

// At final application teardown (not an ordinary component rerender):
await ownedKit.dispose(); // Also makes its SEP-60 discovery inert.
```

Unsubscribe any direct `kit.on()`/`kit.subscribe()` calls as well. See the
[headless core quick start](/quick-start/core) for the disposal contract.

## Next.js / App Router

Mark consuming components as client components (`"use client"`) and keep wallet
module setup in the client path. Core SSR safety does not guarantee strict Node
ESM compatibility for every vendor-backed wallet entry. See the
[SSR notes](/ssr).

A complete example lives in
[`examples/nextjs`](https://github.com/Creit-Tech/Stellar-Wallets-Kit/tree/v3/examples/nextjs).
