# Wallet modules

This V3 documentation uses the [supported wallet matrix](./supported-wallets-v3)
as the source for module IDs, default-list inclusion, and configuration notes.

Import a specific integration from the default package's `./modules/*`
subpaths:

```ts
import { xBullModule } from "@stellar-wallets-kit/kit/modules/xbull";
```

Or import the standard no-constructor-configuration list from the canonical
helper path:

```ts
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";
```

For a standalone headless installation, the equivalent direct module-package
paths are `@stellar-wallets-kit/modules/wallets/xbull` and
`@stellar-wallets-kit/modules/wallets/utils`.

To add an integration that the kit does not provide, implement the core
`ModuleInterface` contract described in [creating a wallet module](./create-wallet-module).
