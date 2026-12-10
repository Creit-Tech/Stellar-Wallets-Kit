# Get or fetch a wallet address

`getAddress()` reads the address already stored on the kit instance. It does not
ask the wallet for new access and throws when no wallet is connected:

```ts
import { StellarWalletsKit, parseError } from "@stellar-wallets-kit/kit";

try {
  const { address } = await StellarWalletsKit.getAddress();
  console.log(address);
} catch (error) {
  console.error(parseError(error));
}
```

`fetchAddress()` calls the selected module's `getAddress()`, updates kit state,
and returns the result. It can open a wallet/provider permission flow and can
fail when access has not been granted:

```ts
import { StellarWalletsKit } from "@stellar-wallets-kit/kit";
import { XBULL_V2_ID } from "@stellar-wallets-kit/modules/xbull-v2";

StellarWalletsKit.setWallet(XBULL_V2_ID);
const { address } = await StellarWalletsKit.fetchAddress();
```

Prefer `getAddress()` after the authentication modal has completed. Use
`fetchAddress()` deliberately for wallet-level refresh/reconnection behavior,
especially for extensions and hardware wallets where the operation can prompt
or require a device path.
