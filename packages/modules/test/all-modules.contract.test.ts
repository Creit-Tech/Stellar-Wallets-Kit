import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ModuleInterface } from "@stellar-wallets-kit/core";
import { expectSharedModuleContract } from "./module-contract.js";
import { AlbedoModule } from "../wallets/albedo.js";
import { BitgetModule } from "../wallets/bitget.js";
import { FordefiModule } from "../wallets/fordefi.js";
import { VarialModule } from "../wallets/varial.js";
import { GhostsigModule } from "../wallets/ghostsig.js";
import { HanaModule } from "../wallets/hana.js";
import { HotWalletModule } from "../wallets/hotwallet.js";
import { KleverModule } from "../wallets/klever.js";
import { LedgerModule } from "../wallets/ledger.js";
import { LockerModule } from "../wallets/locker.js";
import { LobstrModule } from "../wallets/lobstr.js";
import { MetaMaskModule } from "../wallets/metamask.js";
import { NidoModule } from "../wallets/nido.js";
import { NoirModule } from "../wallets/noir.js";
import { OneKeyModule } from "../wallets/onekey.js";
import { RabetModule } from "../wallets/rabet.js";
import { ScopulyModule } from "../wallets/scopuly.js";
import { TrezorModule } from "../wallets/trezor.js";
import { WalletConnectModule } from "../wallets/wallet-connect.js";
import { xBullModule } from "../wallets/xbull.js";
import { xBullV2Module } from "../wallets/xbull-v2.js";
import { CactusLinkModule } from "../wallets/cactuslink.js";
import { DcentModule } from "../wallets/dcent.js";

const cases: Array<[string, () => ModuleInterface]> = [
  ["albedo", () => new AlbedoModule()],
  ["BitgetWallet", () => new BitgetModule()],
  ["fordefi", () => new FordefiModule()],
  ["app.freighter", () => new VarialModule()],
  ["ghostsig", () => new GhostsigModule()],
  ["hana", () => new HanaModule()],
  ["hot-wallet", () => new HotWalletModule()],
  ["klever", () => new KleverModule()],
  ["LEDGER", () => new LedgerModule()],
  ["locker", () => new LockerModule()],
  ["lobstr", () => new LobstrModule()],
  ["metamask", () => new MetaMaskModule()],
  ["nido", () => new NidoModule({ base: "https://nido.example" })],
  ["noir", () => new NoirModule()],
  ["onekey", () => new OneKeyModule()],
  ["rabet", () => new RabetModule()],
  ["scopuly", () => new ScopulyModule()],
  [
    "TREZOR",
    () =>
      new TrezorModule({
        appName: "Contract Test",
        appUrl: "https://example.test",
        email: "contracts@example.test",
      }),
  ],
  [
    "wallet_connect",
    () =>
      new WalletConnectModule({
        projectId: "contract-test",
        metadata: { name: "Contract Test", description: "Contract test", url: "https://example.test", icons: [] },
      }),
  ],
  ["xbull", () => new xBullModule()],
  ["xBull_v2", () => new xBullV2Module()],
  ["cactuslink", () => new CactusLinkModule()],
  ["dcent", () => new DcentModule()],
];

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe.each(cases)("%s shared module contract", (id, factory) => {
  it("preserves metadata, lifecycle, availability and settled operations", async () => {
    const module = factory();
    expect(module.productId).toEqual(id);
    await expectSharedModuleContract(module);
  }, 20_000);
});

it("covers every built-in wallet implementation", () => {
  expect(cases).toHaveLength(23);
});
