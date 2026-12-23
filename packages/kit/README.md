# @stellar-wallets-kit/kit

The default Stellar Wallets Kit V3 package: built-in modal/button UI, static
`StellarWalletsKit` facade, themes, and V2-compatible subpaths.

```sh
npm install @stellar-wallets-kit/kit
```

```ts
import { StellarWalletsKit } from "@stellar-wallets-kit/kit";
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";

StellarWalletsKit.init({ modules: defaultModules() });
const { address } = await StellarWalletsKit.authModal();
```

The root stays lightweight: it does not export wallet modules or
`defaultModules()`. Import each wallet from `./modules/<wallet>` or use the
canonical helper import above.

SEP-60 provider discovery is opt in. Enable it to add announced SEP-43 wallets
as dynamic modules, including late announcements:

```ts
StellarWalletsKit.init({
  modules: defaultModules(),
  sep60: { enabled: true },
});
```

A registered legacy module wins when its `productId` equals the announced `rdns`
or is mapped as an alias; this intentionally differs from SEP-60's announced-provider
preference. Dynamic modules use the exact lowercase `rdns` as their ID. An unavailable
claimed legacy entry never offers an install/open action for the announced wallet.
Use `sep60.extraRdnsMap` for custom IDs and aliases. No lone-provider auto-connect
is performed, and announcement metadata is never an authorization boundary.

V2 subpaths (`./sdk`, `./state`, `./types`, `./components`, and `./modules/*`)
remain available in V3. `/state` mutable signals and `/modules/freighter` are
deprecated compatibility APIs; new code should use instance snapshots and
`/modules/varial`. See the
[migration guide](https://stellarwalletskit.dev/migration).

## Mount and cleanup

```ts
const button = StellarWalletsKit.mountButton(container);
const unsubscribe = StellarWalletsKit.instance.subscribe((snapshot) => {
  console.log(snapshot.activeAddress);
});

// When the UI is removed:
button.unmount();
unsubscribe();

// Only when the shared default instance's owner is permanently finished:
await StellarWalletsKit.instance.dispose();
```

Independent `Kit` instances default to memory-only sessions. Use a unique
`storageNamespace` for an independently owned kit that needs browser
persistence. The static facade's guarded legacy persistence does not guarantee
that every remote wallet session survives reloads or wallet-side changes.

For headless usage, custom modules, SSR constraints, and framework adapters,
see:

- [V3 documentation](https://stellarwalletskit.dev)
- [`@stellar-wallets-kit/core`](https://www.npmjs.com/package/@stellar-wallets-kit/core)
- [`@stellar-wallets-kit/react`](https://www.npmjs.com/package/@stellar-wallets-kit/react)
- [`@stellar-wallets-kit/angular`](https://www.npmjs.com/package/@stellar-wallets-kit/angular)
