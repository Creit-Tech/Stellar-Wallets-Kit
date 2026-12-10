# Angular + SSR + Stellar Wallets Kit

An Angular 22 standalone consumer using `provideStellarWalletsKit`, readonly Angular signals, and lifecycle-safe standalone components.

## Run from the repository root

```sh
pnpm install
pnpm --dir angular-example start
```

Open http://localhost:4200. Browser-only UI mounting is guarded by `PLATFORM_ID`, and the service's subscriptions/modal handles are released through `DestroyRef`.

To configure WalletConnect, copy `examples/angular/.env.example` to `.env.local` or export the variable directly:

```sh
NG_APP_WALLETCONNECT_PROJECT_ID=your-project-id
```

The `build.mjs` wrapper passes this value through Angular's compile-time `define`; application code does not read `process.env`. WalletConnect is omitted when it is empty. Vendor-required `Buffer` is installed lazily by the module rather than by a Node-global HTML shim.

## Production SSR and hydration

```sh
pnpm --dir angular-example build
```

`main.server.ts` forwards Angular 22's `BootstrapContext` and the application prerenders one route into `dist/angular-example/browser/index.html`. Client and server share `app.config.ts` with hydration and event replay enabled. The Playwright suite serves the generated directory, checks that the SSR HTML already contains content, and verifies hydrated connect/modal behavior.
