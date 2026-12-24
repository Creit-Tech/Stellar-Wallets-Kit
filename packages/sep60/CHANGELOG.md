# @stellar-wallets-kit/sep60

## 3.0.0-beta.2

### Minor Changes

- a05eaf8: Add opt-in SEP-60 provider discovery with dynamically registered SEP-43 wallet modules, late-announcement picker updates, legacy-module precedence, and canonical rdns identities. Add `Kit.registerModules()` for additive module registration and `Kit.onDispose()` for deterministic integration teardown. React `KitProvider` and Angular `provideStellarWalletsKit()` accept `KitConfigWithSep60`, share exact-kit discovery/modal refreshes, and stop discovery during kit disposal.

  **Breaking:** `VARIAL_ID`/`FREIGHTER_ID` and `VarialModule.productId` are now `app.freighter` instead of `varial`. The `./modules/varial` import path is unchanged, but applications using raw IDs and persisted selections containing `varial` must migrate or reconnect. Dynamic SEP-60 modules use the exact lowercase rdns as their product ID, with alias mappings reserved for non-canonical custom IDs.

### Patch Changes

- Updated dependencies [a05eaf8]
  - @stellar-wallets-kit/core@3.0.0-beta.2
