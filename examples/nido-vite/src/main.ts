import { Networks, StellarWalletsKit, parseError } from "@stellar-wallets-kit/kit";
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";
import {
  ACCOUNT_SWITCH_REQUESTED,
  NIDO_ID,
  NidoModule,
  decodeNidoAuthEntry,
} from "@stellar-wallets-kit/modules/wallets/nido";
import {
  Address,
  Asset,
  Keypair,
  Operation,
  TransactionBuilder,
  buildAuthorizationEntryPreimage,
  nativeToScVal,
  rpc,
  xdr,
} from "@stellar/stellar-sdk";

const NIDO_BASE = import.meta.env.VITE_NIDO_BASE ?? "https://nido.fyi";
const RPC_URL = import.meta.env.VITE_RPC_URL ?? "https://soroban-testnet.stellar.org";
const PASSPHRASE = Networks.TESTNET;
const XLM = Asset.native().contractId(PASSPHRASE);
// Nido refuses an auth entry that expires more than 720 ledgers ahead.
const AUTH_ENTRY_LEDGERS = 60;

StellarWalletsKit.init({
  network: PASSPHRASE,
  modules: [new NidoModule({ base: NIDO_BASE, networkPassphrase: PASSPHRASE }), ...defaultModules()],
});
StellarWalletsKit.setWallet(NIDO_ID);

const server = new rpc.Server(RPC_URL);
const connectButton = element<HTMLButtonElement>("#connect");
const signTxButton = element<HTMLButtonElement>("#sign-tx");
const nidoSubmitButton = element<HTMLButtonElement>("#nido-submit");
const signAuthButton = element<HTMLButtonElement>("#sign-auth");
const addressLabel = element<HTMLElement>("#address");
const output = element<HTMLPreElement>("#output");
let account: string | undefined;

function element<T extends HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`Missing ${selector}`);
  return found;
}

function show(...lines: string[]): void {
  output.textContent = lines.join("\n");
}

/**
 * The dApp's own throwaway testnet account, funded by Friendbot: the
 * transaction's source, which signs the envelope and pays for it (a Nido
 * account is a contract and only signs its authorization), and the recipient
 * of the sample transfer. Never use a real key like this.
 */
async function dappAccount(): Promise<Keypair> {
  const cached = sessionStorage.getItem("nido-example:dapp-secret");
  if (cached) return Keypair.fromSecret(cached);
  const keypair = Keypair.random();
  const response = await fetch(`https://friendbot.stellar.org/?addr=${keypair.publicKey()}`);
  if (!response.ok) throw new Error(`Friendbot could not fund ${keypair.publicKey()}: HTTP ${response.status}`);
  sessionStorage.setItem("nido-example:dapp-secret", keypair.secret());
  return keypair;
}

/** A simulated XLM transfer of one stroop from the Nido account, which needs the account's authorization. */
async function simulatedTransfer(from: string) {
  const counterparty = (await dappAccount()).publicKey();
  const source = await server.getAccount(counterparty);
  const tx = new TransactionBuilder(source, { fee: "1000000", networkPassphrase: PASSPHRASE })
    .addOperation(
      Operation.invokeContractFunction({
        contract: XLM,
        function: "transfer",
        args: [
          Address.fromString(from).toScVal(),
          Address.fromString(counterparty).toScVal(),
          nativeToScVal(1n, { type: "i128" }),
        ],
      }),
    )
    .setTimeout(300)
    .build();
  const simulation = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(simulation)) throw new Error(`Simulation failed: ${simulation.error}`);
  return { tx, simulation };
}

function addressCredentials(credentials: xdr.SorobanCredentials): xdr.SorobanAddressCredentials | null {
  if (credentials.type === "sorobanCredentialsAddress") return credentials.address;
  if (credentials.type === "sorobanCredentialsAddressV2") return credentials.addressV2;
  return null;
}

async function connect(): Promise<void> {
  show("Pick an account in the Nido window…");
  const { address } = await StellarWalletsKit.fetchAddress();
  account = address;
  addressLabel.textContent = address;
  show(`Connected ${address}.`);
}

async function assembledTransfer(from: string): Promise<string> {
  show("Simulating the transfer…");
  const { tx, simulation } = await simulatedTransfer(from);
  return rpc.assembleTransaction(tx, simulation).build().toXdr();
}

function explorer(hash: string): string {
  return `https://stellar.expert/explorer/testnet/tx/${hash}`;
}

/** signTransaction: Nido signs the account's authorization; the dApp signs the envelope and submits. */
async function signTransaction(from: string): Promise<void> {
  const xdrToSign = await assembledTransfer(from);
  show("Approve the transfer in the Nido window…");
  // The kit types the SEP-43 shape; an older Nido that submits anyway adds `submitted`.
  const result: { signedTxXdr: string; submitted?: true } = await StellarWalletsKit.signTransaction(xdrToSign, {
    address: from,
    networkPassphrase: PASSPHRASE,
  });
  if (result.submitted) {
    show(
      "This Nido deployment ignores sign-only and submitted the transaction itself; do not broadcast it again.",
      `hash: ${result.signedTxXdr}`,
      explorer(result.signedTxXdr),
    );
    return;
  }

  show("Nido signed the account's authorization. Signing the envelope with the dApp account and submitting…");
  const signed = TransactionBuilder.fromXdr(result.signedTxXdr, PASSPHRASE);
  signed.sign(await dappAccount());
  const sent = await server.sendTransaction(signed);
  if (sent.status === "ERROR") throw new Error(`The network refused the transaction: ${sent.status}`);
  const landed = await server.pollTransaction(sent.hash);
  show(`Submitted by the dApp: ${landed.status}`, `hash: ${sent.hash}`, explorer(sent.hash));
}

/** signAndSubmitTransaction: Nido signs, submits through its relayer and pays the fee. */
async function nidoSubmit(from: string): Promise<void> {
  const xdrToSign = await assembledTransfer(from);
  show("Approve the transfer in the Nido window…");
  // The kit types `{ status }`; Nido adds the transaction's `hash`.
  const result: { status: string; hash?: string } = await StellarWalletsKit.signAndSubmitTransaction(xdrToSign, {
    address: from,
    networkPassphrase: PASSPHRASE,
  });
  show(`Nido submitted the transaction: ${result.status}`, `hash: ${result.hash}`, explorer(result.hash ?? ""));
}

async function signAuthEntry(from: string): Promise<void> {
  show("Simulating the transfer to get the account's auth entry…");
  const { simulation } = await simulatedTransfer(from);
  // Current testnet simulation records CAP-71 `addressV2` credentials; older networks record `address`.
  const entry = simulation.result?.auth.find((candidate) => {
    const credentials = addressCredentials(candidate.credentials);
    return credentials !== null && Address.fromScAddress(credentials.address).toString() === from;
  });
  const credentials = entry && addressCredentials(entry.credentials);
  if (!entry || !credentials) throw new Error("The simulation returned no auth entry for this account.");

  const expiration = simulation.latestLedger + AUTH_ENTRY_LEDGERS;
  // The preimage matches the credentials: the address-bound CAP-71 one for addressV2.
  const preimage = buildAuthorizationEntryPreimage(entry, expiration, PASSPHRASE);

  show("Approve the auth entry in the Nido window…");
  const { signedAuthEntry } = await StellarWalletsKit.signAuthEntry(preimage.toXdr("base64"), {
    address: from,
    networkPassphrase: PASSPHRASE,
  });
  const signed = decodeNidoAuthEntry(signedAuthEntry);

  if (signed.type === "nido-auth-payload") {
    // A hybrid account: the finished AuthPayload goes in as the entry's signature.
    const signedCredentials = new xdr.SorobanAddressCredentials({
      address: credentials.address,
      nonce: credentials.nonce,
      signatureExpirationLedger: expiration,
      signature: xdr.ScVal.fromXdr(signed.authPayload, "base64"),
    });
    const signedEntry = new xdr.SorobanAuthorizationEntry({
      rootInvocation: entry.rootInvocation,
      credentials:
        entry.credentials.type === "sorobanCredentialsAddressV2"
          ? xdr.SorobanCredentials.sorobanCredentialsAddressV2(signedCredentials)
          : xdr.SorobanCredentials.sorobanCredentialsAddress(signedCredentials),
    });
    show(
      "nido-auth-payload (passkey + ML-DSA). The signed entry, ready to attach to a transaction:",
      signedEntry.toXdr("base64"),
    );
  } else {
    show(
      "nido-webauthn-assertion (passkey only). Build the account's AuthPayload from these, with exactly its ruleIds, revision and verifier:",
      JSON.stringify(signed, null, 2),
    );
  }
}

async function run(action: () => Promise<void>): Promise<void> {
  const buttons = [connectButton, signTxButton, nidoSubmitButton, signAuthButton];
  for (const button of buttons) button.disabled = true;
  try {
    await action();
  } catch (error) {
    if (error instanceof Error && error.name === ACCOUNT_SWITCH_REQUESTED) {
      account = undefined;
      addressLabel.textContent = "Not connected";
      show("You asked to use a different account. Connect again, then retry.");
    } else {
      const parsed = parseError(error);
      show(`Error ${parsed.code}: ${parsed.message}`);
    }
  } finally {
    connectButton.disabled = false;
    for (const button of buttons.slice(1)) button.disabled = !account;
  }
}

connectButton.addEventListener("click", () => void run(connect));
signTxButton.addEventListener("click", () => void run(() => signTransaction(account!)));
nidoSubmitButton.addEventListener("click", () => void run(() => nidoSubmit(account!)));
signAuthButton.addEventListener("click", () => void run(() => signAuthEntry(account!)));
