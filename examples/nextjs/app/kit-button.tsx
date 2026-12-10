"use client";

import {
  KitConnectButton,
  KitProvider,
  useAddress,
  useKitActions,
  useKitModals,
  useWallet,
} from "@stellar-wallets-kit/react";
import type { KitConfig } from "@stellar-wallets-kit/core";
import type { SwkAppTheme } from "@stellar-wallets-kit/kit/types";
import { StellarWalletsKit } from "@stellar-wallets-kit/kit/sdk";
import { SwkAppDarkTheme } from "@stellar-wallets-kit/kit/types";
import { ButtonMode } from "@stellar-wallets-kit/kit/components";
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";
import { WalletConnectModule } from "@stellar-wallets-kit/kit/modules/wallet-connect";

// The built-in modal/button UI theming is applied through the default kit.
StellarWalletsKit.setTheme(SwkAppDarkTheme);

// Read from the environment (see .env.example); Next.js inlines
// NEXT_PUBLIC_* variables at build time.
const walletConnectProjectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID ?? "";

const kitConfig: KitConfig = {
  modules: [
    ...defaultModules(),
    ...(walletConnectProjectId
      ? [
          new WalletConnectModule({
            projectId: walletConnectProjectId,
            metadata: {
              name: "Stellar Wallets Kit",
              description: "Add support to all Stellar Wallets with a single library",
              icons: [],
              url: "http://localhost:3000/",
            },
          }),
        ]
      : []),
  ],
};

function WalletPanel() {
  const { authModal, profileModal } = useKitModals();
  const { disconnect } = useKitActions();
  const address = useAddress();
  const wallet = useWallet();

  return (
    <div className="flex flex-col items-center gap-4">
      <p className="text-base text-zinc-600 dark:text-zinc-400">Selected wallet: {wallet?.productId ?? "none"}</p>
      <p className="text-base text-zinc-600 dark:text-zinc-400">
        Account: {address ? `${address.slice(0, 4)}…${address.slice(-6)}` : "none"}
      </p>

      <div className="flex flex-col gap-4 text-base font-medium sm:flex-row">
        <KitConnectButton
          mode={ButtonMode.free}
          classes="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-foreground px-5 text-background transition-colors hover:bg-[#383838] dark:hover:bg-[#ccc] md:w-[158px]"
        />

        <button
          className="flex h-12 items-center justify-center rounded-full border border-solid border-black/[.08] px-5 transition-colors hover:border-transparent hover:bg-black/[.04] dark:border-white/[.145] dark:hover:bg-[#1a1a1a]"
          onClick={() => {
            authModal()
              .then((r) => console.log("Address fetched:", r.address))
              .catch(console.error);
          }}
        >
          Connect Wallet
        </button>

        <button
          className="flex h-12 items-center justify-center rounded-full border border-solid border-black/[.08] px-5 transition-colors hover:border-transparent hover:bg-black/[.04] dark:border-white/[.145] dark:hover:bg-[#1a1a1a]"
          onClick={() => void profileModal()}
        >
          Profile
        </button>

        <button
          className="flex h-12 items-center justify-center rounded-full border border-solid border-black/[.08] px-5 transition-colors hover:border-transparent hover:bg-black/[.04] dark:border-white/[.145] dark:hover:bg-[#1a1a1a]"
          onClick={() => void disconnect()}
        >
          Disconnect
        </button>
      </div>
    </div>
  );
}

export default function KitButton() {
  return (
    <KitProvider config={kitConfig}>
      <WalletPanel />
    </KitProvider>
  );
}
