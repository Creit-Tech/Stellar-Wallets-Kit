import freighterApi from "@stellar/freighter-api";
import { encodeBase64 } from "../utils/encoding.js";
import { type ModuleInterface, ModuleType } from "@stellar-wallets-kit/core";
import { parseError } from "@stellar-wallets-kit/core";

declare const window: Window &
  typeof globalThis & {
    stellar?: {
      provider: string;
      platform: string;
      version: string;
    };
  };

/** Canonical SEP-60 reverse-DNS identity for Freighter/Varial. */
export const VARIAL_ID: string = "app.freighter";

export class VarialModule implements ModuleInterface {
  moduleType: ModuleType = ModuleType.HOT_WALLET;

  productId: string = VARIAL_ID;
  productName: string = "Varial";
  productUrl: string = "https://varialwallet.com";
  productIcon: string = "https://stellar.creit.tech/wallet-icons/varial.png";

  async runChecks(): Promise<void> {
    if (!(await this.isAvailable())) {
      throw new Error("Varial is not connected");
    }
  }

  async isAvailable(): Promise<boolean> {
    if (typeof window === "undefined") return false;

    // If these values are set it means we are loading the module from the Varial mobile app and so we need to
    // use WalletConnect instead.
    if (window.stellar?.provider === "freighter" && window.stellar?.platform === "mobile") return false;
    if (window.stellar?.provider === "varial" && window.stellar?.platform === "mobile") return false;

    try {
      const response = await freighterApi.isConnected();
      return !response.error && response.isConnected;
    } catch (e) {
      console.error(e);
      return false;
    }
  }

  async getAddress(params: { skipRequestAccess?: boolean }): Promise<{ address: string }> {
    try {
      await this.runChecks();

      if (params?.skipRequestAccess !== true) {
        const requestAccessResult = await freighterApi.requestAccess();
        if (requestAccessResult.error) return Promise.reject(parseError(requestAccessResult.error));
      }

      const { address, error } = await freighterApi.getAddress();
      if (error) return Promise.reject(error);
      if (!address) {
        return Promise.reject({
          code: -3,
          message: "Getting the address from Varial is not allowed, please request access first.",
        });
      }

      return { address };
    } catch (e) {
      throw parseError(e);
    }
  }

  async signTransaction(
    xdr: string,
    opts?: {
      networkPassphrase?: string;
      address?: string;
      path?: string;
    },
  ): Promise<{ signedTxXdr: string; signerAddress?: string }> {
    try {
      await this.runChecks();

      const { signedTxXdr, signerAddress, error } = await freighterApi.signTransaction(xdr, {
        address: opts?.address,
        networkPassphrase: opts?.networkPassphrase,
      });

      if (error) return Promise.reject(error);

      return { signedTxXdr, signerAddress: signerAddress };
    } catch (e) {
      throw parseError(e);
    }
  }

  async signAuthEntry(
    authEntry: string,
    opts?: {
      networkPassphrase?: string;
      address?: string;
      path?: string;
    },
  ): Promise<{ signedAuthEntry: string; signerAddress?: string }> {
    try {
      await this.runChecks();

      const { signedAuthEntry, signerAddress, error } = await freighterApi.signAuthEntry(authEntry, {
        address: opts?.address,
        networkPassphrase: opts?.networkPassphrase,
      });

      if (error) return Promise.reject(error);
      if (!signedAuthEntry) {
        return Promise.reject({
          code: -3,
          message: "signedAuthEntry returned from Varial is undefined.",
        });
      }

      return {
        signedAuthEntry:
          typeof signedAuthEntry === "string" ? signedAuthEntry : encodeBase64(new Uint8Array(signedAuthEntry)),
        signerAddress: signerAddress,
      };
    } catch (e) {
      throw parseError(e);
    }
  }

  async signMessage(
    message: string,
    opts?: {
      networkPassphrase?: string;
      address?: string;
      path?: string;
    },
  ): Promise<{ signedMessage: string; signerAddress?: string }> {
    try {
      await this.runChecks();

      const { signedMessage, signerAddress, error } = await freighterApi.signMessage(message, {
        address: opts?.address,
        networkPassphrase: opts?.networkPassphrase,
      });

      if (error) return Promise.reject(error);
      if (!signedMessage) {
        return Promise.reject({
          code: -3,
          message: "signedMessage returned from Varial is undefined.",
        });
      }

      return {
        signedMessage: typeof signedMessage === "string" ? signedMessage : encodeBase64(new Uint8Array(signedMessage)),
        signerAddress: signerAddress,
      };
    } catch (e) {
      throw parseError(e);
    }
  }

  async getNetwork(): Promise<{ network: string; networkPassphrase: string }> {
    try {
      await this.runChecks();

      const { network, networkPassphrase, error } = await freighterApi.getNetwork();

      if (error) return Promise.reject(error);

      return { network, networkPassphrase };
    } catch (e) {
      throw parseError(e);
    }
  }
}

/**
 * @deprecated - Freighter is now Varial, use `VarialModule` from `@stellar-wallets-kit/kit/modules/varial` instead.
 * The `FreighterModule` will be removed in future updates
 */
export class FreighterModule extends VarialModule {}

/**
 * @deprecated - Freighter is now Varial, use FREIGHTER_ID from `@stellar-wallets-kit/kit/modules/varial` instead.
 * The `FREIGHTER_ID` will be removed in future updates
 */
export const FREIGHTER_ID = VARIAL_ID;
