# Supported wallets

All built-in wallet modules live in
`@stellar-wallets-kit/modules`, with one import path per wallet.
The default package re-exports those paths under `./modules/*`.

```ts
import { LedgerModule } from "@stellar-wallets-kit/kit/modules/ledger";
// Direct modules-package equivalent:
import { LedgerModule as DirectLedgerModule } from "@stellar-wallets-kit/modules/wallets/ledger";
```

The module-list helpers are available from
`@stellar-wallets-kit/kit/modules/utils` in default-package apps, or
`@stellar-wallets-kit/modules/wallets/utils` in a headless install.

| Wallet        | ID               | Type            | `defaultModules()` | `sep43Modules()` | Requirements / notes                                                                               |
| ------------- | ---------------- | --------------- | ------------------ | ---------------- | -------------------------------------------------------------------------------------------------- |
| Albedo        | `albedo`         | Hot wallet      | Yes                | -                | Popup-based                                                                                        |
| Bitget Wallet | `BitgetWallet`   | Hot wallet      | Yes                | -                | Browser extension injection                                                                        |
| Cactus Link   | `cactuslink`     | Hot wallet      | Yes                | -                | Provider integration                                                                               |
| D'CENT        | `dcent`          | Hot wallet      | Yes                | Yes              | Mobile in-app provider                                                                             |
| Fordefi       | `fordefi`        | Hot wallet      | Yes                | -                | Browser extension; **no constructor/API configuration required**; `signAuthEntry` is not supported |
| GHOSTSIG      | `ghostsig`       | Hot wallet      | Yes                | Yes              | Popup-based; allow popups                                                                          |
| Hana Wallet   | `hana`           | Hot wallet      | Yes                | -                | Browser extension injection                                                                        |
| HOT Wallet    | `hot-wallet`     | Hot wallet      | -                  | -                | Vendor SDK/browser provider requirements apply                                                     |
| Klever Wallet | `klever`         | Hot wallet      | Yes                | -                | Provider integration                                                                               |
| Ledger        | `LEDGER`         | Hardware wallet | -                  | -                | WebUSB-capable browser and user gesture/device permission; vendor `Buffer` supplied lazily         |
| LOBSTR        | `lobstr`         | Hot wallet      | Yes                | -                | Browser extension injection                                                                        |
| MetaMask      | `metamask`       | Hot wallet      | Yes                | Yes              | SEP-0043 through `@metamask/multichain-api-client`; provider required                              |
| Nido          | `nido`           | Smart account   | -                  | -                | Popup-based passkey smart account (C-address); Soroban only; `base` required; modules package only |
| Noir          | `noir`           | Hot wallet      | Yes                | Yes              | Browser extension provider                                                                         |
| Locker        | `locker`         | Air-gapped      | Yes                | Yes              | Browser extension plus Locker Vault signing flow                                                   |
| OneKey Wallet | `onekey`         | Hot wallet      | Yes                | -                | Browser extension injection                                                                        |
| Rabet         | `rabet`          | Hot wallet      | Yes                | -                | Browser extension injection                                                                        |
| Scopuly       | `scopuly`        | Hot wallet      | Yes                | -                | Supports account/network change notifications                                                      |
| Trezor        | `TREZOR`         | Hardware wallet | -                  | -                | App manifest configuration and browser/device flow; vendor `Buffer` supplied lazily                |
| Varial        | `app.freighter`  | Hot wallet      | Yes                | Yes              | Formerly the Freighter integration; canonical SEP-60 ID (previously `varial`)                      |
| WalletConnect | `wallet_connect` | Bridge wallet   | -                  | -                | Your own WalletConnect project ID and app metadata                                                 |
| xBull         | `xbull`          | Hot wallet      | Yes                | -                | Original xBull connector                                                                           |
| xBull V2      | `xBull_v2`       | Hot wallet      | Yes                | Yes              | Popup-based; allow popups and configure an approved origin if needed                               |

“SEP-0043 list” here describes inclusion in the kit's `sep43Modules()` helper;
it is not a guarantee that every runtime wallet version exposes every optional
signing method. Check the selected wallet's actual capabilities and handle
signing errors.

## Requirements and caveats

- **Constructor configuration:** Trezor, WalletConnect and Nido require parameters.
  Fordefi does not. Add configuration-required modules explicitly instead of
  assuming `defaultModules()` supplies their application credentials.
- **Hardware wallets:** Ledger and Trezor implement
  `HardwareWalletModuleInterface` and use the built-in account picker. Their
  browser transport/device permissions apply; their required vendor `Buffer`
  is installed automatically during initialization rather than required in app HTML.
- **Popups:** Albedo, GHOSTSIG, Nido, and xBull V2 require a browser that permits the
  wallet popup. xBull V2 checks message origins and handles closed/stale popup
  channels.
- **Optional methods:** `signMessage`, `signAuthEntry`, `getNetwork`, and
  `signAndSubmitTransaction` support varies. For example, Fordefi does not
  support `signAuthEntry`, while WalletConnect requests message/auth-entry
  methods through optional namespaces that the connected wallet may decline.
- **Deprecated alias:** `./modules/freighter` resolves to Varial
  (`FreighterModule` extends `VarialModule`) and remains only as a V2
  compatibility alias. New code should import `./modules/varial`.

## SEP-60 announced wallets

The matrix lists built-in modules, not every wallet that can announce itself.
With `sep60: { enabled: true }` on the static facade, an unclaimed SEP-60
announcement becomes a dynamic module even when the wallet has no entry here.
Registered legacy modules keep precedence for matching or aliased `rdns`
identities. See the
[SEP-60 discovery guide](/wallets/sep60) for configuration and mappings.

## Custom modules

Implement `ModuleInterface` from the core package to add another integration;
see [creating a wallet module](/wallets/create-wallet-module). The required V2
wallet methods remain the foundation of the contract. Optional instance
lifecycle hooks and `onChange` cleanup are additive, not requirements for every
custom module.
