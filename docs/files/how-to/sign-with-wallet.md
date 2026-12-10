# Get a signature

The selected wallet can sign transaction XDR, a Soroban authorization entry, or
an arbitrary message. Read the active address from the kit and pass the network
and address that the wallet should use:

```ts
import { Networks, StellarWalletsKit, parseError } from "@stellar-wallets-kit/kit";

try {
  const { address } = await StellarWalletsKit.getAddress();
  const { signedTxXdr } = await StellarWalletsKit.signTransaction(tx.toXdr(), {
    networkPassphrase: Networks.TESTNET,
    address,
  });

  // Submitting is separate: send signedTxXdr through your Stellar SDK/server flow.
} catch (error) {
  const parsed = parseError(error);
  console.error(`Wallet error ${parsed.code}: ${parsed.message}`);
}
```

Stellar SDK v17 uses `toXdr()` (not the older `toXDR()` spelling). Signed XDR
being returned does not mean that it has been submitted or accepted by the
network.

## Methods

```ts
interface SigningActions {
  signTransaction(
    xdr: string,
    opts?: { networkPassphrase?: string; address?: string; path?: string },
  ): Promise<{ signedTxXdr: string; signerAddress?: string }>;

  signAuthEntry(
    authEntry: string,
    opts?: { networkPassphrase?: string; address?: string; path?: string },
  ): Promise<{ signedAuthEntry: string; signerAddress?: string }>;

  signMessage(
    message: string,
    opts?: { networkPassphrase?: string; address?: string; path?: string },
  ): Promise<{ signedMessage: string; signerAddress?: string }>;

  signAndSubmitTransaction(
    xdr: string,
    opts?: { networkPassphrase?: string; address?: string },
  ): Promise<{ status: "success" | "pending" }>;
}
```

## Capability and error handling

Method support depends on the selected module **and, for bridges such as
WalletConnect, the connected wallet and negotiated session**.

- WalletConnect advertises transaction signing in its required namespace and
  message, authorization-entry, and sign-and-submit methods in optional
  namespaces. A connected wallet can decline those optional methods.
- Ledger and Trezor do not support `signMessage`, `signAuthEntry`, or
  `getNetwork` through these modules.
- Fordefi supports transaction and message signing but not `signAuthEntry`.
- `signAndSubmitTransaction` is optional at the module level. A kit call throws
  when the selected module does not provide it.

Always catch rejections. Users can reject requests, devices can disconnect,
sessions can expire, and a wallet can return an unsupported-method error. Use
`parseError` to normalize the kit/vendor error shapes without treating a closed
modal or failed signature as a successful action.
