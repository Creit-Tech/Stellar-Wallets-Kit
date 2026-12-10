# React + TypeScript + Vite

A V3 consumer of `@stellar-wallets-kit/react` with React StrictMode enabled.

## Run from the repository root

```sh
pnpm install
pnpm --dir vite-react dev
```

The provider owns a scoped kit; hooks, button mounts, and authentication/profile modals all use that same instance. Example signing actions build transactions with Stellar SDK v17 without submitting them.

To include WalletConnect, copy `examples/vite-react/.env.example` to `.env.local`:

```sh
VITE_WALLETCONNECT_PROJECT_ID=your-project-id
```

WalletConnect is optional and is omitted when the variable is empty. Ledger and Trezor are separate configured examples and need actual devices for interactive signing.

## Verify

```sh
pnpm --dir vite-react build
pnpm test:e2e
```

The browser suite checks that StrictMode produces exactly one mounted button/modal and that Escape closes the dialog without leaving duplicate DOM or subscriptions.
