import { type ModuleInterface, ModuleType, Networks } from "@stellar-wallets-kit/core";
import { parseError } from "@stellar-wallets-kit/core";

export const XBULL_V2_ID: string = "xBull_v2";

export interface Sep43Error {
  code: number;
  message: string;
  ext?: string[];
}
type Pending = { resolve: (v: any) => void; timer: number };

const DISCONNECTED_ERROR: Sep43Error = { code: -4, message: "The wallet connection was closed by the module." };

class PopupTransport {
  #popup: Window | null = null;
  #port: MessagePort | null = null;
  #pending = new Map<string, Pending>();
  #closeWatch: number | null = null;
  #handshake: Promise<MessagePort> | null = null;
  #cancelHandshake: ((error: Sep43Error) => void) | null = null;
  #wantHello = false; // set while a handshake is in progress
  #listeningForLoaded = false;
  #listenerWindow: (Window & typeof globalThis) | null = null;
  #disposalGeneration = 0;

  readonly #origin: string;

  constructor(origin: string) {
    this.#origin = origin;
    this.listenForLoaded();
  }

  private sendHello: (() => void) | null = null;

  private readonly onWindowMessage = (event: MessageEvent): void => {
    if (event.origin !== this.#origin || event.source !== this.#popup) return;
    if (event.data?.type === "xbullv2:loaded" && this.#wantHello) this.sendHello?.();
  };

  private listenForLoaded(): void {
    const win = globalThis.window;
    if (this.#listenerWindow && this.#listenerWindow !== win) this.stopListeningForLoaded();
    if (this.#listeningForLoaded || typeof win?.addEventListener !== "function") return;
    win.addEventListener("message", this.onWindowMessage);
    this.#listenerWindow = win;
    this.#listeningForLoaded = true;
  }

  private stopListeningForLoaded(): void {
    const win = this.#listenerWindow;
    if (this.#listeningForLoaded && typeof win?.removeEventListener === "function") {
      win.removeEventListener("message", this.onWindowMessage);
    }
    this.#listenerWindow = null;
    this.#listeningForLoaded = false;
  }

  async request<T>(method: string, params: unknown): Promise<T | { error: Sep43Error }> {
    if (typeof globalThis.window?.open !== "function" || typeof globalThis.MessageChannel !== "function") {
      return { error: { code: -3, message: "xBull V2 requires a browser environment." } };
    }

    this.listenForLoaded();
    const disposalGeneration = this.#disposalGeneration;

    let port: MessagePort;
    try {
      port = await this.ensureChannel();
    } catch (error) {
      return { error: error as Sep43Error };
    }
    if (disposalGeneration !== this.#disposalGeneration) return { error: DISCONNECTED_ERROR };

    const id = crypto.randomUUID();
    return new Promise((resolve) => {
      const timer = window.setTimeout(
        () => this.settle(id, { error: { code: -1, message: "The wallet did not respond in time." } }),
        5 * 60_000,
      );
      this.#pending.set(id, { resolve, timer });
      try {
        port.postMessage({ jsonrpc: "2.0", id, method, params });
      } catch {
        this.settle(id, { error: { code: -1, message: "The wallet connection could not send the request." } });
      }
    });
  }

  private ensureChannel(): Promise<MessagePort> {
    if (this.#popup && this.#popup.closed) {
      // The popup from a previous session was closed. Settle anything still
      // pending on it and drop the dead channel before reopening.
      this.teardown({ code: -4, message: "The user closed the wallet window." });
    }

    if (this.#port && this.#popup) {
      this.#popup.focus();
      return Promise.resolve(this.#port);
    }

    // Concurrent callers share a single handshake so we never open two popups
    // or race two channels against each other.
    this.#handshake ??= this.openChannel();
    return this.#handshake;
  }

  private openChannel(): Promise<MessagePort> {
    // Recovery teardown may have removed this listener after request() attached it.
    this.listenForLoaded();
    // Must be called synchronously inside a user gesture or this returns null.
    const popup = window.open(this.#origin + "/wch", "xbull_v2_popup", "popup,width=420,height=680");
    if (!popup) {
      this.#handshake = null;
      this.stopListeningForLoaded();
      throw { code: -1, message: "The wallet popup was blocked. Click 'Open wallet' and try again." } as Sep43Error;
    }
    this.#popup = popup;

    return this.waitForReady(popup).then(
      (port) => {
        if (this.#popup !== popup) {
          port.close();
          throw DISCONNECTED_ERROR;
        }

        this.#handshake = null;
        this.#port = port;
        port.onmessage = (event) => {
          const message = event.data;
          if (message?.jsonrpc === "2.0" && typeof message.id === "string") this.settle(message.id, message);
        };

        if (this.#closeWatch !== null) clearInterval(this.#closeWatch);
        this.#closeWatch = window.setInterval(() => {
          if (!this.#popup?.closed) return;
          this.teardown({ code: -4, message: "The user closed the wallet window." });
        }, 500);

        return port;
      },
      (error) => {
        // The handshake failed: drop all session state (including any stale port
        // from a previous session) so the next request starts a fresh session
        // instead of posting into a dead channel. Only tear down if this popup is
        // still the current one - a newer session may have already replaced it.
        if (this.#popup === popup) {
          this.teardown({ code: -4, message: "The user closed the wallet window." });
        }
        throw error;
      },
    );
  }

  /**
   * The SDK speaks first. The popup cannot know our origin or hold a port until
   * we send one, so we post `xbullv2:hello` with a fresh MessageChannel every 100 ms.
   * Early hellos are lost (listener not registered yet); that's expected.
   * A transferred port can only be sent once, so each retry uses a new channel.
   * The first channel whose port1 receives `xbullv2:ready` becomes the session channel.
   */
  private waitForReady(popup: Window): Promise<MessagePort> {
    return new Promise((resolve, reject) => {
      let done = false;
      let intervalId = 0;
      let timeoutId = 0;
      const ports = new Set<MessagePort>();

      const cancel = (error: Sep43Error): void => finish(() => reject(error));
      const finish = (fn: () => void, keepPort?: MessagePort): void => {
        if (done) return;
        done = true;
        // Only clear shared state if it still belongs to this handshake - a
        // newer handshake may have already taken it over.
        if (this.sendHello === tick) {
          this.#wantHello = false;
          this.sendHello = null;
        }
        if (this.#cancelHandshake === cancel) this.#cancelHandshake = null;
        clearInterval(intervalId);
        clearTimeout(timeoutId);
        for (const port of ports) {
          if (port === keepPort) continue;
          port.onmessage = null;
          port.close();
        }
        ports.clear();
        fn();
      };

      const tick = (): void => {
        if (done) return;
        if (popup.closed) {
          finish(() => reject({ code: -4, message: "The user closed the wallet window." }));
          return;
        }
        const { port1, port2 } = new MessageChannel();
        ports.add(port1);
        port1.onmessage = (event) => {
          if (done || event.data?.type !== "xbullv2:ready") return;
          finish(() => resolve(port1), port1); // this channel won
        };
        popup.postMessage({ type: "xbullv2:hello", v: 1 }, this.#origin, [port2]);
      };

      this.#cancelHandshake = cancel;
      this.#wantHello = true;
      this.sendHello = tick;
      intervalId = window.setInterval(tick, 100);
      tick();
      if (!done) {
        timeoutId = window.setTimeout(
          () => finish(() => reject({ code: -1, message: "The wallet did not respond. Please try again." })),
          15_000,
        );
      }
    });
  }

  private settle(id: string, message: any): void {
    const pending = this.#pending.get(id);
    if (!pending) return;
    clearTimeout(pending.timer);
    this.#pending.delete(id);
    // SEP-43 returns errors inside the result object, not as rejections.
    pending.resolve(message.error ? { error: message.error } : message.result);
  }

  private teardown(error: Sep43Error, closePopup = false): void {
    const cancelHandshake = this.#cancelHandshake;
    this.#cancelHandshake = null;
    this.#handshake = null;

    if (this.#closeWatch !== null) clearInterval(this.#closeWatch);
    this.#closeWatch = null;

    if (this.#port) {
      this.#port.onmessage = null;
      this.#port.close();
    }
    this.#port = null;

    const popup = this.#popup;
    this.#popup = null;
    if (closePopup && popup && !popup.closed) {
      try {
        popup.close();
      } catch {
        // A cross-origin popup can reject close(); the transport is still disposed.
      }
    }

    this.#wantHello = false;
    this.sendHello = null;
    cancelHandshake?.(error);
    this.stopListeningForLoaded();

    for (const id of [...this.#pending.keys()]) this.settle(id, { error });
  }

  dispose(): void {
    this.#disposalGeneration += 1;
    this.teardown(DISCONNECTED_ERROR, true);
  }
}

export class xBullV2Module implements ModuleInterface {
  moduleType: ModuleType = ModuleType.HOT_WALLET;

  productId: string = XBULL_V2_ID;
  productName: string = "xBull V2";
  productUrl: string = "https://wallet.xbull.io";
  productIcon: string = "https://stellar.creit.tech/wallet-icons/xbull-v2.png";

  #transport: PopupTransport;

  constructor(params?: { origin?: string }) {
    this.#transport = new PopupTransport(params?.origin || "https://wallet.xbull.io");
  }

  async isAvailable(): Promise<boolean> {
    return typeof globalThis.window?.open === "function" && typeof globalThis.MessageChannel === "function";
  }

  async disconnect(): Promise<void> {
    this.#transport.dispose();
  }

  detach(): void {
    this.#transport.dispose();
  }

  async getAddress(): Promise<{ address: string }> {
    try {
      const result = await this.#transport.request<{ address: string }>("getAddress", {});
      if ("error" in result) {
        return Promise.reject(result.error);
      } else {
        return { address: result.address };
      }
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
      const result = await this.#transport.request<{
        signedTxXdr: string;
        signerAddress: string;
      }>("signTransaction", { xdr, opts });
      if ("error" in result) {
        return Promise.reject(result.error);
      } else {
        return result;
      }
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
  ): Promise<{ signedAuthEntry: string; signerAddress: string }> {
    try {
      const result = await this.#transport.request<{ signedAuthEntry: string; signerAddress: string }>(
        "signAuthEntry",
        { authEntry, opts },
      );
      if ("error" in result) {
        return Promise.reject(result.error);
      } else {
        return result;
      }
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
  ): Promise<{ signedMessage: string; signerAddress: string }> {
    try {
      const result = await this.#transport.request<{ signedMessage: string; signerAddress: string }>("signMessage", {
        message,
        opts,
      });
      if ("error" in result) {
        return Promise.reject(result.error);
      } else {
        return result;
      }
    } catch (e) {
      throw parseError(e);
    }
  }

  async getNetwork(): Promise<{ network: string; networkPassphrase: string }> {
    return { network: "Public", networkPassphrase: Networks.PUBLIC };
  }
}
