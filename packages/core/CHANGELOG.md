# @stellar-wallets-kit/core

## 3.0.0-beta.2

### Minor Changes

- a05eaf8: Add opt-in SEP-60 provider discovery with dynamically registered SEP-43 wallet modules, late-announcement picker updates, legacy-module precedence, and canonical rdns identities. Add `Kit.registerModules()` for additive module registration and `Kit.onDispose()` for deterministic integration teardown. React `KitProvider` and Angular `provideStellarWalletsKit()` accept `KitConfigWithSep60`, share exact-kit discovery/modal refreshes, and stop discovery during kit disposal.

  **Breaking:** `VARIAL_ID`/`FREIGHTER_ID` and `VarialModule.productId` are now `app.freighter` instead of `varial`. The `./modules/varial` import path is unchanged, but applications using raw IDs and persisted selections containing `varial` must migrate or reconnect. Dynamic SEP-60 modules use the exact lowercase rdns as their product ID, with alias mappings reserved for non-canonical custom IDs.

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
