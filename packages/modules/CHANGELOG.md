# @stellar-wallets-kit/modules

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
  - Wallet operations remain browser/device operations; SSR import behavior is
    entry/vendor specific rather than a blanket guarantee for every module.
  - Carry forward the V2 2.9.0 wallet work: the new xBull V2 module, including
    popup transport, origin checks, and closed/stale-popup handling, plus Noir
    Wallet (PR #124) and Locker Wallet (PR #125).

### Patch Changes

- Updated dependencies
  - @creit.tech/stellar-wallets-kit-core@3.0.0-beta.1
