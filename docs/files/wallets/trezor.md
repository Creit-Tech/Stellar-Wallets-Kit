# Trezor wallets

**Trezor (not Ledger)** requires its own application manifest and Trezor
Connect browser/device flow. The module installs its vendor-required browser
`Buffer` during lazy initialization, so no application-level polyfill is needed.
The previous guides sometimes mixed these hardware-wallet warnings; use the
configuration below specifically for `TrezorModule`.

```ts
import { StellarWalletsKit } from "@stellar-wallets-kit/kit";
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";
import { TrezorModule } from "@stellar-wallets-kit/kit/modules/trezor";

StellarWalletsKit.init({
  modules: [
    ...defaultModules(),
    new TrezorModule({
      appName: "Your application",
      appUrl: "https://your-app.example",
      email: "support@your-app.example",
    }),
  ],
});
```

Use your real application name, deployed HTTPS URL, and contact email in the
manifest. Trezor Connect can open iframe/popup/device flows that require browser
permissions and a user gesture.

## Constructor parameters

```ts
export interface ITrezorModuleParams {
  appUrl: string;
  appName: string;
  email: string;
  debug?: boolean;
  lazyLoad?: boolean;
  coreMode?: "auto" | "iframe" | "popup";
}
```

`lazyLoad` and `coreMode` configure the underlying Trezor Connect behavior; they
do not make all Trezor imports or operations server-side safe.

## Initialization and availability

The constructor stores the manifest without starting Trezor Connect. The vendor
SDK is dynamically loaded and initialized during availability discovery or a
wallet operation. Consequently, availability checks in a non-browser
environment return `false`, and the first browser discovery/request can include
SDK initialization time. Present loading and recoverable connection-error UI;
do not assume the first click always completes immediately.

## Accounts and derivation paths

Trezor uses paths such as `m/44'/148'/0'` for account discovery and signing. The
built-in hardware account picker calls `getAddresses(page)` and associates the
chosen address with its path on the owning kit. Direct callers can supply an
explicit `path` or the previously selected `address`.

The module does not support `signMessage`, `signAuthEntry`, or `getNetwork`.
Handle rejected requests, unavailable devices, blocked popups, and initialization
failures as wallet errors.
