# Contributing to Stellar Wallets Kit

The repository is a pnpm workspace. You need [Node.js](https://nodejs.org) (see
`.nvmrc`) and [pnpm](https://pnpm.io) (`corepack enable` or `npm i -g pnpm`) -
Deno is no longer used for development.

## Setup

```sh
pnpm install
```

## Common commands (from the repository root)

| Command                     | What it does                                       |
| --------------------------- | -------------------------------------------------- |
| `pnpm build`                | Build all packages with Wireit in dependency order |
| `pnpm typecheck`            | TypeScript-check all packages                      |
| `pnpm test`                 | Run the unit tests of all packages (Vitest)        |
| `pnpm lint`                 | Lint the workspace with ESLint                     |
| `pnpm format`               | Format the workspace with Prettier                 |
| `pnpm format:check`         | Verify formatting without writing (used in CI)     |
| `pnpm docs:dev`             | Serve the documentation site locally               |
| `pnpm docs:build`           | Build the documentation site                       |
| `pnpm examples:build`       | Build the example applications                     |
| `pnpm test:e2e`             | Run Chromium SSR/hydration/modal checks            |
| `pnpm pack:check`           | Run publint and ATTW against every public package  |
| `pnpm pack:test`            | Test packed exports in an external fixture         |
| `pnpm test:packed-examples` | Install/build/run examples against packed packages |
| `pnpm size:check`           | Enforce bundle and tarball size baselines          |

## Structure

- `packages/` - publishable libraries
- `docs/` - VitePress documentation site
- `examples/` - example applications consuming the packages

## Pull requests

CI runs on every pull request: install (`--frozen-lockfile`), build, typecheck,
lint, format check, tests, package checks, example builds, and the docs build.
Please make sure all of them pass locally before requesting a review.
