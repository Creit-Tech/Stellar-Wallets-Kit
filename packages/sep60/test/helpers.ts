import { vi } from "vitest";
import { SEP60_ANNOUNCE_PROVIDER } from "../src/index.js";
import type { StellarProvider, StellarProviderDetail, StellarProviderInfo } from "../src/index.js";

export const ADDRESS = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
export const TESTNET = "Test SDF Network ; September 2015";

export function createFakeProvider() {
  return {
    getAddress: vi.fn().mockResolvedValue({ address: ADDRESS, error: undefined }),
    signTransaction: vi.fn().mockResolvedValue({
      signedTxXdr: "SIGNED_TRANSACTION",
      signerAddress: ADDRESS,
      error: undefined,
    }),
    signAuthEntry: vi.fn().mockResolvedValue({
      signedAuthEntry: "SIGNED_AUTH_ENTRY",
      signerAddress: ADDRESS,
      error: undefined,
    }),
    signMessage: vi.fn().mockResolvedValue({
      signedMessage: "SIGNED_MESSAGE",
      signerAddress: ADDRESS,
      error: undefined,
    }),
    getNetwork: vi.fn().mockResolvedValue({
      network: "TESTNET",
      networkPassphrase: TESTNET,
      error: undefined,
    }),
  };
}

export type FakeProvider = ReturnType<typeof createFakeProvider>;

export function makeInfo(overrides: Partial<StellarProviderInfo> = {}): StellarProviderInfo {
  return {
    uuid: "5a4b0b7d-90ca-4a23-b229-5f1e94ce1ee0",
    name: "Example Wallet",
    icon: "data:image/png;base64,aWNvbg==",
    rdns: "app.freighter",
    version: "1.2.3",
    ...overrides,
  };
}

export function makeDetail(
  provider: StellarProvider = createFakeProvider(),
  info: Partial<StellarProviderInfo> = {},
): StellarProviderDetail {
  return { info: makeInfo(info), provider };
}

export function announce(target: EventTarget, detail: unknown): void {
  target.dispatchEvent(new CustomEvent(SEP60_ANNOUNCE_PROVIDER, { detail }));
}
