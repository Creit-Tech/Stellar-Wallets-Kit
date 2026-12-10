import { Transaction } from "@stellar/stellar-sdk";
import { transformTransaction } from "./trezor-transform.js";
import { decodeHex, encodeBase64 } from "../utils/encoding.js";
import { type ModuleContext, Networks } from "@stellar-wallets-kit/core";
import { type HardwareWalletModuleInterface, ModuleType } from "@stellar-wallets-kit/core";
import { parseError } from "@stellar-wallets-kit/core";
import { ensureVendorBuffer } from "../utils/browser-globals.js";

interface TrezorApi {
  init(params: Record<string, unknown>): Promise<void>;
  dispose(): void;
  stellarGetAddress(params: unknown): Promise<any>;
  stellarSignTransaction(params: unknown): Promise<any>;
}

async function loadTrezor(): Promise<TrezorApi> {
  const imported = await import("@trezor/connect-web");
  const candidate = imported.default as TrezorApi & { default?: TrezorApi };
  const trezor = typeof candidate?.init === "function" ? candidate : candidate?.default;
  if (!trezor || typeof trezor.init !== "function") {
    throw new Error("The Trezor Connect module does not expose a compatible default export.");
  }
  return trezor;
}

export const TREZOR_ID = "TREZOR";

/**
 * The module installs its vendor-required browser Buffer during lazy initialization.
 */
export class TrezorModule implements HardwareWalletModuleInterface {
  private context?: ModuleContext;
  private readonly params: ITrezorModuleParams;
  private trezor?: TrezorApi;
  private initialization?: Promise<void>;
  private generation = 0;
  private _isAvailable = false;

  attach(context: ModuleContext): void {
    this.context = context;
  }

  detach(): void {
    this.context = undefined;
    this.dispose();
  }

  moduleType: ModuleType = ModuleType.HW_WALLET;

  productId: string = TREZOR_ID;
  productName: string = "Trezor";
  productUrl: string = "https://www.trezor.com/";
  productIcon: string = "https://stellar.creit.tech/wallet-icons/trezor.png";

  constructor(params: ITrezorModuleParams) {
    if (!params) throw new Error("Trezor module requires some parameters to work.");
    this.params = params;
  }

  private async initialize(): Promise<void> {
    if (this._isAvailable && this.trezor) return;
    if (this.initialization) return this.initialization;

    const generation = this.generation;
    ensureVendorBuffer();
    const initialization = (async (): Promise<void> => {
      const trezor = await loadTrezor();
      if (generation !== this.generation) {
        this.disposeVendor(trezor);
        throw new Error("Trezor module was disposed during initialization.");
      }

      try {
        await trezor.init({
          manifest: {
            appName: this.params.appName,
            appUrl: this.params.appUrl,
            email: this.params.email,
          },
          debug: this.params.debug || false,
          lazyLoad: this.params.lazyLoad || false,
          coreMode: this.params.coreMode || "auto",
        });
      } catch (error) {
        this.disposeVendor(trezor);
        throw error;
      }

      if (generation !== this.generation) {
        this.disposeVendor(trezor);
        throw new Error("Trezor module was disposed during initialization.");
      }

      this.trezor = trezor;
      this._isAvailable = true;
    })();

    this.initialization = initialization;
    try {
      await initialization;
    } finally {
      if (this.initialization === initialization) this.initialization = undefined;
    }
  }

  private disposeVendor(trezor: TrezorApi): void {
    try {
      trezor.dispose();
    } catch {
      // Disposal is best effort and must not hide an initialization failure.
    }
  }

  /** Dispose vendor resources without revoking or changing any on-device state. */
  dispose(): void {
    this.generation += 1;
    // Keep a pending initializer tracked so a new call cannot start the Trezor
    // singleton again while the invalidated attempt is still settling.
    this._isAvailable = false;
    const trezor = this.trezor;
    this.trezor = undefined;
    if (trezor) trezor.dispose();
  }

  async disconnect(): Promise<void> {
    this.dispose();
  }

  async isAvailable(): Promise<boolean> {
    if (typeof window === "undefined") return false;

    try {
      await this.initialize();
      return true;
    } catch {
      return false;
    }
  }

  async runChecks(): Promise<void> {
    try {
      await this.initialize();
    } catch (error) {
      throw parseError(error);
    }
  }

  private async ready(): Promise<TrezorApi> {
    await this.runChecks();
    if (!this.trezor) throw parseError(new Error("Trezor connection has not been started yet."));
    return this.trezor;
  }

  async getAddress(opts?: { path?: string }): Promise<{ address: string }> {
    const trezor = await this.ready();

    try {
      let mnemonicPathValue: string | undefined = opts?.path || this.context?.getMnemonicPath();

      if (!mnemonicPathValue) {
        mnemonicPathValue = this.context?.getMnemonicPath();
      }

      if (!mnemonicPathValue) throw new Error("No mnemonic path has bee selected.");

      const result = await trezor.stellarGetAddress({
        path: mnemonicPathValue,
        showOnTrezor: false,
      });

      if (!result.success) {
        throw new Error(result.payload.error);
      }

      return { address: result.payload.address };
    } catch (e) {
      throw parseError(e);
    }
  }

  /**
   * This method is used by the Wallets Kit itself, if you're a dApp developer, most likely you don't need to use this method.
   * @param page - {Number}
   */
  async getAddresses(page: number = 0): Promise<{ publicKey: string; index: number }[]> {
    const trezor = await this.ready();
    const startIndex: number = page * 10;
    const bundle: { path: string; showOnTrezor: boolean }[] = new Array(10)
      .fill(undefined)
      .map((_, i): { path: string; showOnTrezor: boolean } => ({
        path: `m/44'/148'/${i + startIndex}'`,
        showOnTrezor: false,
      }));

    const result = await trezor.stellarGetAddress({ bundle });
    if (!result.success) {
      throw parseError(new Error(result.payload.error));
    }

    const results = result.payload.map(
      (item: { address: string }, i: number): { index: number; publicKey: string } => ({
        publicKey: item.address,
        index: i + startIndex,
      }),
    );

    this.context?.setHardwareWalletPaths(results);

    return results;
  }

  async signTransaction(
    xdr: string,
    opts?: {
      networkPassphrase?: string;
      address?: string;
      path?: string;
    },
  ): Promise<{ signedTxXdr: string; signerAddress?: string }> {
    const trezor = await this.ready();

    let mnemonicPathValue: string | undefined;
    let account: string;
    if (opts?.path) {
      mnemonicPathValue = opts.path;
      const result = await trezor.stellarGetAddress({ path: mnemonicPathValue, showOnTrezor: false });
      if (!result.success) {
        throw new Error(result.payload.error);
      }
      account = result.payload.address;
    } else if (opts?.address) {
      const paths: ReadonlyArray<{ publicKey: string; index: number }> = this.context?.getHardwareWalletPaths() ?? [];
      const target = paths.find((p) => p.publicKey === opts.address);
      if (!target) throw parseError(new Error("This address has not been loaded from this device"));
      mnemonicPathValue = `m/44'/148'/${target.index}'`;
      account = target.publicKey;
    } else {
      mnemonicPathValue = this.context?.getMnemonicPath();
      if (!mnemonicPathValue) {
        throw parseError(new Error("There is no path available, please call the `getAddress` method first."));
      }
      const result = await trezor.stellarGetAddress({ path: mnemonicPathValue, showOnTrezor: false });
      if (!result.success) {
        throw new Error(result.payload.error);
      }
      account = result.payload.address;
    }

    const network: string | undefined = opts?.networkPassphrase || this.context?.getNetwork() || Networks.PUBLIC;
    if (!network) throw parseError(new Error("You need to provide or set a network passphrase"));

    const tx: Transaction = new Transaction(xdr, network);
    const parsedTx = transformTransaction(mnemonicPathValue, tx);
    const result = await trezor.stellarSignTransaction(parsedTx);

    if (!result.success) {
      throw parseError(new Error(result.payload.error));
    }

    tx.addSignature(account, encodeBase64(decodeHex(result.payload.signature)));

    return {
      signedTxXdr: tx.toXdr(),
      signerAddress: account,
    };
  }

  async signAuthEntry(): Promise<{ signedAuthEntry: string; signerAddress?: string }> {
    throw {
      code: -3,
      message: 'Trezor Wallets do not support the "signAuthEntry" method',
    };
  }

  async signMessage(): Promise<{ signedMessage: string; signerAddress?: string }> {
    throw {
      code: -3,
      message: 'Trezor Wallets do not support the "signMessage" method',
    };
  }

  async getNetwork(): Promise<{ network: string; networkPassphrase: string }> {
    throw {
      code: -3,
      message: 'Trezor Wallets do not support the "getNetwork" method',
    };
  }
}

/**
 * These values are used to start the TrezorConnect library
 */
export interface ITrezorModuleParams {
  appUrl: string;
  appName: string;
  email: string;
  debug?: boolean;
  lazyLoad?: boolean;
  coreMode?: "auto" | "iframe" | "popup";
}
