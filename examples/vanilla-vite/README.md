# Stellar Wallets Kit - Vanilla Vite + TypeScript

A framework-free browser example for Stellar Wallets Kit V3. It demonstrates:

- the root static `StellarWalletsKit` facade;
- `defaultModules()` from `@stellar-wallets-kit/kit/modules/utils` (not
  the package root);
- a customized dark theme;
- address, wallet, and network state through `Kit.subscribe()`;
- transaction construction with the vanilla `@stellar/stellar-sdk`;
- successful signing output and a normalized error path for disconnected,
  rejected, or unsupported signing requests;
- built-in button unmounting, listener cleanup, and the explicit final
  `StellarWalletsKit.instance.dispose()` API.

## Requirements

- Node.js 24 or newer
- pnpm 10 or newer

From the repository root:

```shell
pnpm install
pnpm --filter vanilla-vite dev
```

Vite serves this example on port `5174` by default. Select an installed wallet
in the built-in authentication modal. WalletConnect and hardware modules are
not configured by `defaultModules()`; see `docs/files/wallets/` for their setup.

## Build and preview

```shell
pnpm --filter vanilla-vite typecheck
pnpm --filter vanilla-vite build
pnpm --filter vanilla-vite preview
```

The build performs TypeScript and Vite checks only; it does not attempt external
wallet, extension, WalletConnect, or device connections.

## About the sample transaction

Clicking **Sign sample transaction** while disconnected intentionally exercises
the UI's `parseError` path. Once connected, it builds a Testnet `manageData`
transaction with a placeholder sequence for demonstration and asks the wallet
to sign it. The returned XDR is displayed but **never submitted**. Production
flows must fetch the real account sequence, choose appropriate fees/timeouts,
and handle Horizon/Soroban submission separately.

Vite hot updates unmount the demo's button/listeners but preserve the shared
default facade. `disposeDemo()` shows final owner teardown; do not dispose the
shared kit during an ordinary rerender if another part of the application still
uses it.
