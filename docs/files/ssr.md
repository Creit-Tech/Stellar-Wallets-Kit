# Server-side rendering (SSR)

The V3 core is safe to construct in Node.js. Current public package entries are
also covered by real packed-package ESM checks (and CJS checks where retained).
That import compatibility does **not** give a server access to a user's wallet:
availability, connection, popup, WebUSB, and signing flows still require the
browser/device/wallet.

Independent `Kit` instances use private in-memory state unless persistence is
explicitly enabled. The static V2 facade opts into the legacy storage keys.

## Keep wallet operations on the client

Use modules and mount UI only in the browser rendering path. Import-safe module
construction is not permission to execute wallet actions during SSR.

### React / Next.js

The adapter's root entry has a `"use client"` boundary. `KitProvider` hooks and
shared UI use the same kit; restored client storage is reconciled after initial
hydration rather than producing different initial HTML.

```tsx
"use client";

import { KitConnectButton, KitProvider } from "@stellar-wallets-kit/react";
```

The Next.js example statically prerenders and then hydrates. It does not use
`{ ssr: false }` to hide the framework path.

### Angular

`swk-connect-button` and auth triggers skip mounting on the server platform.
Angular Package Format output is partially compiled, so a raw Node/JIT or server
consumer must provide the supported `@angular/compiler` peer-normally the
Angular CLI linker handles this for applications and prerendering. The example
uses Angular 22's `BootstrapContext` and prerenders a real route before hydration.

### Vanilla / other frameworks

Initialize the facade and mount its UI in the client entry point. When an
application has a special vendor loading constraint, isolate optional setup in a
client-only module rather than constructing wallet providers during SSR:

```ts
if (typeof window !== "undefined") {
  const { startBrowserWalletUi } = await import("./wallet-client");
  await startBrowserWalletUi();
}
```

`defaultModules()` intentionally loads the default integration set. Prefer
individual module imports when an application wants fewer integrations or a
smaller client graph.

## Vendor behavior in V3

- Freighter/Varial and LOBSTR use explicit CommonJS interoperability imports;
  their previous strict-Node named-export failures have regression coverage.
- WalletConnect/Reown, MetaMask, and Trezor load and initialize vendor SDKs
  lazily and expose failure-aware cleanup.
- Ledger and Trezor supply the vendor-required browser `Buffer` lazily;
  application HTML does not need Node-global shims.
- Browser/device availability still returns unavailable where applicable and
  must not be confused with an SSR-safe import.
- `@stellar-wallets-kit/sep60` is import-safe, but `Sep60Discovery` is a browser
  API. The default facade, React, and Angular lazy-load it only when enabled and
  fall back to normal core discovery during SSR without dispatching events.
  Independent manual integrations should construct discovery only in their
  client path. See the [SEP-60 guide](/wallets/sep60#security-and-ssr).

## Storage and hydration

Independent `new Kit()` instances default to memory-only session state. Supply
`storageNamespace` (or an explicit storage adapter) when persistence is wanted:

```ts
const kit = new Kit({
  modules: [],
  storageNamespace: "my-app:account-panel:",
});
```

Only the static default facade implicitly uses the V2 `@StellarWalletsKit/*`
keys. Do not render a server address from browser storage; the React adapter
uses a stable empty-session hydration snapshot, then hydrates the restored
client session.

## Troubleshooting

| Symptom                                                | Likely cause / action                                                                                |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `window is not defined` during setup                   | Wallet construction or invocation is running on the server; move it to the client path.              |
| Angular says a class needs the JIT compiler            | Provide `@angular/compiler` or use Angular CLI's linker; do not add unrelated browser globals.       |
| State differs between server and client                | Server and browser have different session state; reconcile from a client subscription.               |
| Module is already registered on another kit            | Create fresh module objects for each kit, for example by calling `defaultModules()` again.           |
| Browser storage throws in a privacy/restricted context | Guarded persistence falls back to memory for the current session; handle a missing restored address. |
