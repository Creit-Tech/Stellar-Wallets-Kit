/** Event dispatched by a wallet to announce its provider. */
export const SEP60_ANNOUNCE_PROVIDER = "sep0060:announceProvider" as const;

/** Event dispatched by an application to ask wallets to announce again. */
export const SEP60_REQUEST_PROVIDER = "sep0060:requestProvider" as const;

/** The error shape shared by all SEP-43 provider methods. */
export interface Sep43Error {
  message: string;
  code: number;
  ext?: string[];
}

export interface Sep43SignOptions {
  networkPassphrase?: string;
  address?: string;
}

export interface Sep43SignTransactionOptions extends Sep43SignOptions {
  submit?: boolean;
  submitUrl?: string;
}

export interface Sep43AddressResult {
  address: string;
}

export interface Sep43SignTransactionResult {
  signedTxXdr: string;
  signerAddress: string;
}

export interface Sep43SignAuthEntryResult {
  signedAuthEntry: string;
  signerAddress: string;
}

export interface Sep43SignMessageResult {
  signedMessage: string;
  signerAddress: string;
}

export interface Sep43NetworkResult {
  network: string;
  networkPassphrase: string;
}

/**
 * Providers can either reject or resolve with an error. Some implementations
 * also include an optional `error` property on otherwise successful results.
 */
export type Sep43Result<T> = (T & { error?: Sep43Error }) | { error: Sep43Error };

/** The five SEP-43 methods required on every announced provider. */
export interface StellarProvider {
  getAddress(): Promise<Sep43Result<Sep43AddressResult>>;
  signTransaction(xdr: string, opts?: Sep43SignTransactionOptions): Promise<Sep43Result<Sep43SignTransactionResult>>;
  signAuthEntry(authEntry: string, opts?: Sep43SignOptions): Promise<Sep43Result<Sep43SignAuthEntryResult>>;
  signMessage(message: string, opts?: Sep43SignOptions): Promise<Sep43Result<Sep43SignMessageResult>>;
  getNetwork(): Promise<Sep43Result<Sep43NetworkResult>>;
}

/** Self-attested wallet metadata carried by a SEP-60 announcement. */
export interface StellarProviderInfo {
  uuid: string;
  name: string;
  icon: string;
  rdns: string;
  version?: string;
}

export interface StellarProviderDetail {
  info: StellarProviderInfo;
  provider: StellarProvider;
}

export interface StellarAnnounceProviderEvent extends CustomEvent<StellarProviderDetail> {
  type: typeof SEP60_ANNOUNCE_PROVIDER;
  detail: StellarProviderDetail;
}

export interface StellarRequestProviderEvent extends Event {
  type: typeof SEP60_REQUEST_PROVIDER;
}

export type Sep60ProviderListener = (detail: StellarProviderDetail) => void;
