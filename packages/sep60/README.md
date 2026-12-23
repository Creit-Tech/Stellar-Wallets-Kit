# @stellar-wallets-kit/sep60

SEP-60 wallet provider discovery and a SEP-43-to-Stellar-Wallets-Kit module adapter.

> **Browser only:** `Sep60Discovery` uses DOM events on `window`. Importing the package has no window side effects, but discovery should only be constructed and used in a browser. An `EventTarget` can be injected for tests.

## Standalone discovery

```ts
import { Sep60Discovery, createSep60Module } from "@stellar-wallets-kit/sep60";

const discovery = new Sep60Discovery();

// Newly accepted announcements are delivered as they arrive. Existing
// announcements are not replayed to a new subscriber.
const unsubscribe = discovery.subscribe((detail) => {
  console.log(`Discovered ${detail.info.name}`);
  const module = createSep60Module(detail);
  // Register `module` with your own kit integration if desired.
});

// The announce listener was attached by the constructor before this request.
const providers = await discovery.requestProviders(); // 500 ms settle period
console.log(providers);

// Later, during application teardown:
unsubscribe();
discovery.stop();
```

`requestProviders(settleMs)` dispatches a plain `sep0060:requestProvider` event and resolves with all providers known after the settle period. `getProviders()` returns an array snapshot at any time. Providers are deduplicated by UUID; a different provider reusing a UUID is ignored and logged as suspect.

`stop()` clears instance state and settles pending requests. It intentionally **does not remove the announcement listener**: SEP-60 requires that listener to remain for the page lifetime. After `stop()`, the listener is inert and requests resolve to `[]` without dispatching.

## Standalone module adapter

```ts
import { createSep60Module } from "@stellar-wallets-kit/sep60";
import type { ModuleInterface } from "@stellar-wallets-kit/core";

const module: ModuleInterface = createSep60Module(providers[0]);

const { address } = await module.getAddress();
const { signedTxXdr } = await module.signTransaction(xdr, {
  networkPassphrase: "Test SDF Network ; September 2015",
  address,
});
```

The adapter:

- creates a hot-wallet module whose ID is the exact lowercase reverse-DNS name (`app.freighter`), matching canonical legacy module IDs;
- snapshots the display name and icon and captures the original provider reference;
- forwards `getAddress`, `signTransaction`, `signAuthEntry`, `signMessage`, and `getNetwork`;
- forwards only `networkPassphrase` and `address` signing options;
- treats both rejected promises and resolved `{ error }` results as kit-normalized errors;
- joins SEP-43 `ext` arrays into core-compatible strings;
- rejects malformed successful payloads with a controlled `code: -3` error; and
- reports announced providers as available without probing metadata or a URL.

`productUrl` is deliberately empty. A reverse-DNS identifier is not proof that the corresponding HTTPS site belongs to the wallet, so the adapter never invents a download URL from it. Announced modules always report themselves available, which prevents the UI from offering an install/open fallback.

## Icons and trust

Every field in `StellarProviderInfo` is self-attested. An announcement grants no authority, authenticates neither the wallet nor its metadata, and does not prove control of an address. Every provider operation must still pass through the wallet's own approval flow. Do not use `name`, `icon`, `rdns`, or `version` for authentication, authorization, security gating, or download links.

Render `info.icon` / `module.productIcon` only as an image source:

```html
<img src="data:image/png;base64,..." alt="Wallet name" />
```

Never decode an announced SVG and inline its markup into the document. Use an `<img>` element for SVG, PNG, WebP, and other data-image icons.

## API

### Exports

- `Sep60Discovery`
  - `constructor(target?: EventTarget | null)` — defaults to `window`; `null` creates an inert target-less instance.
  - `requestProviders(settleMs = 500): Promise<StellarProviderDetail[]>`
  - `getProviders(): StellarProviderDetail[]`
  - `subscribe(listener): () => void`
  - `stop(): void`
- `createSep60Module(detail): ModuleInterface`
- `Sep60Module` — the adapter class used by the factory.
- `SEP60_ANNOUNCE_PROVIDER` — `sep0060:announceProvider`.
- `SEP60_REQUEST_PROVIDER` — `sep0060:requestProvider`.
- SEP-60 types: `StellarProviderInfo`, `StellarProviderDetail`, `StellarProvider`, `StellarAnnounceProviderEvent`, `StellarRequestProviderEvent`, and `Sep60ProviderListener`.
- SEP-43 option, result, and error types, including `Sep43Error` and `Sep43Result<T>`.

Only the package root is a public entry point.
