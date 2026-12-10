import { getDefaultTransport, type Transport } from "@metamask/multichain-api-client";
import { Networks } from "@stellar-wallets-kit/core";

export const METAMASK_SCOPE = "stellar:pubnet";
export const METAMASK_SIGNING_METHODS = ["signMessage", "signTransaction", "signAuthEntry"] as const;

export enum MetaMaskAdapterErrorCode {
  GENERIC = -1,
  NOT_CONNECTED = -3,
  UNSUPPORTED_NETWORK = -4,
}

export interface MetaMaskAdapterError {
  code: number;
  message: string;
}

interface MetaMaskSession {
  sessionScopes: Record<string, { methods: string[]; notifications: string[]; accounts?: string[] }>;
}

interface JsonRpcResponse<T> {
  result: T;
  error?: { code: number; message: string; stack?: string };
}

/** A lazy multichain client that never starts a fire-and-forget connection. */
class LazyMetaMaskClient {
  private connection?: Promise<void>;
  private initialization?: Promise<void>;

  constructor(private readonly transport: Transport) {}

  private async connected(): Promise<void> {
    if (this.transport.isConnected()) return;
    if (!this.connection) {
      const connection = this.transport.connect();
      this.connection = connection;
      // A call site always awaits this promise. Resetting on failure also makes
      // a later request capable of retrying a failed transport connection.
      void connection.catch(() => {
        if (this.connection === connection) this.connection = undefined;
      });
    }
    await this.connection;
  }

  private async request<T>(method: string, params?: unknown, timeout?: number): Promise<T> {
    const response = (
      timeout === undefined
        ? await this.transport.request({ method, params })
        : await this.transport.request({ method, params }, { timeout })
    ) as JsonRpcResponse<T>;
    if (response.error) throw response.error;
    return response.result;
  }

  private async initialized(): Promise<void> {
    if (!this.initialization) {
      const initialization = (async (): Promise<void> => {
        await this.connected();
        await this.request("wallet_getSession", undefined, this.transport.warmupTimeout ?? 1000);
      })();
      this.initialization = initialization;
      void initialization.catch(() => {
        if (this.initialization === initialization) this.initialization = undefined;
      });
    }
    await this.initialization;
  }

  async getSession(): Promise<MetaMaskSession | undefined> {
    await this.initialized();
    return this.request("wallet_getSession");
  }

  async createSession(params: {
    optionalScopes: Record<string, { accounts: string[]; methods: string[]; notifications: string[] }>;
  }): Promise<MetaMaskSession> {
    await this.initialized();
    return this.request("wallet_createSession", params);
  }

  async revokeSession(params: { scopes: string[] }): Promise<void> {
    await this.initialized();
    this.initialization = undefined;
    this.connection = undefined;
    await this.request("wallet_revokeSession", params);
    await this.transport.disconnect();
  }

  async invokeMethod<T>(params: { scope: string; request: { method: string; params: unknown } }): Promise<T> {
    await this.initialized();
    return this.request("wallet_invokeMethod", params);
  }

  onNotification(callback: (data: unknown) => void): () => void {
    return this.transport.onNotification(callback);
  }

  async dispose(): Promise<void> {
    this.initialization = undefined;
    this.connection = undefined;
    if (this.transport.isConnected()) await this.transport.disconnect();
  }
}

/**
 * Core-only MetaMask/SEP-43 adapter. This deliberately lives in the modules
 * package instead of importing `@metamask/connect-stellar`: that package's
 * public entry point re-exports a module implemented against the default kit.
 */
export class MetaMaskCoreAdapter {
  private address: string | null = null;
  private scope?: string;
  private connected = false;
  private readonly client: LazyMetaMaskClient;
  private removeSessionChangedListener?: () => void;
  private readonly listeners = new Map<string, Set<(data: unknown) => void>>();
  private readonly restorePromise: Promise<void>;
  private disposed = false;

  constructor() {
    const transport = getDefaultTransport();
    this.client = new LazyMetaMaskClient(transport);
    this.startSessionListener();
    this.restorePromise = this.tryRestoringSession()
      .then(() => {
        if (this.address && !this.disposed) {
          this.connected = true;
          this.emit("connect", this.address);
        }
      })
      .catch((error) => {
        if (!this.disposed) console.warn("Failed to auto-restore Stellar MetaMask session:", error);
      });
  }

  async requestAccess(): Promise<{ address: string; error?: MetaMaskAdapterError }> {
    try {
      await this.restorePromise;
      if (this.disposed) throw new Error("MetaMask adapter has been disposed");
      if (!this.address) await this.createSession(METAMASK_SCOPE);
      if (!this.address) {
        return { address: "", error: { code: MetaMaskAdapterErrorCode.GENERIC, message: "No address selected" } };
      }
      this.connected = true;
      this.startSessionListener();
      this.emit("connect", this.address);
      return { address: this.address };
    } catch (error) {
      return { address: "", error: toMetaMaskAdapterError(error) };
    }
  }

  async getAddress(): Promise<{ address: string; error?: MetaMaskAdapterError }> {
    if (!this.address) {
      return {
        address: "",
        error: {
          code: MetaMaskAdapterErrorCode.NOT_CONNECTED,
          message: "Not connected. Call requestAccess() first.",
        },
      };
    }
    return { address: this.address };
  }

  async getNetwork(): Promise<{
    network: string;
    networkPassphrase: string;
    error?: MetaMaskAdapterError;
  }> {
    if (!this.scope) {
      return {
        network: "",
        networkPassphrase: "",
        error: {
          code: MetaMaskAdapterErrorCode.NOT_CONNECTED,
          message: "Not connected. Call requestAccess() first.",
        },
      };
    }
    return { network: "PUBLIC", networkPassphrase: Networks.PUBLIC };
  }

  async signTransaction(
    xdr: string,
    opts?: { networkPassphrase?: string; address?: string; submit?: boolean; submitUrl?: string },
  ): Promise<{ signedTxXdr: string; signerAddress: string; error?: MetaMaskAdapterError }> {
    try {
      if (opts?.submit !== undefined) {
        throw new Error('The "submit" option is not supported. Submit the transaction yourself after signing.');
      }
      if (opts?.submitUrl !== undefined) {
        throw new Error('The "submitUrl" option is not supported. Submit the transaction yourself after signing.');
      }
      const scope = this.resolveScopeForCall(opts?.networkPassphrase);
      await this.ensureScopeInSession(scope);
      const result = await this.client.invokeMethod<{ signedTxXdr: string; signerAddress: string }>({
        scope,
        request: {
          method: "signTransaction",
          params: { xdr, opts: this.signOptions(scope, opts) },
        },
      });
      return { signedTxXdr: result.signedTxXdr, signerAddress: result.signerAddress };
    } catch (error) {
      return { signedTxXdr: "", signerAddress: "", error: toMetaMaskAdapterError(error) };
    }
  }

  async signAuthEntry(
    authEntry: string,
    opts?: { networkPassphrase?: string; address?: string },
  ): Promise<{ signedAuthEntry: string | null; signerAddress: string; error?: MetaMaskAdapterError }> {
    try {
      const scope = this.resolveScopeForCall(opts?.networkPassphrase);
      await this.ensureScopeInSession(scope);
      const result = await this.client.invokeMethod<{ signedAuthEntry: string | null; signerAddress: string }>({
        scope,
        request: {
          method: "signAuthEntry",
          params: { authEntry, opts: this.signOptions(scope, opts) },
        },
      });
      return { signedAuthEntry: result.signedAuthEntry, signerAddress: result.signerAddress };
    } catch (error) {
      return { signedAuthEntry: null, signerAddress: "", error: toMetaMaskAdapterError(error) };
    }
  }

  async signMessage(
    message: string,
    opts?: { networkPassphrase?: string; address?: string },
  ): Promise<{ signedMessage: string; signerAddress: string; error?: MetaMaskAdapterError }> {
    try {
      const scope = this.resolveScopeForCall(opts?.networkPassphrase);
      await this.ensureScopeInSession(scope);
      const result = await this.client.invokeMethod<{ signedMessage: string; signerAddress: string }>({
        scope,
        request: {
          method: "signMessage",
          params: { message, opts: this.signOptions(scope, opts) },
        },
      });
      return { signedMessage: result.signedMessage, signerAddress: result.signerAddress };
    } catch (error) {
      return { signedMessage: "", signerAddress: "", error: toMetaMaskAdapterError(error) };
    }
  }

  async disconnect(options: { revokeSession?: boolean } = {}): Promise<{ error?: MetaMaskAdapterError }> {
    const { revokeSession = true } = options;
    try {
      const wasConnected = this.connected || !!this.address;
      this.address = null;
      this.scope = undefined;
      this.connected = false;
      if (wasConnected) this.emit("disconnect", undefined);
      if (revokeSession) {
        // Avoid reacting to our own wallet_sessionChanged notification.
        this.removeSessionChangedListener?.();
        this.removeSessionChangedListener = undefined;
        await this.client.revokeSession({ scopes: [METAMASK_SCOPE] });
      }
      return {};
    } catch (error) {
      return { error: toMetaMaskAdapterError(error) };
    }
  }

  on(event: string, listener: (data: unknown) => void): void {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(listener);
  }

  off(event: string, listener: (data: unknown) => void): void {
    this.listeners.get(event)?.delete(listener);
  }

  private emit(event: string, data: unknown): void {
    for (const listener of this.listeners.get(event) ?? []) listener(data);
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    this.removeSessionChangedListener?.();
    this.removeSessionChangedListener = undefined;
    this.listeners.clear();
    await this.restorePromise;
    await this.client.dispose();
  }

  private startSessionListener(): void {
    if (this.removeSessionChangedListener || this.disposed) return;
    this.removeSessionChangedListener = this.client.onNotification((data) => {
      void this.handleSessionChangedEvent(data).catch(() => {
        // Notification handlers cannot surface failures through the transport API.
      });
    });
  }

  private resolveScopeForCall(networkPassphrase?: string): string {
    if (networkPassphrase) {
      if (networkPassphrase !== Networks.PUBLIC) {
        throw new Error(`Unknown network passphrase: ${networkPassphrase}`);
      }
      return METAMASK_SCOPE;
    }
    if (!this.scope) {
      throw {
        code: MetaMaskAdapterErrorCode.NOT_CONNECTED,
        message: "Not connected. Call requestAccess() first.",
      };
    }
    return this.scope;
  }

  private async ensureScopeInSession(scope: string): Promise<void> {
    const session = await this.client.getSession();
    const scopeObject = session?.sessionScopes[scope];
    const hasAddress = this.address && scopeObject?.accounts?.some((account) => account.split(":")[2] === this.address);
    const hasSigningMethods = METAMASK_SIGNING_METHODS.every((method) => scopeObject?.methods?.includes(method));
    if (!hasAddress || !hasSigningMethods) {
      await this.createSession(scope, this.address ? [this.address] : undefined);
    }
  }

  private signOptions(
    scope: string,
    opts?: { networkPassphrase?: string; address?: string },
  ): { networkPassphrase: string; address?: string } {
    const address = opts?.address ?? this.address ?? undefined;
    return {
      networkPassphrase: opts?.networkPassphrase ?? (scope === METAMASK_SCOPE ? Networks.PUBLIC : ""),
      ...(address ? { address } : {}),
    };
  }

  private async createSession(scope: string, addresses?: string[]): Promise<void> {
    const session = await this.client.createSession({
      optionalScopes: {
        [scope]: {
          accounts: addresses?.map((address) => `${scope}:${address}`) ?? [],
          methods: [...METAMASK_SIGNING_METHODS],
          notifications: [],
        },
      },
    });
    this.updateSession(session);
  }

  private updateSession(session: MetaMaskSession | undefined): void {
    if (this.disposed) return;
    const scope = session?.sessionScopes[METAMASK_SCOPE] ? METAMASK_SCOPE : undefined;
    const selectedAccountId = scope ? session?.sessionScopes[scope]?.accounts?.[0] : undefined;
    if (!scope || !selectedAccountId) {
      this.setAddress(null);
      this.scope = undefined;
      this.connected = false;
      return;
    }
    this.setAddress(selectedAccountId.split(":")[2] ?? "");
    this.scope = scope;
    this.connected = !!this.address;
  }

  private setAddress(address: string | null): void {
    if (this.address === address) return;
    this.address = address;
    this.connected = !!address;
    if (address) this.emit("accountsChanged", address);
  }

  private async handleSessionChangedEvent(data: unknown): Promise<void> {
    if (this.disposed || !isSessionChangedEvent(data)) return;
    if (data.params.sessionScopes[METAMASK_SCOPE]) this.updateSession(data.params);
    else await this.disconnect({ revokeSession: false });
  }

  private async tryRestoringSession(): Promise<void> {
    const session = await this.client.getSession();
    if (session) this.updateSession(session);
  }
}

function isSessionChangedEvent(data: unknown): data is { params: MetaMaskSession } {
  if (!data || typeof data !== "object") return false;
  const event = data as { method?: unknown; params?: unknown };
  if (event.method !== "wallet_sessionChanged" || !event.params || typeof event.params !== "object") return false;
  const scopes = (event.params as { sessionScopes?: unknown }).sessionScopes;
  return !!scopes && typeof scopes === "object";
}

function toMetaMaskAdapterError(error: unknown): MetaMaskAdapterError {
  if (error instanceof Error) {
    return {
      code: error.message.startsWith("Unknown network passphrase")
        ? MetaMaskAdapterErrorCode.UNSUPPORTED_NETWORK
        : MetaMaskAdapterErrorCode.GENERIC,
      message: error.message,
    };
  }
  if (typeof error === "object" && error !== null && "message" in error) {
    const value = error as { code?: unknown; message: unknown };
    return {
      code: typeof value.code === "number" ? value.code : MetaMaskAdapterErrorCode.GENERIC,
      message: String(value.message),
    };
  }
  return { code: MetaMaskAdapterErrorCode.GENERIC, message: String(error) };
}
