# Installing the library

For the built-in UI and static facade:

```shell
npm install @stellar-wallets-kit/kit
```

```shell
pnpm add @stellar-wallets-kit/kit
```

```shell
yarn add @stellar-wallets-kit/kit
```

Add `@stellar/stellar-sdk` directly to an application that builds, parses, or
submits Stellar transactions. A wallet kit dependency does not replace an
application's direct Stellar SDK dependency.

## Which packages do I need?

| Package                        | When to use it                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------------- |
| `@stellar-wallets-kit/kit`     | It combines both `core` and `modules` and works with any framework; built-in UI and static facade |
| `@stellar-wallets-kit/core`    | Headless instances, custom UI, custom modules, and explicit storage ownership                     |
| `@stellar-wallets-kit/modules` | Built-in wallet modules for a headless/custom setup                                               |
| `@stellar-wallets-kit/sep60`   | Optional SEP-60 provider discovery and SEP-43 adapter for a custom headless integration           |
| `@stellar-wallets-kit/react`   | React / Next.js applications (it installs the default kit too)                                    |
| `@stellar-wallets-kit/angular` | Angular applications (it installs the default kit too)                                            |

A headless installation therefore includes both core and its module provider:

```shell
npm install @stellar-wallets-kit/core @stellar-wallets-kit/modules
```

The default kit re-exports each module under `./modules/*`. In particular,
`defaultModules()` is imported from
`@stellar-wallets-kit/kit/modules/utils`, **not** from the default
package root.

Quick starts: [default UI](/quick-start/default),
[headless core](/quick-start/core), [React](/quick-start/react), and
[Angular](/quick-start/angular).
