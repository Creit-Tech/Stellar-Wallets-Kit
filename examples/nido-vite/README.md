# Stellar Wallets Kit - Nido (Vite + TypeScript)

A testnet example of the Nido module: a passkey smart account (a C-address)
that connects through Nido's `/connect/` picker and signs through its `/sign/`
page, each in a popup.

- **Connect Nido** opens the picker; choose one of the Nido accounts on this
  device.
- **Sign a 1-stroop transfer (dApp submits)** builds a native XLM transfer
  from the Nido account, simulates it, and sends it to `signTransaction`. Nido
  shows the call, asks for your passkey and hands back the transaction with
  the account's authorization signed (`submit=false`, from nidohq/nido#483).
  The example's own account signs the envelope and submits it. A Nido
  deployment without sign-only mode submits it itself; the example then shows
  that hash.
- **Let Nido sign and submit it** sends the same transfer to
  `signAndSubmitTransaction`: Nido submits through its relayer, pays the fee
  and returns the hash.
- **Sign an auth entry** takes the account's auth entry from the same
  simulation, builds its preimage (CAP-71's address-bound one for the
  `addressV2` credentials current testnet records) and sends it to
  `signAuthEntry`. The page decodes the result: a finished `AuthPayload` set
  on the entry for a hybrid account (`nido-auth-payload`), or the WebAuthn
  assertion with its rule ids for a passkey-only account
  (`nido-webauthn-assertion`). The entry is not submitted.

The transfer needs a funded Nido account. The example also creates a throwaway
testnet account with Friendbot, kept in `sessionStorage`: the transaction's
source, which signs and pays when the dApp submits, and the transfer
recipient. Sign-only needs a Nido deployment with nidohq/nido#483, such as its
preview: `VITE_NIDO_BASE=https://483.test.nido.fyi`.

## Run

From the repository root:

```shell
pnpm install
pnpm build
pnpm --filter nido-vite-example dev
```

Vite serves the example on port `5180`. Create a Nido account at
<https://nido.fyi> in the same browser first. To point at another Nido
deployment or RPC, set `VITE_NIDO_BASE` (for example
`http://nido.localhost:4321`) or `VITE_RPC_URL`.
