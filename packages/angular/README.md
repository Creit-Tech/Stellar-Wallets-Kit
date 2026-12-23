# @stellar-wallets-kit/angular

Angular adapter for Stellar Wallets Kit, with standalone providers, components,
and an injectable service backed by a shared kit instance.

The published package contains compiled `ng-packagr` output and declarations;
consumers do not need to compile this package's TypeScript sources.

## SEP-60 discovery

`provideStellarWalletsKit()` accepts `KitConfigWithSep60`:

```ts
provideStellarWalletsKit({
  modules: defaultModules(),
  sep60: { enabled: true },
});
```

`KitService.refreshSupportedWallets()` and mounted modals use the shared
coordinator, including late announcements that update Angular signals. Disposing
the configured kit makes discovery inert automatically. For an existing kit,
call `configureSep60(kit, { enabled: true })` from
`@stellar-wallets-kit/kit/sdk` before providing it.
