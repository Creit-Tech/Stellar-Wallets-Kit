# Quick start: default UI and vanilla TypeScript

The default package provides the static `StellarWalletsKit` facade and the
built-in authentication/profile UI. This is the shortest V3 path for vanilla
TypeScript, Preact, Vue, or Svelte applications.

```shell
npm install @stellar-wallets-kit/kit @stellar/stellar-sdk
```

The Stellar SDK is used below to build an example transaction. Install only the
kit if another part of your application creates transaction XDR.

## Initialize and mount

Keep facade/theme imports at the root and import wallet helpers from
`/modules/utils`:

```ts
import { KitEventType, Networks, StellarWalletsKit, SwkAppDarkTheme, parseError } from "@stellar-wallets-kit/kit";
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";

StellarWalletsKit.init({
  modules: defaultModules(),
  network: Networks.TESTNET,
  theme: {
    ...SwkAppDarkTheme,
    primary: "#8b7cff",
  },
});

const host = document.querySelector<HTMLElement>("#connect-button");
if (!host) throw new Error("Add a #connect-button element");

const button = StellarWalletsKit.mountButton(host);
const unsubscribe = StellarWalletsKit.on(KitEventType.STATE_UPDATED, (event) => {
  console.log("Address:", event.payload.address);
  console.log("Network:", event.payload.networkPassphrase);
});
```

The default helper registers integrations that need no constructor
configuration. It does not configure WalletConnect, Ledger, Trezor, or HOT
Wallet; see the [wallet matrix](/wallets/supported-wallets-v3).

To opt into event-based discovery for wallets that announce a SEP-43 provider,
add `sep60: { enabled: true }` to `StellarWalletsKit.init`. Announced providers
become dynamic modules and late announcements update the picker. See the
[SEP-60 discovery guide](/wallets/sep60) for precedence and configuration.

## Signing action and errors

The following builds an unsigned sample transaction, asks the selected wallet
to sign it, and displays a normalized error if no wallet is connected, the user
rejects the request, or the wallet cannot sign:

```ts
import { Account, Operation, TransactionBuilder } from "@stellar/stellar-sdk";

async function signSampleTransaction(): Promise<void> {
  try {
    const { address } = await StellarWalletsKit.getAddress();
    const transaction = new TransactionBuilder(new Account(address, "-1"), {
      networkPassphrase: Networks.TESTNET,
      fee: "100",
    })
      .addOperation(Operation.manageData({ name: "kit-demo", value: "hello" }))
      .setTimeout(30)
      .build();

    const { signedTxXdr } = await StellarWalletsKit.signTransaction(transaction.toXdr(), {
      address,
      networkPassphrase: Networks.TESTNET,
    });
    console.log("Signed, but not submitted:", signedTxXdr);
  } catch (error) {
    const parsed = parseError(error);
    console.error(`Signing failed (${parsed.code}): ${parsed.message}`);
  }
}
```

A production transaction needs a real account sequence and your application's
submission flow. This sample only demonstrates the signing action.

## Custom modules

Implement `ModuleInterface` from `@stellar-wallets-kit/core`, create a
fresh module object, and add it to the list passed to `init`:

```ts
import { WalletConnectModule } from "@stellar-wallets-kit/kit/modules/wallet-connect";

StellarWalletsKit.init({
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
});
```

For your own wallet integration, replace `WalletConnectModule` with an instance
of your `ModuleInterface` implementation. See the
[custom module lifecycle guide](/wallets/create-wallet-module).

## Cleanup

Unmount the button and unsubscribe event listeners when their UI is removed.
Dispose the kit only when its owner is permanently finished with the default
instance; disposal disconnects and unregisters its modules.

```ts
async function disposeWalletUi(): Promise<void> {
  unsubscribe();
  button.unmount();
  host.replaceChildren();
  await StellarWalletsKit.instance.dispose();
}
```

Do not run this cleanup during a temporary rerender that still needs the shared
kit. The complete
[`examples/vanilla-vite`](https://github.com/Creit-Tech/Stellar-Wallets-Kit/tree/v3/examples/vanilla-vite)
example separates Vite hot-update unmount/subscription cleanup from its explicit
final disposal API.
