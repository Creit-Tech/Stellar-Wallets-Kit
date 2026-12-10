# The easy way

This page shows the built-in UI flow. The [default quick start](/quick-start/default)
contains a complete signing and cleanup example, and the
[vanilla Vite example](https://github.com/Creit-Tech/Stellar-Wallets-Kit/tree/v3/examples/vanilla-vite)
shows the same APIs in an application.

## 1. Start the kit

Initialize the kit in the browser path of your application. Do not run wallet
setup while server-rendering:

```ts
import { StellarWalletsKit, SwkAppDarkTheme } from "@stellar-wallets-kit/kit";
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";

StellarWalletsKit.init({
  theme: SwkAppDarkTheme,
  modules: defaultModules(),
});
```

The default list excludes modules needing constructor configuration or extra
browser setup. See the [supported wallet matrix](/wallets/supported-wallets-v3)
before selecting integrations.

## 2. Insert the built-in connection button

`mountButton()` renders a connect/profile button and returns an explicit
unmount handle:

```ts
const buttonWrapper = document.querySelector<HTMLElement>("#buttonWrapper");
if (!buttonWrapper) throw new Error("Missing #buttonWrapper");

const button = StellarWalletsKit.mountButton(buttonWrapper);
```

The button follows the kit's [theme](/theme/custom-styles). For an unstyled mode
that uses your own CSS classes:

```ts
import { ButtonMode } from "@stellar-wallets-kit/kit/components";

const customButton = StellarWalletsKit.mountButton(buttonWrapper, {
  mode: ButtonMode.free,
  classes: "btn btn-primary",
});
```

## 3. Listen to updates

Keep the unsubscribe returned by each event registration:

```ts
import { KitEventType } from "@stellar-wallets-kit/kit";

const unsubscribeState = StellarWalletsKit.on(KitEventType.STATE_UPDATED, (event) => {
  console.log(event.payload.address, event.payload.networkPassphrase);
});

const unsubscribeDisconnect = StellarWalletsKit.on(KitEventType.DISCONNECT, () => {
  // Clear application state associated with the wallet session.
});
```

## 4. Sign and clean up

Once connected, read the active address and request a signature:

```ts
import { Networks, parseError } from "@stellar-wallets-kit/kit";

try {
  const { address } = await StellarWalletsKit.getAddress();
  const { signedTxXdr } = await StellarWalletsKit.signTransaction(tx.toXdr(), {
    networkPassphrase: Networks.TESTNET,
    address,
  });
  // Submit signedTxXdr separately through your Stellar transaction flow.
} catch (error) {
  console.error(parseError(error));
}
```

When the UI is removed, run all cleanup functions. Dispose the kit only at final
owner teardown, not during a temporary rerender:

```ts
unsubscribeState();
unsubscribeDisconnect();
button.unmount();
customButton.unmount();
// At final default-kit teardown only:
await StellarWalletsKit.instance.dispose();
```
