# Stellar Wallets Kit - Vite + Preact

A browser-only Preact example using the V3 static facade, built-in components,
Varial, hardware-wallet modules, and optional WalletConnect support.

## Requirements

- Node.js 24 or newer
- pnpm 10 or newer

This workspace does not require Deno. From the repository root, install and
start the example with pnpm:

```shell
pnpm install
pnpm --filter vite-preact dev
```

Vite prints the local development URL (normally `http://localhost:5173`).

## Optional WalletConnect configuration

WalletConnect is registered only when you provide a project ID. Copy the
example environment file and fill in your own ID:

```shell
cp examples/vite-preact/.env.example examples/vite-preact/.env.local
```

```dotenv
VITE_WALLETCONNECT_PROJECT_ID=your_project_id
```

Update the Trezor manifest in `src/app.tsx` with your real application name and
contact email before deploying. The example's HTML entry loads the `Buffer`
polyfill required by the Ledger/Trezor dependency stacks before loading the app.

## Production build

From the repository root:

```shell
pnpm --filter vite-preact build
pnpm --filter vite-preact preview
```

The example demonstrates signing calls in the browser; it does not submit the
sample transactions or perform wallet/device integration checks during the
build.
