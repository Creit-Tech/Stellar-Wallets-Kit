import type { ModuleInterface, Networks } from "@stellar-wallets-kit/core";
import type { SwkAppTheme } from "./index.js";

/**
 * V2-compatible initialization params. The `theme` and `authModal` options
 * are consumed by the default package's UI; the rest configures the core
 * instance.
 */
export interface StellarWalletsKitInitParams {
  modules: ModuleInterface[];
  selectedWalletId?: string;
  network?: Networks;
  theme?: SwkAppTheme;

  authModal?: {
    showInstallLabel?: boolean;
    hideUnsupportedWallets?: boolean;
  };
}

export type AuthModalParams = {
  container?: HTMLElement;
};

export type ProfileModalParams = {
  container?: HTMLElement;
};
