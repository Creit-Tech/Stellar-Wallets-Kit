import { type ModuleInterface, ModuleType, Networks } from "@stellar-wallets-kit/core";

/**
 * Nido: a passkey smart account (a Soroban C-address contract) hosted at
 * `<base>`. The dApp never holds a key; every privileged action is a
 * popup round trip to a Nido page that posts its result back:
 *
 * - `getAddress` opens the apex `<base>/connect/` account picker.
 * - `signTransaction`, `signAndSubmitTransaction`, `signAuthEntry` and
 *   `signMessage` open `<c-address>.<base>/sign/`, where the passkey ceremony
 *   runs (the WebAuthn rpId is the account's own subdomain).
 *
 * The chosen C-address is cached in the dApp origin's `localStorage`; it is
 * an identifier, not a secret.
 */

export const NIDO_ID = "nido";

/**
 * `error.name` of the rejection a sign method throws when the user picks
 * "Use a different account" on the sign page. The ceremony is bound to one
 * account, so the dApp must reconnect, rebuild the request for the new
 * account and sign again.
 */
export const ACCOUNT_SWITCH_REQUESTED = "ACCOUNT_SWITCH_REQUESTED";

export class AccountSwitchRequestedError extends Error {
  constructor() {
    super("Nido: the user wants to sign with a different account. Reconnect to pick one, then retry.");
    this.name = ACCOUNT_SWITCH_REQUESTED;
  }
}

export interface NidoModuleParams {
  /**
   * The Nido deployment apex, e.g. `nido.fyi` or `https://nido.fyi`. A scheme
   * is kept when given (`http://nido.localhost:4321` for local development);
   * otherwise `https` is assumed.
   */
  base: string;
  /** Passphrase requested when the caller passes none. Defaults to testnet. */
  networkPassphrase?: string;
  /** The origin shown to the user and used as the postMessage target. Defaults to `window.location.origin`. */
  dappOrigin?: string;
  /** Where the wallet navigates back when it was not opened as a popup. Defaults to `window.location.href`. */
  returnUrl?: string;
  /** How long to wait for the Nido window before giving up. Defaults to five minutes. */
  popupTimeoutMs?: number;
}

/** What `signAuthEntry` returns, base64url-encoded JSON, decoded by {@link decodeNidoAuthEntry}. */
export type NidoAuthEntryEnvelope =
  | {
      /**
       * A passkey-only account: the WebAuthn assertion, hex-encoded. Build the
       * account's `AuthPayload` from it with exactly these `ruleIds` (one per
       * call the entry authorizes: the root first, then sub-calls depth
       * first), `revision` and `verifier`, or the account refuses it. Older
       * Nido builds omit the three.
       */
      type: "nido-webauthn-assertion";
      publicKey: string;
      authenticatorData: string;
      clientData: string;
      signature: string;
      ruleIds?: number[];
      /** The account's configuration revision, a decimal string. */
      revision?: string;
      /** The passkey's WebAuthn verifier contract. */
      verifier?: string;
    }
  | {
      /**
       * A hybrid account (passkey plus ML-DSA key): `authPayload` is the
       * base64 XDR of the finished `AuthPayload` ScVal, to be set as the
       * entry's `credentials.address.signature` as is.
       */
      type: "nido-auth-payload";
      v: 1;
      authPayload: string;
    };

export type NidoConnectResult =
  { status: "ok"; address: string } | { status: "cancelled" } | { status: "error"; error: string };

export type NidoSignResult =
  | { status: "signed"; result: string }
  /** The Nido relayer already submitted the transaction; `result` is its hash. */
  | { status: "submitted"; result: string }
  | { status: "cancelled" }
  | { status: "switch-account" }
  | { status: "error"; error: string };

export type NidoSignKind = "tx" | "message" | "authEntry";

const MESSAGE_SOURCE = "nido-wallet";
const ADDRESS_CACHE_KEY = "nido:wallet-kit:address";
const DEFAULT_POPUP_TIMEOUT_MS = 5 * 60 * 1000;
// Nido's page posts its result and closes itself straight away, so the dApp
// can see the window closed before the message event runs. Wait this long for
// it before treating the close as the user abandoning the request.
const CLOSED_GRACE_MS = 1000;
// A C-address is 56 base32 characters starting with C. The strict alphabet
// also keeps a forged address from smuggling anything into the hostname.
const CONTRACT_ID = /^C[A-Z2-7]{55}$/;

const NIDO_ICON =
  "data:image/svg+xml;base64," +
  btoa(
    '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"><rect width="120" height="120" rx="26" fill="#FFF8F0"/><circle cx="60" cy="60" r="34" fill="none" stroke="#F25C2A" stroke-width="6" stroke-dasharray="14 9" stroke-linecap="round"/><circle cx="60" cy="60" r="23" fill="none" stroke="#F5A623" stroke-width="6" stroke-dasharray="11 8" stroke-linecap="round"/><circle cx="60" cy="60" r="9" fill="#0E9AA8"/></svg>',
  );

export function isNidoContractId(value: string): boolean {
  return CONTRACT_ID.test(value);
}

function splitScheme(base: string): [string, string] {
  const match = base.match(/^([a-z]+):\/\/(.+?)\/*$/i);
  return match ? [match[1].toLowerCase(), match[2]] : ["https", base.replace(/\/+$/, "")];
}

/** The Nido apex origin, e.g. `https://nido.fyi`. */
export function nidoApexOrigin(base: string): string {
  const [scheme, host] = splitScheme(base);
  return `${scheme}://${host}`;
}

/**
 * The origin of one account's wallet: its lowercased C-address as a subdomain
 * of the apex. A pull-request preview base (`<N>.<apex>`) puts the account at
 * `<c-address>--<N>.<apex>` so the label stays under DNS's 63 characters.
 */
export function nidoAccountOrigin(base: string, account: string): string {
  if (!isNidoContractId(account)) throw new Error(`Nido: not a contract address: ${account}`);
  const [scheme, host] = splitScheme(base);
  const label = account.toLowerCase();
  const [first, ...rest] = host.split(".");
  const preview = rest.length > 0 ? first.match(/^(?:pr-)?(\d+)$/)?.[1] : undefined;
  const accountHost = preview ? `${label}--${preview}.${rest.join(".")}` : `${label}.${host}`;
  return `${scheme}://${accountHost}`;
}

/** The apex account picker. `previous` is highlighted, and auto-confirmed when it is the device's only account. */
export function nidoConnectUrl(p: { base: string; dappOrigin: string; returnUrl: string; previous?: string }): string {
  const url = new URL("/connect/", nidoApexOrigin(p.base));
  url.searchParams.set("dapp", p.dappOrigin);
  url.searchParams.set("return", p.returnUrl);
  if (p.previous) url.searchParams.set("previous", p.previous);
  return url.toString();
}

/** The per-account `/sign/` page for one request. */
export function nidoSignUrl(p: {
  base: string;
  account: string;
  kind: NidoSignKind;
  payload: string;
  networkPassphrase?: string;
  dappOrigin: string;
  returnUrl: string;
}): string {
  const url = new URL("/sign/", nidoAccountOrigin(p.base, p.account));
  url.searchParams.set("kind", p.kind);
  url.searchParams.set(p.kind === "tx" ? "xdr" : p.kind, p.payload);
  if (p.networkPassphrase && p.kind !== "message") url.searchParams.set("network", p.networkPassphrase);
  url.searchParams.set("dapp", p.dappOrigin);
  url.searchParams.set("return", p.returnUrl);
  return url.toString();
}

/** Reads the query string `/connect/` hands back; `null` when it carries no connect result. */
export function parseNidoConnectReturn(search: string): NidoConnectResult | null {
  const params = new URLSearchParams(search);
  const address = params.get("nido_address");
  if (address) {
    const upper = address.toUpperCase();
    if (!isNidoContractId(upper)) return { status: "error", error: `returned address is not a contract: ${address}` };
    return { status: "ok", address: upper };
  }
  const connect = params.get("nido_connect");
  if (connect === "cancelled") return { status: "cancelled" };
  if (connect === "error") return { status: "error", error: params.get("nido_error") ?? "unknown connect error" };
  return null;
}

/** Reads the query string `/sign/` hands back; `null` when it carries no sign result. */
export function parseNidoSignReturn(search: string): NidoSignResult | null {
  const params = new URLSearchParams(search);
  const signed = params.get("nido_signed");
  if (signed) return { status: "signed", result: signed };
  const submitted = params.get("nido_submitted");
  if (submitted) return { status: "submitted", result: submitted };
  const sign = params.get("nido_sign");
  if (sign === "cancelled") return { status: "cancelled" };
  if (sign === "switch-account") return { status: "switch-account" };
  if (sign === "error") return { status: "error", error: params.get("nido_error") ?? "unknown signing error" };
  return null;
}

/** Decodes the `signedAuthEntry` string Nido returns into its typed envelope. */
export function decodeNidoAuthEntry(signedAuthEntry: string): NidoAuthEntryEnvelope {
  const base64 = signedAuthEntry.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "="));
  const json = new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
  const envelope = JSON.parse(json) as Partial<Record<string, unknown>>;
  if (envelope.type === "nido-auth-payload") {
    if (envelope.v !== 1) throw new Error(`Nido: unsupported nido-auth-payload version ${String(envelope.v)}`);
    if (typeof envelope.authPayload !== "string") throw new Error("Nido: nido-auth-payload has no authPayload");
    return { type: "nido-auth-payload", v: 1, authPayload: envelope.authPayload };
  }
  if (envelope.type === "nido-webauthn-assertion") {
    const fields = ["publicKey", "authenticatorData", "clientData", "signature"] as const;
    for (const field of fields) {
      if (typeof envelope[field] !== "string") throw new Error(`Nido: assertion envelope has no ${field}`);
    }
    const { ruleIds, revision, verifier } = envelope;
    if (ruleIds !== undefined && !(Array.isArray(ruleIds) && ruleIds.every(Number.isInteger))) {
      throw new Error("Nido: assertion envelope has malformed ruleIds");
    }
    if (revision !== undefined && typeof revision !== "string")
      throw new Error("Nido: assertion revision is not a string");
    if (verifier !== undefined && typeof verifier !== "string")
      throw new Error("Nido: assertion verifier is not a string");
    return {
      type: "nido-webauthn-assertion",
      publicKey: envelope.publicKey as string,
      authenticatorData: envelope.authenticatorData as string,
      clientData: envelope.clientData as string,
      signature: envelope.signature as string,
      ...(ruleIds === undefined ? {} : { ruleIds: ruleIds as number[] }),
      ...(revision === undefined ? {} : { revision }),
      ...(verifier === undefined ? {} : { verifier }),
    };
  }
  throw new Error(`Nido: unknown auth entry envelope type ${String(envelope.type)}`);
}

function loadCachedAddress(): string | null {
  const value = globalThis.localStorage?.getItem(ADDRESS_CACHE_KEY) ?? null;
  return value && isNidoContractId(value) ? value : null;
}

function saveCachedAddress(address: string): void {
  globalThis.localStorage?.setItem(ADDRESS_CACHE_KEY, address);
}

function clearCachedAddress(): void {
  globalThis.localStorage?.removeItem(ADDRESS_CACHE_KEY);
}

/**
 * Opens `url` in a popup and resolves with the query string the Nido page
 * posts back. Only a message from `expectedOrigin` tagged `nido-wallet` is
 * accepted, so another window cannot forge a result.
 */
function openNidoPopup(url: string, expectedOrigin: string, timeoutMs: number): Promise<string> {
  if (typeof window === "undefined") return Promise.reject(new Error("Nido needs a browser window."));
  return new Promise((resolve, reject) => {
    const popup = window.open(url, "nido-wallet", "popup,width=460,height=720");
    if (!popup) {
      reject(new Error("Nido: the popup was blocked. Allow popups for this site and retry."));
      return;
    }

    const finish = (outcome: () => void): void => {
      window.removeEventListener("message", onMessage);
      clearInterval(closedPoll);
      clearTimeout(closedGrace);
      clearTimeout(deadline);
      outcome();
    };

    const onMessage = (event: MessageEvent): void => {
      if (event.origin !== expectedOrigin) return;
      const data = event.data as { source?: unknown; search?: unknown } | null;
      if (data?.source !== MESSAGE_SOURCE) return;
      finish(() => resolve(typeof data.search === "string" ? data.search : ""));
      popup.close();
    };

    window.addEventListener("message", onMessage);
    let closedGrace: ReturnType<typeof setTimeout> | undefined;
    const closedPoll = setInterval(() => {
      if (!popup.closed) return;
      clearInterval(closedPoll);
      closedGrace = setTimeout(
        () => finish(() => reject(new Error("Nido: the wallet window was closed before it finished."))),
        CLOSED_GRACE_MS,
      );
    }, 500);
    const deadline = setTimeout(() => {
      finish(() => reject(new Error("Nido: timed out waiting for the wallet.")));
      popup.close();
    }, timeoutMs);
  });
}

export class NidoModule implements ModuleInterface {
  moduleType: ModuleType = ModuleType.HOT_WALLET;
  productId: string = NIDO_ID;
  productName: string = "Nido";
  productUrl: string;
  productIcon: string = NIDO_ICON;

  private readonly base: string;
  private readonly networkPassphrase: string;
  private readonly params: NidoModuleParams;

  constructor(params: NidoModuleParams) {
    if (!params?.base) throw new Error('NidoModule requires a `base`, for example "https://nido.fyi".');
    this.params = params;
    this.base = params.base;
    this.networkPassphrase = params.networkPassphrase ?? Networks.TESTNET;
    this.productUrl = nidoApexOrigin(params.base);
  }

  /** Nido is a hosted wallet: available wherever there is a browser window to open it from. */
  async isAvailable(): Promise<boolean> {
    return typeof window !== "undefined";
  }

  async getNetwork(): Promise<{ network: string; networkPassphrase: string }> {
    const network =
      this.networkPassphrase === Networks.TESTNET
        ? "testnet"
        : this.networkPassphrase === Networks.PUBLIC
          ? "public"
          : "unknown";
    return { network, networkPassphrase: this.networkPassphrase };
  }

  /**
   * Opens the account picker on every call, so each connect can switch
   * account. `skipRequestAccess: true` reads the cached address instead and
   * throws when there is none.
   */
  async getAddress(params?: { path?: string; skipRequestAccess?: boolean }): Promise<{ address: string }> {
    const cached = loadCachedAddress();
    if (params?.skipRequestAccess) {
      if (cached) return { address: cached };
      throw new Error("Nido: no account connected yet.");
    }

    const url = nidoConnectUrl({
      base: this.base,
      dappOrigin: this.dappOrigin(),
      returnUrl: this.returnUrl(),
      previous: cached ?? undefined,
    });
    const search = await openNidoPopup(url, nidoApexOrigin(this.base), this.timeoutMs());
    const result = parseNidoConnectReturn(search);
    if (!result) throw new Error("Nido: the connect window returned no result.");
    if (result.status === "cancelled") throw new Error("Nido: account selection was cancelled.");
    if (result.status === "error") throw new Error(`Nido: ${result.error}`);

    saveCachedAddress(result.address);
    return { address: result.address };
  }

  /**
   * Opens `/sign/` for a Soroban transaction. For a dApp request the Nido
   * page submits it through its relayer and hands back the transaction hash:
   * the result then carries `submitted: true` and `hash`, and `signedTxXdr`
   * holds that hash too. Do not broadcast it again. A wallet that hands back
   * a signed XDR instead leaves submission to the dApp as usual.
   */
  async signTransaction(
    xdr: string,
    opts?: { networkPassphrase?: string; address?: string; path?: string },
  ): Promise<{ signedTxXdr: string; signerAddress?: string; submitted?: true; hash?: string }> {
    const account = await this.resolveAccount(opts?.address);
    const result = await this.sign(account, "tx", xdr, opts?.networkPassphrase);
    if (result.status === "submitted") {
      return { signedTxXdr: result.result, signerAddress: account, submitted: true, hash: result.result };
    }
    return { signedTxXdr: result.result, signerAddress: account };
  }

  /** Same `/sign/` round trip, for callers that expect the wallet to submit. */
  async signAndSubmitTransaction(
    xdr: string,
    opts?: { networkPassphrase?: string; address?: string },
  ): Promise<{ status: "success" | "pending"; hash: string }> {
    const account = await this.resolveAccount(opts?.address);
    const result = await this.sign(account, "tx", xdr, opts?.networkPassphrase);
    if (result.status !== "submitted") {
      throw new Error("Nido: the wallet signed the transaction without submitting it; use signTransaction instead.");
    }
    return { status: "success", hash: result.result };
  }

  /**
   * Signs a `HashIdPreimageSorobanAuthorization` (base64 XDR). The result is
   * a base64url JSON envelope; decode it with {@link decodeNidoAuthEntry}.
   */
  async signAuthEntry(
    authEntry: string,
    opts?: { networkPassphrase?: string; address?: string; path?: string },
  ): Promise<{ signedAuthEntry: string; signerAddress?: string }> {
    const account = await this.resolveAccount(opts?.address);
    const result = await this.sign(account, "authEntry", authEntry, opts?.networkPassphrase);
    return { signedAuthEntry: result.result, signerAddress: account };
  }

  async signMessage(
    message: string,
    opts?: { networkPassphrase?: string; address?: string; path?: string },
  ): Promise<{ signedMessage: string; signerAddress?: string }> {
    const account = await this.resolveAccount(opts?.address);
    const result = await this.sign(account, "message", message);
    return { signedMessage: result.result, signerAddress: account };
  }

  async disconnect(): Promise<void> {
    clearCachedAddress();
  }

  private dappOrigin(): string {
    return this.params.dappOrigin ?? window.location.origin;
  }

  private returnUrl(): string {
    return this.params.returnUrl ?? window.location.href;
  }

  private timeoutMs(): number {
    return this.params.popupTimeoutMs ?? DEFAULT_POPUP_TIMEOUT_MS;
  }

  private async resolveAccount(address?: string): Promise<string> {
    if (address) {
      if (!isNidoContractId(address)) throw new Error(`Nido: not a contract address: ${address}`);
      return address;
    }
    return loadCachedAddress() ?? (await this.getAddress()).address;
  }

  private async sign(
    account: string,
    kind: NidoSignKind,
    payload: string,
    networkPassphrase?: string,
  ): Promise<{ status: "signed" | "submitted"; result: string }> {
    const url = nidoSignUrl({
      base: this.base,
      account,
      kind,
      payload,
      networkPassphrase: networkPassphrase ?? this.networkPassphrase,
      dappOrigin: this.dappOrigin(),
      returnUrl: this.returnUrl(),
    });
    const search = await openNidoPopup(url, nidoAccountOrigin(this.base, account), this.timeoutMs());
    const result = parseNidoSignReturn(search);
    if (!result) throw new Error("Nido: the sign window returned no result.");
    if (result.status === "cancelled") throw new Error("Nido: signing was cancelled.");
    if (result.status === "switch-account") {
      clearCachedAddress();
      throw new AccountSwitchRequestedError();
    }
    if (result.status === "error") throw new Error(`Nido: ${result.error}`);
    return result;
  }
}
