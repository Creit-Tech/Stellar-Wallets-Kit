# @stellar-wallets-kit/react

React adapter for Stellar Wallets Kit: a provider, hooks for kit state and
actions, and connect/profile button components.

React and React DOM are peer dependencies. The adapter reuses the same kit
instance as the rest of the application (either the default kit or one you
pass in); it never creates a hidden second global store.

## SEP-60 discovery

`KitProvider` accepts `KitConfigWithSep60` from `@stellar-wallets-kit/kit/types`:

```tsx
import { KitProvider } from "@stellar-wallets-kit/react";
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";

<KitProvider
  config={{
    modules: defaultModules(),
    sep60: { enabled: true },
  }}
>
  <WalletPanel />
</KitProvider>;
```

`useSupportedWallets()` and mounted modals use the same discovery coordinator as
the default facade, including late announcements and coalesced refreshes.
Disposing the configured kit makes discovery inert automatically. For an
existing kit, call `configureSep60(kit, { enabled: true })` from
`@stellar-wallets-kit/kit/sdk` before passing it to the provider.
