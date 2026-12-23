---
"@stellar-wallets-kit/core": minor
"@stellar-wallets-kit/modules": major
"@stellar-wallets-kit/sep60": minor
"@stellar-wallets-kit/kit": minor
"@stellar-wallets-kit/react": minor
"@stellar-wallets-kit/angular": minor
---

Add opt-in SEP-60 provider discovery with dynamically registered SEP-43 wallet modules, late-announcement picker updates, legacy-module precedence, and canonical rdns identities. Add `Kit.registerModules()` for additive module registration and `Kit.onDispose()` for deterministic integration teardown. React `KitProvider` and Angular `provideStellarWalletsKit()` accept `KitConfigWithSep60`, share exact-kit discovery/modal refreshes, and stop discovery during kit disposal.

**Breaking:** `VARIAL_ID`/`FREIGHTER_ID` and `VarialModule.productId` are now `app.freighter` instead of `varial`. The `./modules/varial` import path is unchanged, but applications using raw IDs and persisted selections containing `varial` must migrate or reconnect. Dynamic SEP-60 modules use the exact lowercase rdns as their product ID, with alias mappings reserved for non-canonical custom IDs.
