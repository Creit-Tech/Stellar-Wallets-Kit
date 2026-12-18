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
 * A throwaway testnet account, funded by Friendbot: the source for simulation
 * and the recipient of the sample transfer. Nido's relayer pays for and
 * submits the real transaction, so this key never signs anything.
 */
async function sampleCounterparty(): Promise<string> {
  const cached = sessionStorage.getItem("nido-example:counterparty");
  if (cached) return cached;
  const publicKey = Keypair.random().publicKey();
  const response = await fetch(`https://friendbot.stellar.org/?addr=${publicKey}`);
  if (!response.ok) throw new Error(`Friendbot could not fund ${publicKey}: HTTP ${response.status}`);
  sessionStorage.setItem("nido-example:counterparty", publicKey);
  return publicKey;
}

/** A simulated XLM transfer of one stroop from the Nido account, which needs the account's authorization. */
async function simulatedTransfer(from: string) {
  const counterparty = await sampleCounterparty();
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
  signTxButton.disabled = false;
  signAuthButton.disabled = false;
  show(`Connected ${address}.`);
}

async function signTransaction(from: string): Promise<void> {
  show("Simulating the transfer…");
  const { tx, simulation } = await simulatedTransfer(from);
  const assembled = rpc.assembleTransaction(tx, simulation).build();

  show("Approve the transfer in the Nido window…");
  // The kit types the common SEP-43 shape; Nido adds `submitted` and `hash` when its relayer submitted.
  const result: { signedTxXdr: string; submitted?: true; hash?: string } = await StellarWalletsKit.signTransaction(
    assembled.toXdr(),
    { address: from, networkPassphrase: PASSPHRASE },
  );
  if (result.submitted) {
    show(
      "Nido signed the transaction and submitted it through its relayer; do not broadcast it again.",
      `hash: ${result.hash}`,
      `https://stellar.expert/explorer/testnet/tx/${result.hash}`,
    );
  } else {
    show("Nido returned a signed transaction for you to submit:", result.signedTxXdr);
  }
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
  for (const button of [connectButton, signTxButton, signAuthButton]) button.disabled = true;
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
    signTxButton.disabled = !account;
    signAuthButton.disabled = !account;
  }
}

connectButton.addEventListener("click", () => void run(connect));
signTxButton.addEventListener("click", () => void run(() => signTransaction(account!)));
signAuthButton.addEventListener("click", () => void run(() => signAuthEntry(account!)));
