---
# https://vitepress.dev/reference/default-theme-home-page
layout: home

hero:
  name: "Stellar Wallets Kit"
  text: "All wallets through one library"
  tagline: "Forget about reading the wallets' documentation, just support all of them at once with this kit."
  image:
    src: /auth-modal.png
    alt: Authentication modal
  actions:
    - theme: brand
      text: Get started
      link: /quick-start/default
    - theme: alt
      text: Documentation
      link: /installation
    - theme: alt
      text: Migrating from V2
      link: /migration

features:
  - title: Framework agnostic
    details: No matter if you're using React, Angular, Vue or even vanilla! Our library works everywhere (default modules).
  - title: Framework adapters
    details: React and Angular adapters expose instance state through hooks and signals while reusing the shared wallet UI.
  - title: Custom modules and themes
    details: Add SEP-0043 wallet modules and customize the built-in components with CSS theme variables.
  - title: SEP-60 provider discovery
    details: Opt into event-based discovery for announced SEP-43 wallets, including late picker updates and custom rdns mappings.
---

## Getting started

Install the V3 default package from npm. Install Stellar SDK as well when your
application builds transactions locally:

```shell
npm install @stellar-wallets-kit/kit
```

The root entry intentionally contains the static facade, built-in UI, and shared
types. Import the wallet-list helper from its module subpath so selecting wallet
integrations remains an explicit choice:

```ts
import { StellarWalletsKit } from "@stellar-wallets-kit/kit";
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";

StellarWalletsKit.init({ modules: defaultModules() });
```

Mount the connect/profile button and keep its unmount handle:

```ts
const host = document.querySelector<HTMLElement>("#connect-button");
if (!host) throw new Error("Missing #connect-button");

const button = StellarWalletsKit.mountButton(host);
```

After a user connects, sign transaction XDR with the selected wallet:

```ts
import { Networks, parseError } from "@stellar-wallets-kit/kit";

try {
  const { address } = await StellarWalletsKit.getAddress();
  const { signedTxXdr } = await StellarWalletsKit.signTransaction(unsignedTxXdr, {
    networkPassphrase: Networks.TESTNET,
    address,
  });
  console.log("Signed transaction:", signedTxXdr);
} catch (error) {
  console.error(parseError(error));
}
```

You can later remove the button created if you don't need it anymore

```ts
button.unmount();
await StellarWalletsKit.instance.dispose();
```

See the [default quick start](/quick-start/default) for subscriptions, custom
modules, and a complete cleanup outline, or browse the
[vanilla Vite example](https://github.com/Creit-Tech/Stellar-Wallets-Kit/tree/v3/examples/vanilla-vite).

## Compatible wallets

The kit includes browser extensions, popup wallets, WalletConnect, and hardware
wallet modules. Configuration and signing support vary by integration; see the
[supported wallet matrix](/wallets/supported-wallets-v3) rather than assuming
that every module supports every operation.
