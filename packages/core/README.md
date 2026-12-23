# @stellar-wallets-kit/core

Headless, framework-independent core of Stellar Wallets Kit: wallet module
contracts, instance-owned state and events, guarded storage, and wallet
operations.

The core entry is safe to import in Node.js/SSR. Wallet vendor entries and
operations have different browser/ESM requirements; SSR-safe core imports do
not mean a server can access a user's wallet.

## Install with a module provider

```sh
npm install @stellar-wallets-kit/core @stellar-wallets-kit/modules
```

```ts
import { Kit } from "@stellar-wallets-kit/core";
import { defaultModules } from "@stellar-wallets-kit/modules/wallets/utils";

const kit = new Kit({
  modules: defaultModules(),
  storageNamespace: "my-app:wallet-panel:",
});

const unsubscribe = kit.subscribe((snapshot) => {
  console.log(snapshot.activeAddress);
});

// Final owner teardown:
unsubscribe();
await kit.dispose(); // onDispose listeners run once as disposal starts
```

Optional integrations can use `kit.onDispose(listener)` to release their own
resources when final disposal starts; the returned unsubscribe is idempotent.

Use `kit.registerModules([module])` to add modules without replacing or
reattaching the existing list. Registration validates duplicate instances and
product IDs, notifies state subscribers, and invalidates in-flight wallet
availability discovery; call `refreshSupportedWallets()` to refresh the picker
data afterward.

Independent `Kit` instances use private in-memory session state by default.
`storageNamespace` opts into namespaced browser persistence; `storage` supplies
a custom adapter. Give each persistent multi-instance kit a unique namespace.
Create fresh module objects for every kit.

Default-package applications can instead use the canonical
`@stellar-wallets-kit/kit/modules/utils` re-export. See the
[core quick start](https://stellarwalletskit.dev/quick-start/core) and
[custom-module guide](https://stellarwalletskit.dev/wallets/create-wallet-module).
