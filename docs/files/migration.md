# Migrating from V2

V3 moves the library to an npm-first monorepo with an instance-based
architecture and framework adapters. Existing static-facade applications can
usually migrate by changing the package scope and reviewing storage and module
initialization; applications with custom state or module lifecycle logic need
a closer review.

We moved to a full Deno library and used JSR when we deployed V2... but the Deno team announced that Deno is deprecated, so we are moving back to Nodejs+NPM.

## Installation: from JSR to npm

V3 is distributed through npm. The JSR package remains the distribution used by
V2; it is not the V3 package.

```shell
# V2 example - JSR, not V3
npx jsr add @creit-tech/stellar-wallets-kit

# V3 - npm
npm install @stellar-wallets-kit/kit
pnpm add @stellar-wallets-kit/kit
yarn add @stellar-wallets-kit/kit
```

### Scoped package migration

V3 uses the `@stellar-wallets-kit` scope. The old `@creit.tech/stellar-wallets-kit` NPM package remains supported as a mirrored publication of
the exact `@stellar-wallets-kit/kit` artifact and version. We don't plan to deprecate the old package name soon but please update to the new one once you can.

| Canonical V3 package           |
| ------------------------------ |
| `@stellar-wallets-kit/kit`     |
| `@stellar-wallets-kit/core`    |
| `@stellar-wallets-kit/modules` |
| `@stellar-wallets-kit/sep60`   |
| `@stellar-wallets-kit/react`   |
| `@stellar-wallets-kit/angular` |

## Imports: scope and the lightweight root

The following blocks deliberately show the two different versions. Do not copy
the V2 scope into a V3 application:

```ts
// V2 example (JSR scope @creit-tech)
import { StellarWalletsKit } from "@creit-tech/stellar-wallets-kit/sdk";
import { defaultModules } from "@creit-tech/stellar-wallets-kit/modules/utils";

// V3 (npm scope @stellar-wallets-kit)
import { StellarWalletsKit } from "@stellar-wallets-kit/kit/sdk";
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";
```

For new V3 code, the facade can come from the default package root. Wallet
helpers are not part of that root; their canonical import remains
`/modules/utils`:

```ts
import { StellarWalletsKit } from "@stellar-wallets-kit/kit";
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";

StellarWalletsKit.init({ modules: defaultModules() });
```

The documented V2 subpaths remain available in V3:

| V2 subpath            | V3 availability                                                        |
| --------------------- | ---------------------------------------------------------------------- |
| `.`                   | Preserved; static facade, shared UI, and types for new lightweight use |
| `./sdk`               | Preserved (static facade + `parseError`)                               |
| `./state`             | Deprecated compatibility view of the default kit                       |
| `./types`             | Preserved (core contracts + UI types)                                  |
| `./components`        | Preserved (shared Preact UI)                                           |
| `./modules/*`         | Preserved through the new modules package                              |
| `./modules/freighter` | Deprecated Varial compatibility alias; prefer `./modules/varial`       |

## Initialization

The static facade still delegates to one shared default kit:

```ts
import { StellarWalletsKit } from "@stellar-wallets-kit/kit";
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";

StellarWalletsKit.init({ modules: defaultModules() });
const { address } = await StellarWalletsKit.authModal();
```

For new mounts, prefer `mountButton()`, whose handle supports deterministic
unmounting:

```ts
const button = StellarWalletsKit.mountButton(container);
// Later, when this UI is removed:
button.unmount();
```

### The instance API

V3 kit state lives on instances rather than process-global module state. Use
`Kit` directly for explicit ownership, multiple independent panels, custom UI,
or framework integration. A standalone headless setup installs core and the
module provider:

```shell
npm install @stellar-wallets-kit/core @stellar-wallets-kit/modules
```

```ts
import { Kit, Networks } from "@stellar-wallets-kit/core";
import { defaultModules } from "@stellar-wallets-kit/modules/wallets/utils";

const kit = new Kit({
  modules: defaultModules(),
  network: Networks.TESTNET,
  storageNamespace: "my-app:primary-panel:",
});

kit.setWallet("albedo");
const { address } = await kit.fetchAddress();
const { signedTxXdr } = await kit.signTransaction(unsignedTransactionXdr, { address });

const unsubscribe = kit.subscribe((snapshot) => {
  console.log(snapshot.activeAddress);
});

// When this owner is permanently finished with the kit:
unsubscribe();
await kit.dispose(); // also disconnects and runs module cleanup
```

Each instance owns its selection, address, network, events, and subscriptions.
A module object cannot belong to two kits at once; call `defaultModules()` again
or instantiate fresh modules for each kit.

Independent `Kit` instances default to private, memory-only session state.
Supplying `storageNamespace` opts into namespaced browser persistence, while
`storage` accepts a custom adapter. Choose a distinct, stable namespace whenever
multiple kits need persistent state; otherwise they can overwrite the same
keys. The static default facade retains its legacy persistence behavior, but
browser privacy settings and cleared storage can still require reconnection.

## Direct state access is deprecated

```ts
// V2 used this API through `/state`; this is the deprecated V3 compatibility import.
import { activeAddress, selectedModuleId } from "@stellar-wallets-kit/kit/state";
selectedModuleId.value = "albedo";
```

```ts
// V3 - recommended actions/state access
kit.setWallet("albedo");
const snapshot = kit.getSnapshot();
const unsubscribe = kit.subscribe((next) => console.log(next.activeAddress));
```

Or use the facade's `setWallet()`/`on()` methods. The `./state` signals only
represent the default kit; they are not a mechanism for observing arbitrary
instances.

## Custom wallet modules

Module and event contracts now come from
`@stellar-wallets-kit/core` (and remain re-exported by the default
package's `/types` path). Existing required wallet methods and result shapes
remain the base contract.

`isPlatformWrapper`, `onChange`, `attach(context)`, `detach()`, `disconnect()`,
`signAndSubmitTransaction`, and hardware-wallet support are optional as
described by their respective interfaces. `onChange` may return an unsubscribe
function; returning `void` remains supported for V2 modules that clean up in
`detach()` or `disconnect()`. New modules should release listeners when their
unsubscribe or detach hook runs. Use `context.storage` rather than global kit
state when an attached module needs the owning instance's guarded storage.

See [creating a wallet module](/wallets/create-wallet-module) for the contract
and cleanup outline. Third-party module packages should declare core as a peer
dependency and avoid importing monorepo-internal source files.

## Canonical SEP-60 product IDs

Built-in modules with a documented SEP-60 identity use that canonical `rdns` as
their `productId`. `VARIAL_ID` and the deprecated `FREIGHTER_ID` alias are now
`app.freighter` instead of `varial`:

```ts
import { StellarWalletsKit } from "@stellar-wallets-kit/kit";
import { VARIAL_ID } from "@stellar-wallets-kit/kit/modules/varial";

StellarWalletsKit.setWallet(VARIAL_ID); // app.freighter
```

The `./modules/varial` import path is unchanged. Applications importing the ID
constant receive the new value automatically. Raw usages of `varial` and
persisted selections containing that previous ID must be migrated or reconnected;
there is no automatic storage migration. See the
[SEP-60 discovery guide](/wallets/sep60) for direct claims and custom aliases.

## Framework adapters

- **React:** `@stellar-wallets-kit/react` provides `KitProvider`,
  hooks, and `KitConnectButton`. Event-hook subscriptions clean up on unmount;
  kit disposal remains the owner's responsibility.
- **Angular:** `@stellar-wallets-kit/angular` provides
  `provideStellarWalletsKit(...)`, `KitService`, readonly signals, and
  standalone UI components. Dispose explicitly owned kits when finished.

The shared modal/button UI remains available for vanilla, Preact, Vue, and
Svelte users. See the framework quick starts for signing and cleanup outlines.

## SSR and server environments

SSR compatibility is entry-point specific. The headless core is designed to be
safe to import in Node.js, but not every vendor-backed wallet entry has the
same ESM interoperability, and wallet operations always require an actual
browser/device/wallet path. Do not infer universal SSR support from successful
core imports.

Use client boundaries for wallet setup and UI. See the [SSR guide](/ssr) for
known strict-Node-ESM vendor issues and recommendations for isolating module
configuration. No WalletConnect or MetaMask server-initialization guarantee is
implied by migrating to V3.

## Storage and sessions

The static default facade continues to use the legacy
`@StellarWalletsKit/*` key family through guarded persistence. This preserves
compatible session values where browser storage is available; it does not
promise that a wallet session or address will survive every browser, device,
privacy, or wallet-side change.

Independent kits use memory-only state by default. To opt into browser
persistence for one, use a unique `storageNamespace`; to supply another storage
backend, use `storage`. Guarded browser-storage failures and malformed JSON are
handled as unavailable persistence, so applications must still handle a
missing address and reconnect when necessary.

## Errors and results

Error codes, the `IKitError` shape, and signing result fields
(`signedTxXdr`, `signedAuthEntry`, `signedMessage`, `signerAddress`) remain part
of the migration contract. `parseError` is provided by core and re-exported by
the default package's `/sdk` and root entries.

Disconnect awaits asynchronous module cleanup before resetting the instance's
session state and emitting events. Disposal also releases registered modules,
subscriptions, and listeners. Treat disposal as final: create and configure a
new `Kit` instead of reusing a disposed independent instance, and dispose the
default facade only when no later code will use it.

## Deno consumers

Deno is not a validated V3 target in this guide. The released V2 JSR package and
V2 documentation remain available in their V2 locations. Deno's npm
compatibility is application- and dependency-specific and must be verified in
your own project before migrating; no blanket V3 Deno compatibility is claimed.

## Documentation versions and V2 maintenance

These pages describe V3. V2 source and documentation are preserved on the
[`maint/2.x` branch](https://github.com/Creit-Tech/Stellar-Wallets-Kit/tree/maint/2.x)
and its release tags. Use those versioned documents for V2 behavior. This
migration guide does not assert a concrete V2 support window; consult project
release/maintenance notices for any separately published maintenance decision.
