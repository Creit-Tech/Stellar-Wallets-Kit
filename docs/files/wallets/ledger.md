# Ledger wallets

Ledger support has browser requirements in addition to the package install:

- A WebUSB-capable browser and a supported device/transport path. Browsers or
  embedded webviews without WebUSB cannot use this module directly.
- A secure application context, user permission/user gesture where required,
  and the Stellar app available on the device.
  The Ledger module supplies its vendor-required browser `Buffer` immediately
  before opening a transport. **You do not need to add a polyfill to your application
  or HTML.** The implementation is scoped to this hardware integration and does
  not affect the lightweight facade or unrelated modules. An application-provided
  `globalThis.Buffer` is preserved when already present.

Register Ledger programmatically in the normal browser initialization:

```ts
import { StellarWalletsKit } from "@stellar-wallets-kit/kit";
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";
import { LedgerModule } from "@stellar-wallets-kit/kit/modules/ledger";

StellarWalletsKit.init({
  modules: [...defaultModules(), new LedgerModule()],
});
```

## Accounts and derivation paths

Ledger uses derivation paths such as `44'/148'/0'`. The built-in hardware
account picker calls `getAddresses(page)` and records the selected address/path
on the owning kit. When signing directly, pass the `address` used during that
selection or an explicit `path`:

```ts
const { signedTxXdr } = await StellarWalletsKit.signTransaction(unsignedXdr, {
  address,
  // Alternatively: path: "44'/148'/0'",
});
```

The module does not support `signMessage`, `signAuthEntry`, or `getNetwork`.
Handle disconnected transports, unsupported WebUSB, rejected requests, and an
address that has not been loaded from the current device as wallet errors.
