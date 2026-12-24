# @stellar-wallets-kit/kit

## 3.0.0-beta.2

### Minor Changes

- a05eaf8: Add opt-in SEP-60 provider discovery with dynamically registered SEP-43 wallet modules, late-announcement picker updates, legacy-module precedence, and canonical rdns identities. Add `Kit.registerModules()` for additive module registration and `Kit.onDispose()` for deterministic integration teardown. React `KitProvider` and Angular `provideStellarWalletsKit()` accept `KitConfigWithSep60`, share exact-kit discovery/modal refreshes, and stop discovery during kit disposal.

  **Breaking:** `VARIAL_ID`/`FREIGHTER_ID` and `VarialModule.productId` are now `app.freighter` instead of `varial`. The `./modules/varial` import path is unchanged, but applications using raw IDs and persisted selections containing `varial` must migrate or reconnect. Dynamic SEP-60 modules use the exact lowercase rdns as their product ID, with alias mappings reserved for non-canonical custom IDs.

### Patch Changes

- Updated dependencies [a05eaf8]
  - @stellar-wallets-kit/core@3.0.0-beta.2
  - @stellar-wallets-kit/modules@3.0.0-beta.2
  - @stellar-wallets-kit/sep60@3.0.0-beta.2

## 3.0.0-beta.1

### Major Changes

- V3: npm-first monorepo, instance-based architecture, framework adapters.

  - The default package moves from the `@creit-tech` (JSR) to the `@creit.tech`
    (npm) scope; every V2 subpath (`./sdk`, `./state`, `./types`, `./components`,
    `./modules/*`) keeps working.
  - New headless core package with instance-owned state, guarded storage and an
    optional `ModuleContext` attach hook for wallet modules.
  - New `@creit.tech/stellar-wallets-kit-modules` package with one subpath per
    wallet; `./modules/freighter` remains a deprecated alias of Varial.
  - New React and Angular adapters.
  - The default facade and the separate headless core own their persistence
    explicitly; wallet availability and operations remain browser/device work.
    SSR compatibility is documented per entry because vendor SDKs differ.
  - Carry forward the V2 2.9.0 wallet work: xBull V2 with popup/origin/lifecycle
    handling, Noir Wallet (PR #124), and Locker Wallet (PR #125).

### Patch Changes

- Updated dependencies
  - @creit.tech/stellar-wallets-kit-core@3.0.0-beta.1
  - @creit.tech/stellar-wallets-kit-modules@3.0.0-beta.1
