# Connect a wallet

Before requesting an address or a signature, let the user choose a wallet and
grant access. This is called authentication in the UI, but it only establishes
wallet access; it is not an application login or proof of account ownership.

```ts
import { StellarWalletsKit, parseError } from "@stellar-wallets-kit/kit";

try {
  const { address } = await StellarWalletsKit.authModal();
  console.log("Wallet granted access to", address);
} catch (error) {
  // Closing the modal and rejecting wallet access both reject the promise.
  console.error(parseError(error));
}
```

After a successful connection, the kit stores the selected address in its
session state. The static default facade may restore compatible state on a
later visit when browser persistence is available, but an application must
still handle a missing/stale address and let the user reconnect. Independent
`Kit` instances use memory-only session state unless persistence is explicitly
configured.

Do not use the presence of an address as authorization. If your backend needs
to authenticate the user, implement an appropriate challenge/signature flow
and verify it server-side.

## Auth modal parameters

```ts
export type AuthModalParams = {
  container?: HTMLElement;
};
```

Pass `container` to mount the modal into a specific element. Otherwise it is
attached to `document.body`. Calling the modal and all other wallet operations
belongs in the browser path of your application.
