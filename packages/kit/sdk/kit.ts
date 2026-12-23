import type {
  AuthModalParams,
  ISupportedWallet,
  KitEventDisconnected,
  KitEventStateUpdated,
  KitEventType,
  KitEventWalletSelected,
  ModuleInterface,
  Networks,
  ProfileModalParams,
  StellarWalletsKitInitParams,
  SwkAppTheme,
} from "../types/index.js";
import { SwkAppLightTheme } from "../types/index.js";
import type { Unsubscribe } from "@stellar-wallets-kit/core";
import { getDefaultKit } from "../state/default-instance.js";
import type { SwkButtonProps } from "../components/kit-button.js";
import { getDefaultKitUi } from "./session.js";
import { configureSep60, refreshSupportedWallets as refreshWithSep60 } from "./sep60.js";

/**
 * V2-compatible static facade over the default kit instance.
 *
 * Every method keeps its V2 signature and behavior. The headless state and
 * wallet operations are delegated to the shared default `Kit` instance
 * (created lazily); the modal/button methods render the built-in UI.
 *
 * For multiple instances, framework adapters or explicit ownership, create
 * `Kit` instances from `@stellar-wallets-kit/core` instead.
 */
export class StellarWalletsKit {
  /**
   * The default (shared) kit instance backing this facade.
   */
  static get instance() {
    return getDefaultKit();
  }

  static init(params: StellarWalletsKitInitParams) {
    const kit = getDefaultKit();
    kit.init({
      modules: params.modules,
      selectedWalletId: params.selectedWalletId,
      network: params.network,
    });
    configureSep60(kit, params.sep60);
    const ui = getDefaultKitUi();
    if (params.theme) ui.setTheme(params.theme);
    if (params.authModal) {
      if (typeof params.authModal.showInstallLabel !== "undefined") {
        ui.signals.showInstallLabel.value = params.authModal.showInstallLabel;
      }
      if (typeof params.authModal.hideUnsupportedWallets !== "undefined") {
        ui.signals.hideUnsupportedWallets.value = params.authModal.hideUnsupportedWallets;
      }
    }
  }

  static get selectedModule(): ModuleInterface {
    return getDefaultKit().selectedModule;
  }

  /**
   * This method sets the active wallet (module) that will be used when calling others methods (for example getAddress).
   */
  static setWallet(id: string): void {
    getDefaultKit().setWallet(id);
  }

  /**
   * This method sets the Stellar network the kit will use across calls.
   */
  static setNetwork(network: Networks): void {
    getDefaultKit().setNetwork(network);
  }

  /**
   * You can manually update the kit's styles with this method.
   */
  static setTheme(newTheme: SwkAppTheme = SwkAppLightTheme): void {
    getDefaultKitUi().setTheme(newTheme);
  }

  // ---------------------------------------------- Wallet Interaction ----------------------------------------------

  /**
   * This method will get you the `address` that's currently active in the Kit's memory. Such address is fetched when the user connects its wallet
   *
   * NOTE: If you want to fetch the address directly from the wallet, use the `fetchAddress` method instead.
   */
  static async getAddress(): Promise<{ address: string }> {
    return getDefaultKit().getAddress();
  }

  /**
   * This method will fetch the address from the selected module and update the internal kit's memory
   *
   * NOTE: We suggest that you use `getAddress` when possible instead of this method. Trying to fetch the address from a module
   * that is not ready might cause unexpected behaviors (for example with Varial if no permission has been granted or when the user is using a hardware wallet);
   */
  static async fetchAddress(): Promise<{ address: string }> {
    return getDefaultKit().fetchAddress();
  }

  static signTransaction(
    xdr: string,
    opts?: { networkPassphrase?: string; address?: string; path?: string },
  ): Promise<{ signedTxXdr: string; signerAddress?: string }> {
    return getDefaultKit().signTransaction(xdr, opts);
  }

  static signAuthEntry(
    authEntry: string,
    opts?: { networkPassphrase?: string; address?: string; path?: string },
  ): Promise<{ signedAuthEntry: string; signerAddress?: string }> {
    return getDefaultKit().signAuthEntry(authEntry, opts);
  }

  static signMessage(
    message: string,
    opts?: { networkPassphrase?: string; address?: string; path?: string },
  ): Promise<{ signedMessage: string; signerAddress?: string }> {
    return getDefaultKit().signMessage(message, opts);
  }

  static signAndSubmitTransaction(
    xdr: string,
    opts?: { networkPassphrase?: string; address?: string },
  ): Promise<{ status: "success" | "pending" }> {
    return getDefaultKit().signAndSubmitTransaction(xdr, opts);
  }

  static getNetwork(): Promise<{ network: string; networkPassphrase: string }> {
    return getDefaultKit().getNetwork();
  }

  static async disconnect(): Promise<void> {
    await getDefaultKit().disconnect();
  }

  /**
   * A signal based event you can listen for different events across the kit
   *
   * NOTE: These events are also triggered at launch IE the first time the values are set.
   */
  static on(type: KitEventType.STATE_UPDATED, callback: (event: KitEventStateUpdated) => void): Unsubscribe;
  static on(type: KitEventType.WALLET_SELECTED, callback: (event: KitEventWalletSelected) => void): Unsubscribe;
  static on(type: KitEventType.DISCONNECT, callback: (event: KitEventDisconnected) => void): Unsubscribe;
  static on(type: any, callback: any): Unsubscribe {
    return getDefaultKit().on(type, callback);
  }

  static async refreshSupportedWallets(): Promise<ISupportedWallet[]> {
    return refreshWithSep60(getDefaultKit());
  }

  /**
   * Mounts the connect/profile button into a container and returns an
   * explicit unmount handle. Prefer this over `createButton` in new code.
   */
  static mountButton(container: HTMLElement, props: SwkButtonProps = {}): { unmount: () => void } {
    return getDefaultKitUi().mountButton(container, props);
  }

  /**
   * @deprecated - V2 compatibility method: mounts the connect/profile button without an unmount handle.
   * Use `mountButton` in new code.
   */
  static async createButton(container: HTMLElement, props: SwkButtonProps = {}): Promise<void> {
    getDefaultKitUi().mountButton(container, props);
  }

  // ---------------------------------------------- Modal methods ----------------------------------------------
  /**
   * This method opens an "authentication" modal where the user can pick the wallet they want to connect,
   * it sets the selected wallet as the currently active module and then it requests the public key from the wallet.
   */
  static mountAuthModal(params?: AuthModalParams) {
    return getDefaultKitUi().mountAuthModal(params);
  }

  static async authModal(params?: AuthModalParams): Promise<{ address: string }> {
    return getDefaultKitUi().authModal(params);
  }

  /**
   * This method opens the "profile" modal, this modal allows the user to check its currently connected account, copy its public key
   */
  static mountProfileModal(params?: ProfileModalParams) {
    return getDefaultKitUi().mountProfileModal(params);
  }

  static async profileModal(params?: ProfileModalParams): Promise<void> {
    return getDefaultKitUi().profileModal(params);
  }
}
