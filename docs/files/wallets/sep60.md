# SEP-60 wallet provider discovery

[SEP-60](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0060.md)
lets a wallet announce a [SEP-43](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0043.md)
provider through browser events. The kit can turn those announcements into regular wallet modules, including for
wallets that do not have a built-in integration.

Discovery is a **secondary, opt-in channel**. Existing modules and detection behavior do not change unless you enable
it. Lone-provider auto-connect is not performed.

## Enable discovery

The default `@stellar-wallets-kit/kit` package includes the SEP-60 integration as a lazy-loaded dependency:

```ts
import { StellarWalletsKit } from "@stellar-wallets-kit/kit";
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";

StellarWalletsKit.init({
  modules: defaultModules(),
  sep60: {
    enabled: true,
  },
});
```

After initialization, the kit attaches its announcement listener before dispatching any provider request. Opening the
authentication picker or calling `StellarWalletsKit.refreshSupportedWallets()` requests announcements, waits for the
settle period, and refreshes availability. Late announcements also update an already-open picker.

```ts
const wallets = await StellarWalletsKit.refreshSupportedWallets();
```

The same discovery coordinator is available to React and Angular kits. For manual registration outside those
integrations, see [standalone headless usage](#standalone-headless-usage).

## Configuration

```ts
interface StellarWalletsKitSep60Params {
  /** Opt into browser provider discovery. Default: false. */
  enabled?: boolean;

  /** Grace period after each provider request, in milliseconds. Default: 500. */
  settleMs?: number;

  /** Aliases for registered module IDs that differ from the announced rdns. */
  extraRdnsMap?: Record<string, string>;
}
```

For example:

```ts
StellarWalletsKit.init({
  modules: [...defaultModules(), myCustomModule],
  sep60: {
    enabled: true,
    settleMs: 500,
    extraRdnsMap: {
      "com.example.wallet": myCustomModule.productId,
    },
  },
});
```

A registered module claims an announcement directly when its lowercase `productId` equals the lowercase `rdns`; no
mapping is needed. Use `extraRdnsMap` only when the registered module ID differs from the announced identity. Mapping
keys and announced `rdns` values are compared case-insensitively, an alias claims only when its mapped `productId` is
registered, and explicit aliases take precedence over direct claims.

## React and Angular

Use `KitConfigWithSep60` from `@stellar-wallets-kit/kit/types` when you want an explicit configuration type.

### React provider

```tsx
import { KitProvider } from "@stellar-wallets-kit/react";
import type { KitConfigWithSep60 } from "@stellar-wallets-kit/kit/types";

const config: KitConfigWithSep60 = {
  modules: defaultModules(),
  sep60: { enabled: true },
};

<KitProvider config={config}>
  <WalletPanel />
</KitProvider>;
```

`useSupportedWallets()` uses the shared coordinator and coalesces refreshes, including during React StrictMode replay.
Buttons and modals mounted by the provider discover against the exact same kit, and late announcements update hooks and
the open picker.

### Angular provider

```ts
import { provideStellarWalletsKit } from "@stellar-wallets-kit/angular";
import type { KitConfigWithSep60 } from "@stellar-wallets-kit/kit/types";

const config: KitConfigWithSep60 = {
  modules: defaultModules(),
  sep60: { enabled: true },
};

provideStellarWalletsKit(config);
```

`KitService.refreshSupportedWallets()` and service-mounted modals use that same kit. Late announcements update
`KitService.supportedWallets` and the other Angular signals through the normal core snapshot subscription.

### Existing instances and disposal

For a kit created outside the facade or framework configuration helpers, configure it directly before passing it to the
provider:

```ts
import { Kit } from "@stellar-wallets-kit/core";
import { configureSep60 } from "@stellar-wallets-kit/kit/sdk";

const ownedKit = new Kit({ modules: defaultModules() });
configureSep60(ownedKit, { enabled: true, settleMs: 500 });
// <KitProvider kit={ownedKit}> or provideStellarWalletsKit(ownedKit)
```

Call `ownedKit.dispose()` during final ownership teardown. Its `onDispose` listeners make SEP-60 discovery inert
immediately, settle pending discovery work, and prevent late registrations. The page-lifetime window listener remains
attached but inactive, as required by SEP-60. Ordinary React unmounts, StrictMode replay, Angular view cleanup, and UI
session disposal do not dispose the underlying kit or stop discovery by themselves.

## How announced wallets appear

For an unclaimed announcement, the kit creates a hot-wallet module with these properties:

- `productId` is the exact lowercase reverse-DNS identity, such as `app.freighter`. It therefore matches a canonical
  legacy module ID without sanitization or a separate dynamic-only identity.
- `productName` and `productIcon` come from the announcement's display metadata.
- `isAvailable()` resolves to `true` because the provider announced its presence.
- `getAddress`, `signTransaction`, `signAuthEntry`, `signMessage`, and `getNetwork` call the announced SEP-43 provider.
- `productUrl` is empty. The kit does not invent a download URL from self-attested `rdns`, and available announced
  modules never show an install/open fallback.

Announcements are deduplicated by UUID. Repeated `rdns` values, including case variations, do not create duplicate
picker entries. Distinct identities remain distinct: `com.example.wallet` and `com-example.wallet` can coexist. A
conflicting provider that reuses an existing UUID is ignored; the originally captured provider is retained.

Dynamically registered modules use the same state subscriptions, picker data, selection, and signing operations as
modules supplied during initialization.

## Legacy module precedence

The kit intentionally uses **strict legacy-first precedence**. If an announcement's `rdns` equals a registered module's
`productId` or maps to it as an alias, the legacy module keeps its detection and transport, and no dynamic duplicate is
registered.

This deliberately differs from SEP-60's recommendation to prefer the announced provider. It prevents enabling
discovery from silently replacing an application's existing wallet transport.

If that legacy transport is unavailable, the picker suppresses its install/open action rather than offering to install
a wallet that has announced itself. If no registered module claims the `rdns`, the announced provider is used instead.

Built-in modules use their documented canonical `rdns` as `productId` when one is known:

| Module         | Canonical `productId` / announced `rdns` | Previous ID |
| -------------- | ---------------------------------------- | ----------- |
| `VarialModule` | `app.freighter`                          | `varial`    |

The `./modules/varial` import path is unchanged. Applications importing `VARIAL_ID` receive the new value automatically;
raw IDs and persisted selections containing `varial` must be migrated or reconnected.

The separate `rdnsToProductId` registry is reserved for published aliases whose module ID differs from the canonical
`rdns`, and is currently empty. Do not guess identities for other wallets. Wallet publishers should document their stable
`rdns`, and applications can use `extraRdnsMap` for custom IDs or newly published aliases.

## Standalone headless usage

Install the discovery package when integrating an independent `Kit` yourself:

```shell
npm install @stellar-wallets-kit/core @stellar-wallets-kit/sep60
```

`Sep60Discovery` has no import-time browser side effects, but construct it in the browser. Subscribe before requesting
providers, register unclaimed modules, and refresh wallet availability afterward:

```ts
import { Kit } from "@stellar-wallets-kit/core";
import { Sep60Discovery, createSep60Module, type StellarProviderDetail } from "@stellar-wallets-kit/sep60";

const kit = new Kit({ modules: [] });
const discovery = new Sep60Discovery();

function registerAnnouncement(detail: StellarProviderDetail): void {
  const module = createSep60Module(detail);

  // UUID deduplication and product-ID deduplication solve different problems.
  if (kit.modules.some(({ productId }) => productId === module.productId)) return;
  kit.registerModules([module]);
}

const unsubscribe = discovery.subscribe(registerAnnouncement);

// The constructor attached the announcement listener before this request.
const announced = await discovery.requestProviders(); // 500 ms by default
for (const detail of announced) registerAnnouncement(detail);
await kit.refreshSupportedWallets();

// During final owner teardown:
unsubscribe();
discovery.stop();
await kit.dispose();
```

`registerModules()` adds modules without replacing or reattaching existing ones. It rejects duplicate module instances
and product IDs, so check the current list when integrating announcements yourself. The facade/framework legacy-claim
registry, refresh coalescing, and picker behavior are not implicitly added to this standalone example; an independent
integration owns those policies.

### Discovery API

- `new Sep60Discovery()` attaches `sep0060:announceProvider` to `window`. An optional `EventTarget` can be injected for
  tests or another event scope.
- `requestProviders(settleMs = 500)` dispatches a plain `sep0060:requestProvider` event and resolves with the provider
  details known after the settle period.
- `getProviders()` returns the current announcement snapshot.
- `subscribe(listener)` reports newly accepted announcements and returns an unsubscribe function. Existing providers
  are not replayed to a new subscriber.
- `stop()` clears instance state and settles outstanding requests. The window listener remains attached but inert, as
  SEP-60 requires listeners to remain for the page lifetime.
- `createSep60Module(detail)` returns a `ModuleInterface` backed by the captured provider.
- `SEP60_ANNOUNCE_PROVIDER`, `SEP60_REQUEST_PROVIDER`, and the SEP-60/SEP-43 TypeScript types are also exported.

The adapter handles both rejected promises and fulfilled SEP-43 results containing `{ error }`. Error codes and messages
are preserved, SEP-43 `ext` arrays are joined into the core error's string field, and malformed successful payloads
reject with a controlled `code: -3` error. Only SEP-43-supported signing options are forwarded; kit-specific `path` and
`skipRequestAccess` options are not sent to the provider.

## For wallet publishers

A wallet announces a SEP-43 provider when ready and answers every provider request with the **same detail and UUID for
that page session**:

```ts
import type { StellarProvider, StellarProviderDetail } from "@stellar-wallets-kit/sep60";

declare const provider: StellarProvider;

const detail: StellarProviderDetail = Object.freeze({
  info: Object.freeze({
    uuid: crypto.randomUUID(),
    name: "Example Wallet",
    icon: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0i...", // Replace with the real image data.
    rdns: "com.example.wallet",
    version: "1.0.0",
  }),
  provider,
});

function announce(): void {
  window.dispatchEvent(new CustomEvent("sep0060:announceProvider", { detail }));
}

window.addEventListener("sep0060:requestProvider", announce);
announce();
```

Use a data-image URI, keep the UUID stable for the page session, freeze `detail` and `info` when possible, and publish
your `rdns` in your developer documentation so discovery libraries can maintain accurate legacy mappings.

## Security and SSR

Announcement metadata is self-attested and grants no authority:

- Never use `uuid`, `name`, `icon`, `rdns`, or `version` for authentication, authorization, or security gating.
- Every provider operation still goes through the wallet's own approval flow.
- `getAddress()` does not prove address ownership. Obtain and verify a signature when proof is required.
- Render icons only with `<img>`. Never decode announced SVG and inline its markup into the DOM.
- Do not derive download links from `rdns` or treat an announcement as consent to connect or sign.

Package imports are SSR-safe. The facade's enabled SEP-60 path falls back to normal core discovery during SSR, without
dispatching browser events. Initialize and use discovery in the client path; SSR import compatibility does not give the
server access to a wallet. See the [SSR guide](/ssr).
