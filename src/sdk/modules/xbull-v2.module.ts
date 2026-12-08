import { type ModuleInterface, ModuleType, Networks } from "../../types/mod.ts";
import { parseError } from "../utils.ts";

export const XBULL_V2_ID: string = "xBull_v2";

export interface Sep43Error {
  code: number;
  message: string;
  ext?: string[];
}
type Pending = { resolve: (v: any) => void; timer: number };

class PopupTransport {
  #popup: Window | null = null;
  #port: MessagePort | null = null;
  #pending = new Map<string, Pending>();
  #closeWatch: number | null = null;
  #handshake: Promise<MessagePort> | null = null;
  #wantHello = false; // set while a handshake is in progress

  readonly #origin: string;

  constructor(origin: string) {
    this.#origin = origin;

    globalThis.window?.addEventListener("message", (e) => {
      if (e.origin !== this.#origin || e.source !== this.#popup) return;
      if (e.data?.type === "xbullv2:loaded" && this.#wantHello && this.sendHello) this.sendHello();
    });
  }

  private sendHello: (() => void) | null = null;

  async request<T>(method: string, params: unknown): Promise<T | { error: Sep43Error }> {
    let port: MessagePort;
    try {
      port = await this.ensureChannel();
    } catch (error) {
      return { error: error as Sep43Error };
    }

    const id = crypto.randomUUID();
    return new Promise((resolve) => {
      const timer = window.setTimeout(
        () => this.settle(id, { error: { code: -1, message: "The wallet did not respond in time." } }),
        5 * 60_000,
      );
      this.#pending.set(id, { resolve, timer });
      port.postMessage({ jsonrpc: "2.0", id, method, params });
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
    // Must be called synchronously inside a user gesture or this returns null.
    const popup = window.open(this.#origin + "/wch", "xbull_v2_popup", "popup,width=420,height=680");
    if (!popup) {
      this.#handshake = null;
      throw { code: -1, message: "The wallet popup was blocked. Click 'Open wallet' and try again." } as Sep43Error;
    }
    this.#popup = popup;

    return this.waitForReady(popup).then((port) => {
      this.#port = port;
      port.onmessage = (e) => {
        const m = e.data;
        if (m?.jsonrpc === "2.0" && typeof m.id === "string") this.settle(m.id, m);
      };

      if (this.#closeWatch) clearInterval(this.#closeWatch);
      this.#closeWatch = window.setInterval(() => {
        if (!this.#popup?.closed) return;
        this.teardown({ code: -4, message: "The user closed the wallet window." });
      }, 500);

      return port;
    }, (error) => {
      // The handshake failed: drop all session state (including any stale port
      // from a previous session) so the next request starts a fresh session
      // instead of posting into a dead channel. Only tear down if this popup is
      // still the current one — a newer session may have already replaced it.
      if (this.#popup === popup) {
        this.teardown({ code: -4, message: "The user closed the wallet window." });
      }
      throw error;
    });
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
      let iv = 0;
      let timeout = 0;

      const finish = (fn: () => void) => {
        if (done) return;
        done = true;
        // Only clear the shared hello state if it still belongs to this
        // handshake — a newer handshake may have already taken it over.
        if (this.sendHello === tick) {
          this.#wantHello = false;
          this.sendHello = null;
        }
        clearInterval(iv);
        clearTimeout(timeout);
        fn();
      };

      const tick = () => {
        if (done) return;
        if (popup.closed) {
          finish(() => reject({ code: -4, message: "The user closed the wallet window." }));
          return;
        }
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = (e) => {
          if (done || e.data?.type !== "xbullv2:ready") return;
          finish(() => resolve(port1)); // this channel won
        };
        popup.postMessage({ type: "xbullv2:hello", v: 1 }, this.#origin, [port2]);
      };

      this.#wantHello = true;
      this.sendHello = tick;
      iv = window.setInterval(tick, 100);
      tick();
      timeout = window.setTimeout(
        () => finish(() => reject({ code: -1, message: "The wallet did not respond. Please try again." })),
        15_000,
      );
    });
  }

  private settle(id: string, m: any) {
    const p = this.#pending.get(id);
    if (!p) return;
    clearTimeout(p.timer);
    this.#pending.delete(id);
    // SEP-43 returns errors inside the result object, not as rejections.
    p.resolve(m.error ? { error: m.error } : m.result);
  }

  private teardown(error: Sep43Error) {
    if (this.#closeWatch) clearInterval(this.#closeWatch);
    this.#closeWatch = null;
    this.#handshake = null;
    this.#port?.close();
    this.#port = null;
    this.#popup = null;
    for (const id of [...this.#pending.keys()]) this.settle(id, { error });
  }
}

export class xBullV2Module implements ModuleInterface {
  moduleType: ModuleType = ModuleType.HOT_WALLET;

  productId: string = XBULL_V2_ID;
  productName: string = "xBull V2";
  productUrl: string = "https://wallet.xbull.io";
  productIcon: string = "https://stellar.creit.tech/wallet-icons/xbull-v2.png";

  #transport: PopupTransport;

  constructor(params?: {
    origin?: string;
  }) {
    this.#transport = new PopupTransport(params?.origin || "https://wallet.xbull.io");
  }

  async isAvailable(): Promise<boolean> {
    return true;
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
      const result = await this.#transport.request<{ signedMessage: string; signerAddress: string }>(
        "signMessage",
        { message, opts },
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

  async getNetwork(): Promise<{ network: string; networkPassphrase: string }> {
    return { network: "Public", networkPassphrase: Networks.PUBLIC };
  }
}
