# Quick start: Angular

Install the default UI, Angular adapter, and core contracts used by the signing
and explicit ownership examples (Angular ≥ 22 and `@angular/compiler` are peer dependencies):

```shell
npm install @stellar-wallets-kit/kit @stellar-wallets-kit/angular @stellar-wallets-kit/core
```

## Configure and connect

The namespace opts this application instance into isolated browser persistence:

```ts
// app.config.ts
import { ApplicationConfig, provideZonelessChangeDetection } from "@angular/core";
import { provideStellarWalletsKit } from "@stellar-wallets-kit/angular";
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";

export const appConfig: ApplicationConfig = {
  providers: [
    provideZonelessChangeDetection(),
    provideStellarWalletsKit({
      modules: defaultModules(),
      storageNamespace: "my-angular-app:wallet:",
      sep60: { enabled: true }, // Optional; discovery is off unless enabled.
    }),
  ],
};
```

```ts
// app.component.ts
import { Component, DestroyRef, inject } from "@angular/core";
import { KitConnectButtonComponent, KitService } from "@stellar-wallets-kit/angular";
import { KitEventType, parseError } from "@stellar-wallets-kit/core";

@Component({
  selector: "app-root",
  standalone: true,
  imports: [KitConnectButtonComponent],
  template: `
    <swk-connect-button />
    <button (click)="connect()">Connect wallet</button>
    <p>Account: {{ service.address() ?? "none" }}</p>
  `,
})
export class AppComponent {
  readonly service = inject(KitService);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    const unsubscribe = this.service.on(KitEventType.DISCONNECT, () => {
      console.log("Wallet disconnected");
    });
    this.destroyRef.onDestroy(unsubscribe);
  }

  connect(): void {
    void this.service.authModal().catch(console.error);
  }

  // Call this with XDR produced by your transaction-building action.
  async sign(unsignedTransactionXdr: string): Promise<void> {
    try {
      const { address } = await this.service.getAddress();
      const { signedTxXdr } = await this.service.signTransaction(unsignedTransactionXdr, { address });
      console.log("Signed, but not submitted:", signedTxXdr);
    } catch (error) {
      const parsed = parseError(error);
      console.error(`Signing failed (${parsed.code}): ${parsed.message}`);
    }
  }
}
```

The optional `sep60` block enables announced-provider discovery for the provided
kit. `refreshSupportedWallets()` and service-mounted modals use the shared
coordinator, and late announcements update Angular signals. See the
[Angular SEP-60 section](/wallets/sep60#react-and-angular).

The same error-handling outline applies to `signMessage`, `signAuthEntry`, and
optional `signAndSubmitTransaction`; wallet support is not universal.

## Service API

| Member                                              | What it gives you                                     |
| --------------------------------------------------- | ----------------------------------------------------- |
| `snapshot`                                          | Readonly signal with the full kit state               |
| `address` / `wallet` / `network`                    | Readonly derived signals                              |
| `supportedWallets` / `refreshSupportedWallets()`    | Evaluated wallets and availability refresh            |
| `setWallet` / `setNetwork`                          | Instance selection and network actions                |
| `getAddress` / `fetchAddress`                       | Stored and wallet-level address access                |
| `signTransaction` / `signAuthEntry` / `signMessage` | Signing actions                                       |
| `signAndSubmitTransaction`                          | Optional wallet-coordinated sign/submit action        |
| `authModal` / `profileModal`                        | Shared modal UI                                       |
| `disconnect`                                        | Disconnect and reset the instance session             |
| `on(type, cb)`                                      | Kit events; run the returned cleanup via `DestroyRef` |

## Configured and custom modules

Add configured integrations or a fresh custom `ModuleInterface` implementation
to `modules`:

```ts
provideStellarWalletsKit({
  modules: [...defaultModules(), new MyWalletModule()],
  storageNamespace: "my-angular-app:wallet:",
});
```

See [creating a wallet module](/wallets/create-wallet-module) and the
[supported wallet matrix](/wallets/supported-wallets-v3).

## Ownership and cleanup

`provideStellarWalletsKit()` accepts nothing (shared default kit), a `Kit`
instance, or a `KitConfigWithSep60`. Config-created instances are not disposed
automatically. UI components clean up their mount handles and your `DestroyRef`
callbacks should release direct event subscriptions, but final kit disposal is
an application-owner decision:

```ts
import { Kit } from "@stellar-wallets-kit/core";
import { configureSep60 } from "@stellar-wallets-kit/kit/sdk";

const ownedKit = new Kit({
  modules: defaultModules(),
  storageNamespace: "my-angular-app:owned-wallet:",
});
configureSep60(ownedKit, { enabled: true }); // Only if SEP-60 is wanted.
// provideStellarWalletsKit(ownedKit)

// At final application teardown, not during an ordinary view rerender:
await ownedKit.dispose(); // Also makes its SEP-60 discovery inert.
```

## SSR

`swk-connect-button` skips DOM mounting during server-side rendering. Core
import safety does not establish blanket SSR compatibility for every wallet
vendor entry; keep module setup and wallet operations in the browser path and
see the [SSR notes](/ssr).
