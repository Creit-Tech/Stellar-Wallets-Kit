import {
  SEP60_ANNOUNCE_PROVIDER,
  SEP60_REQUEST_PROVIDER,
  type Sep60ProviderListener,
  type StellarProvider,
  type StellarProviderDetail,
  type StellarProviderInfo,
} from "./types.js";

const PROVIDER_METHODS = ["getAddress", "signTransaction", "signAuthEntry", "signMessage", "getNetwork"] as const;
const DATA_IMAGE_URI = /^data:image\/[a-z0-9][a-z0-9!#$&^_.+-]*(?:;[^,]*)?,/i;

/** The subset of window used by discovery; an EventTarget can be injected in tests. */
export type Sep60EventTarget = Pick<EventTarget, "addEventListener" | "dispatchEvent">;

type PendingRequest = {
  timer: ReturnType<typeof setTimeout>;
  resolve: (providers: StellarProviderDetail[]) => void;
};

/**
 * Discovers SEP-60 providers in one browsing context.
 *
 * The announcement listener is attached immediately and deliberately remains
 * attached after {@link stop}; the inactive flag makes it inert instead.
 */
export class Sep60Discovery {
  readonly #target: Sep60EventTarget | null;
  readonly #providers = new Map<string, StellarProviderDetail>();
  readonly #subscribers = new Set<Sep60ProviderListener>();
  readonly #pendingRequests = new Set<PendingRequest>();
  #active = true;

  constructor(target?: Sep60EventTarget | null) {
    this.#target = target === undefined ? (typeof window === "undefined" ? null : window) : target;
    this.#target?.addEventListener(SEP60_ANNOUNCE_PROVIDER, this.#onAnnounce);
  }

  /** Returns a new array containing the frozen announcement snapshots. */
  getProviders(): StellarProviderDetail[] {
    return [...this.#providers.values()];
  }

  /**
   * Asks wallets to announce and resolves with all providers known at the end
   * of the settle period. Requests made after stop neither dispatch nor wait.
   */
  async requestProviders(settleMs = 500): Promise<StellarProviderDetail[]> {
    if (!this.#active || !this.#target) return [];

    // This is intentionally a plain Event, not a CustomEvent.
    this.#target.dispatchEvent(new Event(SEP60_REQUEST_PROVIDER));

    // A request listener or an announcement subscriber may have stopped this
    // instance synchronously while dispatchEvent was on the stack.
    if (!this.#active) return [];

    return new Promise<StellarProviderDetail[]>((resolve) => {
      const pending: PendingRequest = {
        timer: setTimeout(() => {
          this.#pendingRequests.delete(pending);
          resolve(this.getProviders());
        }, settleMs),
        resolve,
      };
      this.#pendingRequests.add(pending);
    });
  }

  /** Subscribes to future accepted announcements; existing providers are not replayed. */
  subscribe(listener: Sep60ProviderListener): () => void {
    if (!this.#active) return () => undefined;
    this.#subscribers.add(listener);
    return () => {
      this.#subscribers.delete(listener);
    };
  }

  /**
   * Stops this instance and settles outstanding requests without leaving timer
   * promises pending. The page-lifetime announcement listener is NOT removed.
   */
  stop(): void {
    if (!this.#active) return;
    this.#active = false;
    this.#providers.clear();
    this.#subscribers.clear();

    for (const pending of this.#pendingRequests) {
      clearTimeout(pending.timer);
      pending.resolve([]);
    }
    this.#pendingRequests.clear();
  }

  readonly #onAnnounce = (event: Event): void => {
    if (!this.#active) return;

    try {
      const detail = snapshotDetail((event as CustomEvent<unknown>).detail);
      if (!detail) return;

      const previous = this.#providers.get(detail.info.uuid);
      if (previous) {
        if (previous.provider !== detail.provider) {
          console.warn(`SEP-60 ignored a different provider reusing UUID ${detail.info.uuid}.`);
        }
        return;
      }

      this.#providers.set(detail.info.uuid, detail);
      for (const listener of [...this.#subscribers]) {
        if (!this.#active) break;
        if (!this.#subscribers.has(listener)) continue;
        try {
          listener(detail);
        } catch (error) {
          // One consumer must not prevent other consumers from seeing an
          // announcement or break unrelated window event listeners.
          console.error("SEP-60 provider subscriber failed.", error);
        }
      }
    } catch {
      // Events cross a trust boundary. Getters and proxies in malformed event
      // details must not break discovery or other window listeners.
    }
  };
}

function snapshotDetail(value: unknown): StellarProviderDetail | undefined {
  if (!isRecord(value) || !isRecord(value.info) || !isRecord(value.provider)) return undefined;

  const { uuid, name, icon, rdns, version } = value.info;
  if (!isNonEmptyString(uuid) || !isNonEmptyString(name) || !isNonEmptyString(icon) || !isNonEmptyString(rdns)) {
    return undefined;
  }
  if (version !== undefined && typeof version !== "string") return undefined;
  if (!DATA_IMAGE_URI.test(icon) || !isValidRdns(rdns)) return undefined;

  const provider = value.provider;
  if (!PROVIDER_METHODS.every((method) => typeof provider[method] === "function")) return undefined;

  const info: StellarProviderInfo = { uuid, name, icon, rdns };
  if (version !== undefined) info.version = version;

  return Object.freeze({
    info: Object.freeze(info),
    // Keep the exact reference announced by the wallet; do not wrap, clone, or
    // rediscover the provider later through mutable metadata or a global.
    provider: provider as unknown as StellarProvider,
  });
}

function isRecord(value: unknown): value is Record<PropertyKey, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/** A deliberately lightweight RFC 1034 syntax check; it performs no DNS lookup. */
function isValidRdns(value: string): boolean {
  if (value.length > 253) return false;
  return value
    .split(".")
    .every((label) => label.length > 0 && label.length <= 63 && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label));
}
