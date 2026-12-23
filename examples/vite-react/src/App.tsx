import "./App.css";

import {
  KitProvider,
  KitConnectButton,
  useAddress,
  useKit,
  useKitActions,
  useKitModals,
  useWallet,
} from "@stellar-wallets-kit/react";
import { type KitConfigWithSep60, SwkAppDarkTheme, type SwkAppTheme } from "@stellar-wallets-kit/kit/types";
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";
import { LedgerModule } from "@stellar-wallets-kit/kit/modules/ledger";
import { TrezorModule } from "@stellar-wallets-kit/kit/modules/trezor";
import { WalletConnectModule } from "@stellar-wallets-kit/kit/modules/wallet-connect";

import { Account, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";

const theme: SwkAppTheme = {
  ...SwkAppDarkTheme,
  primary: "#1a1a1a",
  "primary-hover": "#333",
  "primary-foreground": "rgba(255, 255, 255, 0.87)",
  "border-radius": "8px",
  shadow: "none",
  background: "#1a1a1a",
  foreground: "rgba(255, 255, 255, 0.87)",
};

const modules: KitConfigWithSep60["modules"] = [
  ...defaultModules(),
  new LedgerModule(),
  new TrezorModule({
    appName: "Stellar Wallets Kit",
    appUrl: "http://localhost:5173",
    email: "test@email.com",
  }),
];

// Provide your own project id through a .env.local file (see .env.example).
const walletConnectProjectId = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID as string | undefined;
if (walletConnectProjectId) {
  modules.push(
    new WalletConnectModule({
      projectId: walletConnectProjectId,
      metadata: {
        name: "Stellar Wallets Kit",
        description: "Add support to all Stellar Wallets with a single library",
        icons: [],
        url: "http://localhost:5173/",
      },
    }),
  );
}

const kitConfig: KitConfigWithSep60 = {
  modules,
  sep60: {
    enabled: true,
  },
};

function WalletPanel() {
  const kit = useKit();
  const { authModal, profileModal } = useKitModals();
  const { disconnect, signTransaction, signAuthEntry } = useKitActions();
  const address = useAddress();
  const wallet = useWallet();

  async function onSignTransaction(): Promise<void> {
    const { address } = await kit.getAddress();
    const tx = new TransactionBuilder(new Account("GD47IF5ARQLIVXUAX6EFN7TELAU6DUYQHPM7DNNLZ7VSR5TQSW6LQV74", "-1"), {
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

    console.log(tx.toXdr());

    const { signedTxXdr } = await signTransaction(tx.toXdr(), {
      networkPassphrase: Networks.PUBLIC,
      address,
    });

    console.log("Signed Transaction:", signedTxXdr);
  }

  async function onSignAuthEntry(): Promise<void> {
    const { address } = await kit.getAddress();
    const xdr =
      "AAAACXrDOZdUTjF10ma9AiQ5sizbFlCMARY/JuXLKj4QRal5Ueb3t2qeufIDkl6TAAAAAAAAAAHD5Dhm6FraoWtNw3xmsftfw43aav9gLsi5kDYD1ccr/gAAAApzdGFydF9nYW1lAAAAAAAFAAAAAy2DQRwAAAASAAAAAAAAAACO+drsns+C8ivJ7BbEvGPuuaf+RI7JYRYQh3tTDoG6yAAAABIAAAAAAAAAADzwlU9pvQCCZwaS876OkOohieXRjEidV8RoVpxgVhODAAAACgAAAAAAAAAAAAAAAAAPQkAAAAAKAAAAAAAAAAAAAAAAAA9CQAAAAAEAAAAAAAAAAQ711IO2j2xojpimQQ1dzE4A9Kskd2MeHXPKwLGFTKYYAAAACnN0YXJ0X2dhbWUAAAAAAAYAAAASAAAAAcPkOGboWtqha03DfGax+1/Djdpq/2AuyLmQNgPVxyv+AAAAAy2DQRwAAAASAAAAAAAAAACO+drsns+C8ivJ7BbEvGPuuaf+RI7JYRYQh3tTDoG6yAAAABIAAAAAAAAAADzwlU9pvQCCZwaS876OkOohieXRjEidV8RoVpxgVhODAAAACgAAAAAAAAAAAAAAAAAPQkAAAAAKAAAAAAAAAAAAAAAAAA9CQAAAAAA=";

    const { signedAuthEntry } = await signAuthEntry(xdr, {
      networkPassphrase: Networks.PUBLIC,
      address,
    });

    console.log("Signed Auth Entry:", signedAuthEntry);
  }

  return (
    <div className="card">
      <section>
        <div>
          <button
            onClick={() =>
              authModal()
                .then((r: { address: string }) => console.log("Address fetched:", r.address))
                .catch(console.error)
            }
          >
            Connect Wallet
          </button>

          <button onClick={() => void disconnect()}>Disconnect</button>

          <button onClick={() => void onSignTransaction()}>Sign transaction</button>

          <button onClick={() => void onSignAuthEntry()}>Sign auth Entry</button>

          <button onClick={() => void profileModal()}>Profile Modal</button>
        </div>

        <div>
          <p>
            Your selected wallet is: <br /> {wallet?.productId}
          </p>
          <p>
            Your account is: <br /> {address && `${address.slice(0, 4)}....${address.slice(-6)}`}
          </p>

          <div style={{ marginBottom: "3rem" }}></div>

          <div>
            <p>
              This is the built button, it follows the theme configured in the kit but we are using the "free" mode of
              the button so it uses our global React defined styles :
            </p>
            <KitConnectButton />
          </div>
        </div>
      </section>
    </div>
  );
}

export default function App() {
  return (
    <KitProvider config={kitConfig} theme={theme}>
      <h1>Vite + React</h1>
      <WalletPanel />
    </KitProvider>
  );
}
