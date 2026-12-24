# Nido smart accounts

[Nido](https://nido.fyi) is a passkey wallet whose accounts are Soroban smart
accounts (C-addresses), not classic keypairs. The dApp never holds a key: the
module opens Nido's pages in a popup and reads the result they post back.

- **Connect** opens `<base>/connect/`, where the user picks one of the accounts
  on that device. The module caches the chosen C-address in your origin's
  `localStorage`.
- **Sign** opens `<c-address>.<base>/sign/`. The passkey ceremony has to run
  there because the WebAuthn `rpId` is the account's own subdomain. Before
  the prompt, the page shows the user every call the account would authorize.

`NidoModule` needs a `base` and is not part of `defaultModules()`. It ships
only in the modules package, because the kit's `./modules/*` export map keeps
the V2 paths.

```ts
import { Networks, StellarWalletsKit } from "@stellar-wallets-kit/kit";
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";
import { NidoModule } from "@stellar-wallets-kit/modules/wallets/nido";

StellarWalletsKit.init({
  network: Networks.TESTNET,
  modules: [new NidoModule({ base: "https://nido.fyi" }), ...defaultModules()],
});
```

## Constructor parameters

```ts
export interface NidoModuleParams {
  base: string; // "https://nido.fyi", or "http://nido.localhost:4321" for a local wallet
  networkPassphrase?: string; // defaults to testnet
  dappOrigin?: string; // defaults to window.location.origin
  returnUrl?: string; // defaults to window.location.href
  popupTimeoutMs?: number; // defaults to five minutes
}
```

## Transactions

Nido signs Soroban transactions only (one `InvokeHostFunction` operation). It
refuses a classic transaction.

`signTransaction` asks for sign-only (`submit=false`, from nidohq/nido#483):
Nido signs the account's authorization and hands the transaction back
unsubmitted. The account is a contract and never signs the envelope, so build
the transaction with a G account your dApp controls as its source, then sign
it with that account and submit it:

```ts
const result: { signedTxXdr: string; submitted?: true } = await StellarWalletsKit.signTransaction(tx.toXdr(), {
  address,
  networkPassphrase: Networks.TESTNET,
});
if (result.submitted) {
  // A Nido deployment without sign-only submitted it anyway: `signedTxXdr` is the
  // transaction hash. Do not broadcast it again.
} else {
  // Sign `result.signedTxXdr` with your source account, then submit it.
}
```

`signAndSubmitTransaction` has Nido sign, submit through its relayer and pay
the fee, so the dApp needs no funded account. It resolves once the transaction
has landed, with `{ status: "success", hash }`.

## Auth entries

`signAuthEntry` takes the base64 preimage of the entry's own credentials: the
classic `ENVELOPE_TYPE_SOROBAN_AUTHORIZATION` one for `address` credentials, or
CAP-71's address-bound `ENVELOPE_TYPE_SOROBAN_AUTHORIZATION_WITH_ADDRESS` one
for `addressV2`, which simulation records on current testnet. stellar-sdk's
`buildAuthorizationEntryPreimage` picks the right one. Nido refuses an entry
whose `signatureExpirationLedger` has passed or is more than 720 ledgers ahead.
For each call the entry authorizes, Nido signs under a rule scoped to that
call's contract, otherwise under one that covers any contract.

The result is base64url JSON; `decodeNidoAuthEntry` reads it:

```ts
import { decodeNidoAuthEntry } from "@stellar-wallets-kit/modules/wallets/nido";
import { buildAuthorizationEntryPreimage, xdr } from "@stellar/stellar-sdk";

const preimage = buildAuthorizationEntryPreimage(entry, expirationLedger, Networks.TESTNET);
const { signedAuthEntry } = await StellarWalletsKit.signAuthEntry(preimage.toXdr("base64"), { address });
const signed = decodeNidoAuthEntry(signedAuthEntry);
if (signed.type === "nido-auth-payload") {
  // A hybrid account (passkey and ML-DSA key): the finished AuthPayload, used as
  // the entry's credentials signature as is, with `expirationLedger`.
  const signature = xdr.ScVal.fromXdr(signed.authPayload, "base64");
} else {
  // "nido-webauthn-assertion", a passkey-only account: hex publicKey, authenticatorData,
  // clientData and signature. Build the account's AuthPayload from them with exactly
  // the envelope's ruleIds, revision and verifier.
}
```

The hybrid result is about 5.3 KB larger, so leave room for it in the
transaction. `examples/nido-vite` builds the signed entry for both credential
types.

## Switching accounts

The sign ceremony is bound to one account. When the user picks **Use a
different account** on the sign page, the module clears the cached address
and rejects with code -4, `ext` and `name` both `ACCOUNT_SWITCH_REQUESTED`.
Reconnect, rebuild the request for the new account and sign again:

```ts
import { ACCOUNT_SWITCH_REQUESTED } from "@stellar-wallets-kit/modules/wallets/nido";

try {
  await StellarWalletsKit.signTransaction(xdr, { address });
} catch (error) {
  if (error instanceof Error && error.name === ACCOUNT_SWITCH_REQUESTED) {
    const { address: next } = await StellarWalletsKit.authModal();
    // rebuild for `next`, then sign again
  }
}
```

## Errors, storage and disconnecting

Failures reject with the kit's `{ code, message, ext? }` shape and SEP-43
codes: -4 when the user cancels or closes the Nido window, -3 when Nido
refuses the request (its reason is the message), -1 for anything else, such
as a blocked popup. The module keeps the chosen address in the kit's storage
once the kit attaches it. `disconnect()` and the kit's `detach()` close any
Nido window still open, rejecting its request with -4. A result is accepted
only from the popup the module opened, from Nido's origin.

Allow popups for your origin. A C-address has no classic Horizon account, so
read its balances over RPC.
