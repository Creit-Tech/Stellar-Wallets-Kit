import { ApplicationConfig, provideZonelessChangeDetection } from "@angular/core";
import { provideClientHydration, withEventReplay } from "@angular/platform-browser";
import { provideStellarWalletsKit } from "@stellar-wallets-kit/angular";
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";
import { WalletConnectModule } from "@stellar-wallets-kit/kit/modules/wallet-connect";
import type { ModuleInterface } from "@stellar-wallets-kit/core";

declare const NG_APP_WALLETCONNECT_PROJECT_ID: string | undefined;

const projectId = typeof NG_APP_WALLETCONNECT_PROJECT_ID === "string" ? NG_APP_WALLETCONNECT_PROJECT_ID : "";
const modules: ModuleInterface[] = [...defaultModules()];
if (projectId) {
  modules.push(
    new WalletConnectModule({
      projectId,
      metadata: {
        name: "Stellar Wallets Kit Angular Example",
        description: "Connect Stellar wallets with SSR and hydration",
        icons: [],
        url: "http://localhost:4200/",
      },
    }),
  );
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideZonelessChangeDetection(),
    provideClientHydration(withEventReplay()),
    provideStellarWalletsKit({ modules }),
  ],
};
