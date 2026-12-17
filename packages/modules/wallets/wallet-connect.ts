import type { SessionTypes, SignClientTypes } from "@walletconnect/types";
import type { default as Client } from "@walletconnect/sign-client";
import type { AppKit, CreateAppKit } from "@reown/appkit/core";

import { type ModuleContext, type ModuleInterface, ModuleType, Networks } from "@stellar-wallets-kit/core";
import { parseError } from "@stellar-wallets-kit/core";
import { ensureVendorBuffer } from "../utils/browser-globals.js";

declare const window: Window &
  typeof globalThis & {
    stellar?: {
      provider: string;
      platform: string;
      version: string;
    };
  };

export const WALLET_CONNECT_ID = "wallet_connect";

interface WalletConnectResources {
  client: Client;
  modal: AppKit;
  onDisplayUri: (uri: string) => void;
  onSessionDelete: (event: { topic: string }) => void;
}

export class WalletConnectModule implements ModuleInterface {
  private context?: ModuleContext;
  private initialization?: Promise<void>;
  private resources?: WalletConnectResources;
  private generation = 0;

  attach(context: ModuleContext): void {
    this.context = context;
  }

  detach(): void {
    this.context = undefined;
    void this.dispose().catch(() => {
      // Disposal is best effort during synchronous kit teardown.
    });
  }

  moduleType: ModuleType = ModuleType.BRIDGE_WALLET;

  productIcon: string = "https://stellar.creit.tech/wallet-icons/walletconnect.png";
  productId: string = WALLET_CONNECT_ID;
  productName: string = "WalletConnect";
  productUrl: string = "https://walletconnect.com/";

  modal?: AppKit;
  signClient?: Client;

  initiated: boolean = false;

  constructor(public wcParams: TWalletConnectModuleParams) {
    if (!wcParams) throw new Error("The WalletConnect modules have required params.");
  }

  private async initialize(): Promise<void> {
    if (typeof window === "undefined") throw new Error("WalletConnect requires a browser environment.");
    if (this.initiated && this.resources) return;
    if (this.initialization) return this.initialization;

    const generation = this.generation;
    ensureVendorBuffer();
    const initialization = this.createResources(generation);
    this.initialization = initialization;
    try {
      await initialization;
    } finally {
      if (this.initialization === initialization) this.initialization = undefined;
    }
  }

  private async createResources(generation: number): Promise<void> {
    let client: Client | undefined;
    let modal: AppKit | undefined;
    let onDisplayUri: ((uri: string) => void) | undefined;
    let onSessionDelete: ((event: { topic: string }) => void) | undefined;

    try {
      const [signClientModule, appKitCore, appKitNetworks] = await Promise.all([
        import("@walletconnect/sign-client"),
        import("@reown/appkit/core"),
        import("@reown/appkit/networks"),
      ]);
      if (generation !== this.generation) throw new Error("WalletConnect module was disposed during initialization.");

      client = await signClientModule.SignClient.init({
        projectId: this.wcParams.projectId,
        metadata: this.wcParams.metadata,
        ...(this.wcParams.signClientOptions || {}),
      });

      if (generation !== this.generation) throw new Error("WalletConnect module was disposed during initialization.");

      modal = appKitCore.createAppKit({
        projectId: this.wcParams.projectId,
        manualWCControl: true,
        enableReconnect: true,
        // We use "as any" here because the AppKit types are not correct after the package got updated
        networks: [appKitNetworks.mainnet as any],
        featuredWalletIds: [
          "997a355c8f682468706a76cff1b004a7115f505fb962dac54b6e9b442dd1c380", // Varial (formerly Freighter)
          "76a3d548a08cf402f5c7d021f24fd2881d767084b387a5325df88bc3d4b6f21b", // Lobstr
          "9c78aee7d8a771255942334d06d2cbab89e2178ee49fee4ea3b6c78032fcac76", // Scopuly
        ],
        ...(this.wcParams.appKitOptions || {}),
      });

      onDisplayUri = (uri: string): void => {
        void modal?.open({ uri }).catch(() => {
          // The URI remains available through the explicit getAddress() open call.
        });
      };
      onSessionDelete = (event: { topic: string }): void => {
        void this.handleSessionDelete(event.topic).catch(() => {
          // A remote session is already gone; local cleanup must not become an unhandled rejection.
        });
      };

      client.on("display_uri" as any, onDisplayUri);
      client.on("session_delete", onSessionDelete as any);

      const resources: WalletConnectResources = {
        client,
        modal,
        onDisplayUri,
        onSessionDelete,
      };

      if (generation !== this.generation) {
        throw new Error("WalletConnect module was disposed during initialization.");
      }

      this.resources = resources;
      this.signClient = client;
      this.modal = modal;
      this.initiated = true;
    } catch (error) {
      if (client && onDisplayUri && onSessionDelete) {
        await this.disposeResources({ client, modal: modal as AppKit, onDisplayUri, onSessionDelete });
      } else if (client) {
        await this.disposeClient(client);
      }
      throw error;
    }
  }

  private async handleSessionDelete(topic: string): Promise<void> {
    const remainingSessionPaths = (this.context?.getWcSessionPaths() ?? []).filter(
      (path): boolean => path.topic !== topic,
    );
    this.context?.setWcSessionPaths(remainingSessionPaths);

    if (remainingSessionPaths.length === 0) {
      // Remote session deletion is already complete at WalletConnect, so only
      // the owning kit needs to be disconnected here.
      await this.context?.disconnect();
    }
  }

  private async disposeClient(client: Client): Promise<void> {
    const cleanups: Array<Promise<unknown>> = [];
    try {
      const core = client.core as unknown as {
        relayer?: { transportClose?: () => Promise<void>; subscriber?: { stop?: () => Promise<void> } };
        heartbeat?: { stop?: () => void | Promise<void> };
      };
      if (core.relayer?.transportClose) cleanups.push(core.relayer.transportClose());
      if (core.relayer?.subscriber?.stop) cleanups.push(core.relayer.subscriber.stop());
      if (core.heartbeat?.stop) cleanups.push(Promise.resolve(core.heartbeat.stop()));
    } catch {
      // A partially initialized client may not have all controllers yet.
    }
    await Promise.allSettled(cleanups);
  }

  private async disposeResources(resources: WalletConnectResources): Promise<void> {
    resources.client.off("display_uri" as any, resources.onDisplayUri);
    resources.client.off("session_delete", resources.onSessionDelete as any);
    await Promise.allSettled([resources.modal?.close() ?? Promise.resolve(), this.disposeClient(resources.client)]);
  }

  /** Stop clients/listeners without revoking WalletConnect sessions. */
  async dispose(): Promise<void> {
    const resources = this.resources;

    this.generation += 1;
    this.initialization = undefined;
    this.resources = undefined;
    this.signClient = undefined;
    this.modal = undefined;
    this.initiated = false;

    if (resources) await this.disposeResources(resources);
    // Pending initialization is invalidated by the generation check above and
    // cleans its own late resources. Never await a vendor initializer that may
    // remain pending forever during module disposal.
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

  async isPlatformWrapper(): Promise<boolean> {
    if (typeof window === "undefined") return false;

    const options: Array<{ provider: string; platform: string }> = [
      {
        provider: "freighter",
        platform: "mobile",
      },
      {
        provider: "varial",
        platform: "mobile",
      },
    ];

    return !!options.find(({ provider, platform }): boolean => {
      return window.stellar?.provider === provider && window.stellar?.platform === platform;
    });
  }

  async runChecks(): Promise<void> {
    try {
      await this.initialize();
    } catch (error) {
      throw parseError(error);
    }
  }

  async getAddress(): Promise<{ address: string }> {
    await this.runChecks();
    const generation = this.generation;
    const client = this.signClient;
    const modal = this.modal;
    if (!client || !modal) throw parseError(new Error("WalletConnect modules has not been started yet."));

    const network = this.context?.getNetwork() ?? Networks.PUBLIC;
    if (network !== Networks.PUBLIC && network !== Networks.TESTNET) {
      throw parseError(new Error(`Network ${network} is not supported by WalletConnect.`));
    }

    const { uri, approval } = await client.connect({
      requiredNamespaces: {
        stellar: {
          methods: [WalletConnectAllowedMethods.SIGN],
          chains: this.wcParams.allowedChains || [WalletConnectTargetChain.PUBLIC],
          events: [],
        },
      },
      optionalNamespaces: {
        stellar: {
          methods: [
            WalletConnectAllowedMethods.SIGN_AND_SUBMIT,
            WalletConnectAllowedMethods.SIGN_AUTH_ENTRY,
            WalletConnectAllowedMethods.SIGN_MESSAGE,
          ],
          chains: this.wcParams.allowedChains || [WalletConnectTargetChain.PUBLIC],
          events: [],
        },
      },
    });

    if (uri) {
      await modal.open({ uri });
    }

    try {
      const session: SessionTypes.Struct = await approval();
      if (generation !== this.generation) throw new Error("WalletConnect module was disposed during connection.");
      const accounts: string[] = session.namespaces.stellar.accounts.map((account: string) => account.split(":")[2]);
      this.context?.setWcSessionPaths([
        ...(this.context?.getWcSessionPaths() ?? []),
        ...accounts.map((publicKey: string) => ({ publicKey, topic: session.topic })),
      ]);

      await modal.close();
      return { address: accounts[0] };
    } catch (e) {
      await modal.close().catch(() => {
        // Preserve the original connection error.
      });
      throw e;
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
    await this.runChecks();
    const { topic } = await this.#getTargetSession(opts);

    const { signedXDR } = await this.signClient!.request<{ signedXDR: string }>({
      topic,
      chainId:
        opts?.networkPassphrase === Networks.PUBLIC
          ? WalletConnectTargetChain.PUBLIC
          : WalletConnectTargetChain.TESTNET,
      request: {
        method: WalletConnectAllowedMethods.SIGN,
        params: { xdr },
      },
    });

    return { signedTxXdr: signedXDR };
  }

  async signAndSubmitTransaction(
    xdr: string,
    opts?: {
      networkPassphrase?: string;
      address?: string;
    },
  ): Promise<{ status: "success" | "pending" }> {
    await this.runChecks();
    const { topic } = await this.#getTargetSession(opts);

    const result = await this.signClient!.request<{ status: string }>({
      topic,
      chainId:
        opts?.networkPassphrase === Networks.PUBLIC
          ? WalletConnectTargetChain.PUBLIC
          : WalletConnectTargetChain.TESTNET,
      request: {
        method: WalletConnectAllowedMethods.SIGN_AND_SUBMIT,
        params: { xdr },
      },
    });

    if (result.status !== "success" && result.status !== "pending") {
      throw parseError(new Error(`Unexpected status from wallet: ${result.status}`));
    }

    return { status: result.status as "success" | "pending" };
  }

  async signAuthEntry(
    authEntry: string,
    opts?: { networkPassphrase?: string; address?: string },
  ): Promise<{ signedAuthEntry: string; signerAddress?: string }> {
    await this.runChecks();
    const { topic } = await this.#getTargetSession(opts);

    const { signedAuthEntry, signerAddress } = await this.signClient!.request<{
      signedAuthEntry: string;
      signerAddress?: string;
    }>({
      topic,
      chainId:
        opts?.networkPassphrase === Networks.PUBLIC
          ? WalletConnectTargetChain.PUBLIC
          : WalletConnectTargetChain.TESTNET,
      request: {
        method: WalletConnectAllowedMethods.SIGN_AUTH_ENTRY,
        params: { entryXdr: authEntry },
      },
    });

    return { signedAuthEntry, signerAddress };
  }

  async signMessage(
    message: string,
    opts?: {
      networkPassphrase?: string;
      address?: string;
    },
  ): Promise<{ signedMessage: string; signerAddress?: string }> {
    await this.runChecks();
    const { topic } = await this.#getTargetSession(opts);

    const { signature, signerAddress } = await this.signClient!.request<{ signature: string; signerAddress?: string }>({
      topic,
      chainId:
        opts?.networkPassphrase === Networks.PUBLIC
          ? WalletConnectTargetChain.PUBLIC
          : WalletConnectTargetChain.TESTNET,
      request: {
        method: WalletConnectAllowedMethods.SIGN_MESSAGE,
        params: { message },
      },
    });

    return { signedMessage: signature, signerAddress };
  }

  async disconnect(): Promise<void> {
    await this.runChecks();
    const sessions: SessionTypes.Struct[] = await this.getSessions();
    // The kit clears its own session state once this returns, so the sessions
    // are ended without going through closeSession, which would disconnect the
    // kit again and wait on this very call.
    for (const session of sessions) {
      await this.endSession(session.topic);
    }
  }

  async getSessions(): Promise<SessionTypes.Struct[]> {
    await this.runChecks();
    if (!this.signClient) throw new Error("WalletConnect is not running yet");
    return this.signClient.session.values;
  }

  async closeSession(topic: string, reason?: string): Promise<void> {
    if (!this.signClient) {
      throw new Error("WalletConnect is not running yet");
    }

    // End the session first: when it is the last one, handleSessionDelete
    // disconnects the kit, which must not find it still open.
    await this.endSession(topic, reason);
    await this.handleSessionDelete(topic);
  }

  private async endSession(topic: string, reason?: string): Promise<void> {
    if (!this.signClient) {
      throw new Error("WalletConnect is not running yet");
    }

    await this.signClient.disconnect({
      topic,
      reason: {
        message: reason || "Session closed",
        code: -1,
      },
    });
  }

  async getNetwork(): Promise<{ network: string; networkPassphrase: string }> {
    throw {
      code: -3,
      message: 'WalletConnect does not support the "getNetwork" function',
    };
  }

  // -- Utils

  async #getTargetSession(opts?: { networkPassphrase?: string; address?: string }) {
    const paths = this.context?.getWcSessionPaths() ?? [];
    const targetSession = paths.find((path) => {
      return (opts?.address || this.context?.getActiveAddress()) === path.publicKey;
    });

    if (!targetSession) {
      throw parseError(new Error("No WalletConnect session found or it expired for the selected address."));
    }

    return targetSession;
  }
}

export type TWalletConnectModuleParams = {
  projectId: string;
  metadata: Required<CreateAppKit>["metadata"];
  allowedChains?: WalletConnectTargetChain[];
  signClientOptions?: SignClientTypes.Options;
  appKitOptions?: CreateAppKit;
};

export enum WalletConnectTargetChain {
  PUBLIC = "stellar:pubnet",
  TESTNET = "stellar:testnet",
}

/**
 * Wallet connect documentation points out both sign and sign and submit, but following Freighter's features (https://github.com/stellar/freighter-mobile/issues/815) there are more namespaces included
 * SIGN returns the signed XDR, while SIGN_AND_SUBMIT sends the transaction to the network (useful for multisig).
 */
export enum WalletConnectAllowedMethods {
  SIGN = "stellar_signXDR",
  SIGN_AND_SUBMIT = "stellar_signAndSubmitXDR",
  SIGN_MESSAGE = "stellar_signMessage",
  SIGN_AUTH_ENTRY = "stellar_signAuthEntry",
}
