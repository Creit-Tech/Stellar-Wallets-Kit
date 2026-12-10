import "./app.css";
import preactLogo from "./assets/preact.svg";
import { SwkAppDarkTheme, type ModuleInterface } from "@stellar-wallets-kit/kit";
import { StellarWalletsKit } from "@stellar-wallets-kit/kit/sdk";
import { activeAddress, activeModule } from "@stellar-wallets-kit/kit/state";
import { SwkButton } from "@stellar-wallets-kit/kit/components";
import { AlbedoModule } from "@stellar-wallets-kit/kit/modules/albedo";
import { VarialModule } from "@stellar-wallets-kit/kit/modules/varial";
import { HanaModule } from "@stellar-wallets-kit/kit/modules/hana";
import { LedgerModule } from "@stellar-wallets-kit/kit/modules/ledger";
import { LobstrModule } from "@stellar-wallets-kit/kit/modules/lobstr";
import { RabetModule } from "@stellar-wallets-kit/kit/modules/rabet";
import { TrezorModule } from "@stellar-wallets-kit/kit/modules/trezor";
import { xBullModule } from "@stellar-wallets-kit/kit/modules/xbull";
import { xBullV2Module } from "@stellar-wallets-kit/kit/modules/xbull-v2";
import { WalletConnectModule } from "@stellar-wallets-kit/kit/modules/wallet-connect";

import {
  Account,
  Address,
  Asset,
  hash,
  Networks,
  Operation,
  Transaction,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";

const modules: ModuleInterface[] = [
  new AlbedoModule(),
  new VarialModule(),
  new HanaModule(),
  new LedgerModule(),
  new LobstrModule(),
  new RabetModule(),
  new TrezorModule({
    appName: "Stellar Wallets Kit Preact Example",
    appUrl: window.location.origin,
    email: "test@email.com",
  }),
  new xBullModule(),
  new xBullV2Module({
    origin: "https://wallet-local.xbull.io",
  }),
];

const walletConnectProjectId = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID as string | undefined;

if (walletConnectProjectId) {
  modules.push(
    new WalletConnectModule({
      projectId: walletConnectProjectId,
      metadata: {
        name: "Stellar Wallets Kit Preact Example",
        description: "Use Stellar wallets from a Vite + Preact application",
        url: window.location.origin,
        icons: [],
      },
    }),
  );
}

StellarWalletsKit.init({
  theme: SwkAppDarkTheme,
  modules,
});

async function authModal(): Promise<void> {
  try {
    const { address } = await StellarWalletsKit.authModal();
    console.log(`Address fetched: ${address}`);
  } catch (error) {
    console.error(error);
  }
}

async function signTransaction(): Promise<void> {
  try {
    const { address } = await StellarWalletsKit.getAddress();
    const tx: Transaction = new TransactionBuilder(new Account(address, "-1"), {
      networkPassphrase: Networks.PUBLIC,
      fee: "0",
    })
      .setTimeout(0)
      .addOperation(
        Operation.manageData({
          name: "Hello",
          value: "World!",
        }),
      )
      .build();

    const { signedTxXdr } = await StellarWalletsKit.signTransaction(tx.toXdr(), {
      networkPassphrase: Networks.PUBLIC,
      address,
    });

    console.log("Signed Transaction:", signedTxXdr);
  } catch (error) {
    console.error("Unable to sign the transaction", error);
  }
}

async function signMessage(): Promise<void> {
  try {
    const { address } = await StellarWalletsKit.getAddress();
    const { signedMessage } = await StellarWalletsKit.signMessage("Hello, World!", {
      networkPassphrase: Networks.PUBLIC,
      address,
    });
    console.log("Signed Message:", signedMessage);
  } catch (error) {
    console.error("Unable to sign the message", error);
  }
}

async function signAuthEntry(): Promise<void> {
  try {
    const { address } = await StellarWalletsKit.getAddress();
    const authEntry = xdr.HashIdPreimage.envelopeTypeSorobanAuthorization(
      new xdr.HashIdPreimageSorobanAuthorization({
        networkId: hash(Networks.PUBLIC),
        nonce: xdr.Int64("2490954433969549058"),
        invocation: new xdr.SorobanAuthorizedInvocation({
          function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
            new xdr.InvokeContractArgs({
              contractAddress: new Address(Asset.native().contractId(Networks.PUBLIC)).toScAddress(),
              functionName: "balance",
              args: [new Address(address).toScVal()],
            }),
          ),
          subInvocations: [],
        }),
        signatureExpirationLedger: 2953350,
      }),
    );

    const { signedAuthEntry } = await StellarWalletsKit.signAuthEntry(authEntry.toXdr("base64"), {
      networkPassphrase: Networks.PUBLIC,
      address,
    });
    console.log("Signed Auth Entry:", signedAuthEntry);
  } catch (error) {
    console.error("Unable to sign the authorization entry", error);
  }
}

export function App() {
  return (
    <>
      <div>
        <img src="/vite.svg" class="logo" alt="Vite logo" />
        <img src={preactLogo} class="logo preact" alt="Preact logo" />
      </div>
      <h1>Vite + Preact</h1>
      <div class="card">
        <div className="w-full flex justify-center items-center">
          <button style="margin-right: 2rem" onClick={authModal}>
            Connect Wallet
          </button>

          <div data-preact-kit-button>
            <SwkButton />
          </div>
        </div>

        <p>
          Your selected wallet is: <br /> {activeModule.value?.productName}
        </p>
        <p>
          Your account is: <br />{" "}
          {activeAddress.value && `${activeAddress.value.slice(0, 4)}....${activeAddress.value.slice(-6)}`}
        </p>
        {!walletConnectProjectId && (
          <p class="config-note">
            WalletConnect is optional. Copy <code>.env.example</code> to <code>.env.local</code> and set your project ID
            to enable it.
          </p>
        )}
      </div>

      <div style="display: flex; flex-direction: column; gap: 16px; max-width: 180px; margin: auto;">
        <button onClick={signTransaction}>Sign Transaction</button>
        <button onClick={signMessage}>Sign Message</button>
        <button onClick={signAuthEntry}>Sign Auth Entry</button>
      </div>
    </>
  );
}
