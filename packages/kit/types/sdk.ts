import type { KitConfig, ModuleInterface, Networks } from "@stellar-wallets-kit/core";
import type { SwkAppTheme } from "./index.js";

export interface StellarWalletsKitSep60Params {
  /** Opts into browser provider discovery. Defaults to false. */
  enabled?: boolean;
  /** Grace period after each provider request. Defaults to 500 ms. */
  settleMs?: number;
  /** Aliases for registered module IDs that differ from the announced rdns. */
  extraRdnsMap?: Record<string, string>;
}

/** Browser-agnostic core configuration plus optional SEP-60 discovery. */
export type KitConfigWithSep60 = KitConfig & {
  /** SEP-60 discovery for a React, Angular, or custom kit integration. */
  sep60?: StellarWalletsKitSep60Params;
};

/**
 * V2-compatible initialization params. The `theme`, `authModal` and `sep60`
 * options are consumed by the default package; the rest configures the core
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

  /** SEP-60 discovery for this shared facade instance (browser-only, opt in). */
  sep60?: StellarWalletsKitSep60Params;
}

export type AuthModalParams = {
  container?: HTMLElement;
};

export type ProfileModalParams = {
  container?: HTMLElement;
};
