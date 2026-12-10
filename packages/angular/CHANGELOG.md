# @stellar-wallets-kit/angular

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
  - New React and Angular adapters. Angular components expose readonly signals
    and explicit mount/subscription cleanup; final disposal of an explicitly
    owned kit remains the application owner's responsibility.
  - Core storage is guarded and instance-owned. SSR behavior remains
    entry/vendor specific; wallet availability and signing require a
    browser/device path.

### Patch Changes

- Updated dependencies
  - @creit.tech/stellar-wallets-kit-core@3.0.0-beta.1
  - @creit.tech/stellar-wallets-kit@3.0.0-beta.1
