import { type IOnChangeEvent, type ModuleContext, type ModuleInterface, ModuleType } from "@stellar-wallets-kit/core";
import type { MetaMaskCoreAdapter } from "./metamask-adapter.js";

export const METAMASK_ID = "metamask";

const METAMASK_ERROR = { GENERIC: -1, NOT_CONNECTED: -3 } as const;

type ChangeCallback = (event: IOnChangeEvent) => void;
type ChangeSubscription = {
  vendor: MetaMaskCoreAdapter;
  listener: (data: unknown) => void;
  active: boolean;
};

/**
 * Core-only lazy MetaMask module. Importing or registering it never creates a
 * browser transport; availability and wallet operations load the vendor only
 * when called in a browser.
 */
export class MetaMaskModule implements ModuleInterface {
  moduleType: ModuleType = ModuleType.HOT_WALLET;
  productId: string = METAMASK_ID;
  productName: string = "MetaMask";
  productUrl: string = "https://metamask.io";
  productIcon: string =
    "data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzAiIGhlaWdodD0iMzAiIHZpZXdCb3g9IjAgMCAzMCAzMCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48c3ZnIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgd2lkdGg9IjIzIiBoZWlnaHQ9IjIzIiB4PSIzLjUiIHk9IjMuNSIgdmlld0JveD0iMCAwIDE0MS41MSAxMzYuNDIiPjxwYXRoIGZpbGw9IiNGRjVDMTYiIGQ9Im0xMzIuMjQgMTMxLjc1LTMwLjQ4LTkuMDctMjIuOTkgMTMuNzQtMTYuMDMtLjAxLTIzLTEzLjc0LTMwLjQ3IDkuMDhMMCAxMDAuNDdsOS4yNy0zNC43M0wwIDM2LjQgOS4yNyAwbDQ3LjYgMjguNDRoMjcuNzZMMTMyLjI0IDBsOS4yNyAzNi4zOC05LjI3IDI5LjM2IDkuMjcgMzQuNzItOS4yNyAzMS4zWiIvPjxwYXRoIGZpbGw9IiNGRjVDMTYiIGQ9Im05LjI3IDAgNDcuNjEgMjguNDZMNTQuOTggNDggOS4yOSAwWm0zMC40NyAxMDAuNDggMjAuOTUgMTUuOTUtMjAuOTUgNi4yNHYtMjIuMlpNNTkuMDEgNzQuMSA1NSA0OCAyOS4yMiA2NS43NWgtLjAybC4wOCAxOC4yNyAxMC40NS05LjkyaDE5LjI5Wk0xMzIuMjUgMGwtNDcuNiAyOC40Nkw4Ni41MSA0OGw0NS43Mi00OFptLTMwLjQ3IDEwMC40OC0yMC45NCAxNS45NSAyMC45NCA2LjI0di0yMi4yWm0xMC41My0zNC43M0w4Ni41MyA0OCA4Mi41IDc0LjFoMTkuMjdsMTAuNDYgOS45LjA3LTE4LjI2WiIvPjxwYXRoIGZpbGw9IiNFMzQ4MDciIGQ9Im0zOS43MyAxMjIuNjctMzAuNDYgOS4wOEwwIDEwMC40OGgzOS43M3YyMi4yWk01OS4wMiA3NC4xbDUuODIgMzcuNzEtOC4wNy0yMC45Ny0yNy40OS02LjgyIDEwLjQ2LTkuOTJINTlabTQyLjc2IDQ4LjU5IDMwLjQ3IDkuMDcgOS4yNy0zMS4yN2gtMzkuNzR6TTgyLjUgNzQuMDlsLTUuODIgMzcuNzEgOC4wNi0yMC45NyAyNy41LTYuODItMTAuNDctOS45NnoiLz48cGF0aCBmaWxsPSIjRkY4RDVEIiBkPSJtMCAxMDAuNDcgOS4yNy0zNC43M0gyOS4ybC4wNyAxOC4yNyAyNy41IDYuODIgOC4wNiAyMC45Ny00LjE1IDQuNjItMjAuOTQtMTUuOTZIMFptMTQxLjUgMC05LjI2LTM0LjczaC0xOS45M2wtLjA3IDE4LjI3LTI3LjUgNi44Mi04LjA2IDIwLjk3IDQuMTUgNC42MiAyMC45NC0xNS45NmgzOS43NFpNODQuNjQgMjguNDRINTYuODhsLTEuODkgMTkuNTQgOS44NCA2My44aDExLjg1bDkuODUtNjMuOC0xLjktMTkuNTRaIi8+PHBhdGggZmlsbD0iIzY2MTgwMCIgZD0iTTkuMjcgMCAwIDM2LjM4bDkuMjcgMjkuMzZIMjkuMkw1NC45OCA0OHptNDMuOTggODEuNjdoLTkuMDNsLTQuOTIgNC44MSAxNy40NyA0LjMzLTMuNTItOS4xNVpNMTMyLjI0IDBsOS4yNyAzNi4zOC05LjI3IDI5LjM2aC0xOS45M0w4Ni41MyA0OHpNODguMjcgODEuNjdoOS4wNGw0LjkyIDQuODItMTcuNDkgNC4zNCAzLjUzLTkuMTdabS05LjUgNDIuMyAyLjA2LTcuNTQtNC4xNS00LjYySDY0LjgybC00LjE0IDQuNjIgMi4wNSA3LjU0Ii8+PHBhdGggZmlsbD0iI0MwQzRDRCIgZD0iTTc4Ljc3IDEyMy45N3YxMi40NUg2Mi43NHYtMTIuNDVoMTYuMDJaIi8+PHBhdGggZmlsbD0iI0U3RUJGNiIgZD0ibTM5Ljc0IDEyMi42NiAyMyAxMy43NnYtMTIuNDZsLTIuMDUtNy41NHptNjIuMDMgMC0yMyAxMy43NnYtMTIuNDZsMi4wNi03LjU0eiIvPjwvc3ZnPjwvc3ZnPg==";

  private context?: ModuleContext;
  private vendor?: MetaMaskCoreAdapter;
  private vendorPromise?: Promise<MetaMaskCoreAdapter>;
  private generation = 0;
  private readonly callbacks = new Set<ChangeCallback>();
  private readonly subscriptions = new Map<ChangeCallback, ChangeSubscription>();
  private readonly changeCleanups = new Map<ChangeCallback, () => void>();

  attach(context: ModuleContext): void {
    this.context = context;
  }

  detach(): void {
    this.context = undefined;
    void this.dispose().catch(() => {
      // Synchronous kit teardown cannot await the vendor transport.
    });
  }

  private async instance(): Promise<MetaMaskCoreAdapter> {
    if (this.vendor) return Promise.resolve(this.vendor);
    if (this.vendorPromise) return this.vendorPromise;
    if (typeof window === "undefined") {
      return Promise.reject({
        code: METAMASK_ERROR.NOT_CONNECTED,
        message: "MetaMask is only available in a browser environment.",
      });
    }

    const generation = this.generation;
    const creation = (async (): Promise<MetaMaskCoreAdapter> => {
      const { MetaMaskCoreAdapter: Adapter } = await import("./metamask-adapter.js");
      const vendor = new Adapter();
      if (generation !== this.generation) {
        await vendor.dispose();
        throw new Error("MetaMask module was disposed during initialization.");
      }
      this.vendor = vendor;
      for (const callback of this.callbacks) this.subscribe(callback, vendor);
      return vendor;
    })();

    this.vendorPromise = creation;
    try {
      return await creation;
    } finally {
      if (this.vendorPromise === creation) this.vendorPromise = undefined;
    }
  }

  async isAvailable(): Promise<boolean> {
    if (typeof window === "undefined") return false;
    try {
      const { isMetamaskInstalled } = await import("@metamask/multichain-api-client");
      return await isMetamaskInstalled({ timeout: 800 });
    } catch {
      return false;
    }
  }

  async getAddress(params?: { path?: string; skipRequestAccess?: boolean }): Promise<{ address: string }> {
    const vendor = await this.instance();
    const result = params?.skipRequestAccess === true ? await vendor.getAddress() : await vendor.requestAccess();
    if (result.error) throw result.error;
    return { address: result.address };
  }

  async signTransaction(
    xdr: string,
    opts?: { networkPassphrase?: string; address?: string; path?: string },
  ): Promise<{ signedTxXdr: string; signerAddress?: string }> {
    const vendor = await this.instance();
    const result = await vendor.signTransaction(xdr, opts);
    if (result.error) throw result.error;
    return { signedTxXdr: result.signedTxXdr, signerAddress: result.signerAddress };
  }

  async signAuthEntry(
    authEntry: string,
    opts?: { networkPassphrase?: string; address?: string; path?: string },
  ): Promise<{ signedAuthEntry: string; signerAddress?: string }> {
    const vendor = await this.instance();
    const result = await vendor.signAuthEntry(authEntry, opts);
    if (result.error) throw result.error;
    if (!result.signedAuthEntry) {
      throw {
        code: METAMASK_ERROR.NOT_CONNECTED,
        message: "MetaMask did not return a signed auth entry.",
      };
    }
    return { signedAuthEntry: result.signedAuthEntry, signerAddress: result.signerAddress };
  }

  async signMessage(
    message: string,
    opts?: { networkPassphrase?: string; address?: string; path?: string },
  ): Promise<{ signedMessage: string; signerAddress?: string }> {
    const vendor = await this.instance();
    const result = await vendor.signMessage(message, opts);
    if (result.error) throw result.error;
    return { signedMessage: result.signedMessage, signerAddress: result.signerAddress };
  }

  async getNetwork(): Promise<{ network: string; networkPassphrase: string }> {
    const vendor = await this.instance();
    const result = await vendor.getNetwork();
    if (result.error) throw result.error;
    return { network: result.network, networkPassphrase: result.networkPassphrase };
  }

  async disconnect(): Promise<void> {
    const vendor = await this.instance();
    const result = await vendor.disconnect();
    if (result.error) throw result.error;
  }

  onChange(callback: ChangeCallback): () => void {
    this.changeCleanups.get(callback)?.();
    this.callbacks.add(callback);

    let active = true;
    const cleanup = (): void => {
      if (!active) return;
      active = false;
      this.callbacks.delete(callback);
      const subscription = this.subscriptions.get(callback);
      if (subscription) {
        subscription.active = false;
        subscription.vendor.off("accountsChanged", subscription.listener);
        this.subscriptions.delete(callback);
      }
      if (this.changeCleanups.get(callback) === cleanup) this.changeCleanups.delete(callback);
    };

    this.changeCleanups.set(callback, cleanup);
    if (this.vendor) this.subscribe(callback, this.vendor);
    return cleanup;
  }

  private subscribe(callback: ChangeCallback, vendor: MetaMaskCoreAdapter): void {
    if (!this.callbacks.has(callback) || this.subscriptions.has(callback)) return;

    const subscription: ChangeSubscription = {
      vendor,
      active: true,
      listener: (data: unknown): void => {
        const address = typeof data === "string" ? data : "";
        void vendor
          .getNetwork()
          .then((result) => {
            if (!subscription.active) return;
            if (result.error) throw result.error;
            callback({ address, network: result.network, networkPassphrase: result.networkPassphrase });
          })
          .catch((error: unknown) => {
            if (!subscription.active) return;
            const value = error as { code?: unknown; message?: unknown };
            callback({
              address: "",
              network: "",
              networkPassphrase: "",
              error: {
                code: typeof value?.code === "number" ? value.code : METAMASK_ERROR.GENERIC,
                message: error instanceof Error ? error.message : String(value?.message ?? error),
              },
            });
          });
      },
    };

    this.subscriptions.set(callback, subscription);
    vendor.on("accountsChanged", subscription.listener);
  }

  /** Close the transport and listeners without revoking the user's session. */
  async dispose(): Promise<void> {
    const creation = this.vendorPromise;
    const vendor = this.vendor;

    this.generation += 1;
    this.vendor = undefined;
    this.vendorPromise = undefined;
    for (const cleanup of [...this.changeCleanups.values()]) cleanup();
    this.callbacks.clear();

    if (vendor) await vendor.dispose();
    if (creation) {
      try {
        await creation;
      } catch {
        // Failed/disposed initialization already released its partial transport.
      }
    }
  }
}
