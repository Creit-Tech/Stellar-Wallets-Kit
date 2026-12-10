# @stellar-wallets-kit/core

## 3.0.0-beta.1

### Major Changes

- V3: npm-first monorepo, instance-based architecture, framework adapters.

  - The default package moves from the `@creit-tech` (JSR) to the `@creit.tech`
    (npm) scope; every V2 subpath (`./sdk`, `./state`, `./types`, `./components`,
    `./modules/*`) keeps working.
  - New headless core package with instance-owned state, guarded injectable
    storage, final disposal, and optional lifecycle hooks for wallet modules.
    Independent kits default to memory-only sessions; namespaced persistence
    is explicit.
  - New `@creit.tech/stellar-wallets-kit-modules` package with one subpath per
    wallet; `./modules/freighter` remains a deprecated alias of Varial.
  - New React and Angular adapters.
  - The core entry avoids DOM access at import time and guards browser storage
    access. Wallet availability and signing still require the browser/device;
    vendor-backed module entries have their own SSR/ESM requirements.
