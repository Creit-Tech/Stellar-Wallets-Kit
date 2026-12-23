import { type IKitError, type ModuleInterface, ModuleType, parseError } from "@stellar-wallets-kit/core";
import type { Sep43Result, StellarProvider, StellarProviderDetail } from "./types.js";

type AddressOptions = { path?: string; skipRequestAccess?: boolean };
type SignOptions = { networkPassphrase?: string; address?: string; path?: string };

/** Adapts one announced SEP-43 provider to the kit's module contract. */
export class Sep60Module implements ModuleInterface {
  readonly moduleType = ModuleType.HOT_WALLET;
  readonly productId: string;
  readonly productName: string;
  readonly productUrl: string;
  readonly productIcon: string;
  readonly #provider: StellarProvider;

  constructor(detail: StellarProviderDetail) {
    // Snapshot strings at construction time and capture the provider reference
    // independently so later mutation of the announcement cannot redirect calls.
    const info = { ...detail.info };
    // rdns is already a stable, unique protocol identity. Keep it intact so an
    // announced adapter and its legacy module share the same product ID.
    this.productId = info.rdns.toLowerCase();
    this.productName = info.name;
    this.productIcon = info.icon;
    // Never invent a download link from self-attested reverse-DNS metadata.
    // Announced modules are available, so the UI will not offer an install link.
    this.productUrl = "";
    this.#provider = detail.provider;
  }

  /** Announced providers are present by definition. */
  async isAvailable(): Promise<boolean> {
    return true;
  }

  async getAddress(_params?: AddressOptions): Promise<{ address: string }> {
    // SEP-43 getAddress has no options; skipRequestAccess is a legacy concern.
    return unwrapProviderResult(() => this.#provider.getAddress(), ["address"]);
  }

  async signTransaction(xdr: string, opts?: SignOptions): Promise<{ signedTxXdr: string; signerAddress?: string }> {
    return unwrapProviderResult(() => this.#provider.signTransaction(xdr, forwardSignOptions(opts)), ["signedTxXdr"]);
  }

  async signAuthEntry(
    authEntry: string,
    opts?: SignOptions,
  ): Promise<{ signedAuthEntry: string; signerAddress?: string }> {
    return unwrapProviderResult(
      () => this.#provider.signAuthEntry(authEntry, forwardSignOptions(opts)),
      ["signedAuthEntry"],
    );
  }

  async signMessage(message: string, opts?: SignOptions): Promise<{ signedMessage: string; signerAddress?: string }> {
    return unwrapProviderResult(() => this.#provider.signMessage(message, forwardSignOptions(opts)), ["signedMessage"]);
  }

  async getNetwork(): Promise<{ network: string; networkPassphrase: string }> {
    return unwrapProviderResult(() => this.#provider.getNetwork(), ["network", "networkPassphrase"]);
  }
}

export function createSep60Module(detail: StellarProviderDetail): ModuleInterface {
  return new Sep60Module(detail);
}

function forwardSignOptions(opts?: SignOptions): { networkPassphrase?: string; address?: string } | undefined {
  if (!opts) return undefined;
  return { networkPassphrase: opts.networkPassphrase, address: opts.address };
}

async function unwrapProviderResult<T extends object>(
  operation: () => Promise<Sep43Result<T>>,
  requiredStringFields: readonly string[],
): Promise<T> {
  try {
    const result: unknown = await operation();
    if (isRecord(result) && result.error) throw result.error;
    if (!isRecord(result)) throw invalidSuccessResult("result");

    // Do not leak an empty error field into successful kit results. Rest also
    // preserves every signed field and the optional signer address.
    const { error: _error, ...value } = result;
    for (const field of requiredStringFields) {
      if (!isNonEmptyString(value[field])) throw invalidSuccessResult(field);
    }
    return value as unknown as T;
  } catch (error) {
    throw normalizeProviderError(error);
  }
}

function invalidSuccessResult(field: string): IKitError {
  const description = field === "result" ? "result must be an object" : `${field} must be a non-empty string`;
  return { code: -3, message: `SEP-43 provider returned an invalid success result: ${description}.` };
}

function normalizeProviderError(error: unknown): IKitError {
  // parseError understands nested errors, but selecting the nested source here
  // also lets us normalize its SEP-43 ext array and preserve a numeric code 0.
  const source = isRecord(error) && isRecord(error.error) ? error.error : error;
  const normalized = isRecord(source) && Array.isArray(source.ext) ? { ...source, ext: source.ext.join(", ") } : source;
  const parsed = parseError(normalized);
  return isRecord(source) && typeof source.code === "number" ? { ...parsed, code: source.code } : parsed;
}

function isRecord(value: unknown): value is Record<PropertyKey, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}
