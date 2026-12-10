# Next.js + Stellar Wallets Kit

A V3 React/Next.js consumer using `KitProvider`, hooks, and the shared modal/button UI against one scoped kit.

## Run from the repository root

```sh
pnpm install
pnpm --dir nextjs dev
```

Open http://localhost:3000. To use WalletConnect, create a project at https://cloud.walletconnect.com and copy `examples/nextjs/.env.example` to `.env.local`:

```sh
NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID=your-project-id
```

No real project ID is checked into the repository. WalletConnect is omitted when the variable is empty.

## Verify SSR and hydration

```sh
pnpm build
pnpm --dir nextjs build
pnpm --dir nextjs exec next start -p 3000
```

The route is statically prerendered; the page does **not** use `{ ssr: false }` to bypass SSR. The root Playwright suite starts this production server and verifies static content, exactly one mounted kit, and modal open/Escape cleanup.
