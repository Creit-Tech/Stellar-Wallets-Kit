import { expect, it, describe, beforeEach, afterEach, vi } from "vitest";
import { installFakeLocalStorage } from "./fake-storage.js";
import { Kit, KitEventType, ModuleType, Networks, type ModuleInterface } from "@stellar-wallets-kit/core";
import { StellarWalletsKit } from "../sdk/kit.js";
import { getDefaultKit, resetDefaultKit } from "../state/default-instance.js";
import {
  activeAddress,
  activeModules,
  activeModule,
  resetWalletState,
  selectedModuleId,
  selectedNetwork,
  showInstallLabel,
  hideUnsupportedWallets,
} from "../state/values.js";
import { addressUpdatedEvent, disconnectEvent } from "../state/events.js";

/**
 * Characterization tests for the V2 static facade behavior. These describe
 * what `StellarWalletsKit.*` did in V2 and must keep doing in V3.
 */

function fakeModule(productId: string, overrides: Partial<ModuleInterface> = {}): ModuleInterface {
  const base: ModuleInterface = {
    moduleType: ModuleType.HOT_WALLET,
    productId,
    productName: productId.toUpperCase(),
    productUrl: `https://${productId}.example`,
    productIcon: "data:image/svg+xml;base64,",
    isAvailable: () => Promise.resolve(true),
    getAddress: () => Promise.resolve({ address: `G_${productId}` }),
    signTransaction: () => Promise.resolve({ signedTxXdr: "SIGNED_TX", signerAddress: `G_${productId}` }),
    signAuthEntry: () => Promise.resolve({ signedAuthEntry: "SIGNED_ENTRY", signerAddress: `G_${productId}` }),
    signMessage: () => Promise.resolve({ signedMessage: "SIGNED_MSG", signerAddress: `G_${productId}` }),
    getNetwork: () => Promise.resolve({ network: "PUBLIC", networkPassphrase: Networks.PUBLIC }),
  };
  return Object.assign(base, overrides) as ModuleInterface;
}

describe("StellarWalletsKit static facade (V2 characterization)", () => {
  let restore: () => void = () => {};
  beforeEach(() => {
    restore = installFakeLocalStorage().restore;
    resetDefaultKit();
    resetWalletState();
  });
  afterEach(() => {
    restore();
  });

  it("init registers modules on the default instance and mirrors them into the compat signals", () => {
    StellarWalletsKit.init({ modules: [fakeModule("a"), fakeModule("b")] });
    expect(activeModules.value.map((m: ModuleInterface) => m.productId)).toEqual(["a", "b"]);
    expect(getDefaultKit().modules.map((m: ModuleInterface) => m.productId)).toEqual(["a", "b"]);
  });

  it("init applies selectedWalletId and network (V2 behavior)", () => {
    StellarWalletsKit.init({ modules: [fakeModule("a")], selectedWalletId: "a", network: Networks.TESTNET });
    expect(selectedModuleId.value).toEqual("a");
    expect(selectedNetwork.value).toEqual(Networks.TESTNET);
    expect(getDefaultKit().getSnapshot().selectedNetwork).toEqual(Networks.TESTNET);
  });

  it("init applies theme and authModal options", () => {
    StellarWalletsKit.init({
      modules: [fakeModule("a")],
      authModal: { showInstallLabel: false, hideUnsupportedWallets: false },
    });
    // Modal options are UI state owned by the default package.
    expect(showInstallLabel.value).toEqual(false);
    expect(hideUnsupportedWallets.value).toEqual(false);
    expect(getDefaultKit().getSnapshot().selectedNetwork).toEqual(Networks.PUBLIC);
  });

  it("setWallet + getAddress/fetchAddress/signTransaction keep the V2 contract", async () => {
    const signTransaction = vi.fn().mockResolvedValue({ signedTxXdr: "SIGNED" });
    StellarWalletsKit.init({ modules: [fakeModule("a", { signTransaction })] });

    await expect(StellarWalletsKit.getAddress()).rejects.toMatchObject({ code: -1 });

    StellarWalletsKit.setWallet("a");
    const { address } = await StellarWalletsKit.fetchAddress();
    expect(address).toEqual("G_a");
    expect(activeAddress.value).toEqual("G_a");
    await expect(StellarWalletsKit.getAddress()).resolves.toEqual({ address: "G_a" });

    await StellarWalletsKit.signTransaction("TX");
    expect(signTransaction).toHaveBeenCalledWith("TX", { networkPassphrase: Networks.PUBLIC });
  });

  it("selectedModule throws the V2 error object when no wallet is set", () => {
    StellarWalletsKit.init({ modules: [fakeModule("a")] });
    expect(() => StellarWalletsKit.selectedModule).toThrow();
    try {
      void StellarWalletsKit.selectedModule;
    } catch (e: any) {
      expect(e.code).toEqual(-3);
    }
  });

  it("on(STATE_UPDATED) preserves V2 initial delivery and later changes", async () => {
    StellarWalletsKit.init({ modules: [fakeModule("a")] });
    const events: Array<{ address?: string; networkPassphrase?: string }> = [];
    const unsubscribe = StellarWalletsKit.on(KitEventType.STATE_UPDATED, (e) => events.push(e.payload));

    StellarWalletsKit.setWallet("a");
    await StellarWalletsKit.fetchAddress();
    StellarWalletsKit.setNetwork(Networks.TESTNET);
    unsubscribe();
    StellarWalletsKit.setNetwork(Networks.PUBLIC);

    expect(events).toEqual([
      { address: undefined, networkPassphrase: Networks.PUBLIC },
      { address: "G_a", networkPassphrase: Networks.PUBLIC },
      { address: "G_a", networkPassphrase: Networks.TESTNET },
    ]);
  });

  it("on(WALLET_SELECTED) fires when the wallet changes through signals too", async () => {
    StellarWalletsKit.init({ modules: [fakeModule("a")] });
    const ids: Array<string | undefined> = [];
    const unsubscribe = StellarWalletsKit.on(KitEventType.WALLET_SELECTED, (e) => ids.push(e.payload.id));

    // Deprecated direct signal mutation still reaches the instance.
    selectedModuleId.value = "a";
    await new Promise((r) => setTimeout(r, 0));

    expect(ids).toEqual(["a"]);
    unsubscribe();
  });

  it("disconnect resets the session state on the instance and the signals", async () => {
    const disconnect = vi.fn().mockResolvedValue(undefined);
    const disconnected: number[] = [];
    StellarWalletsKit.init({ modules: [fakeModule("a", { disconnect })] });
    StellarWalletsKit.on(KitEventType.DISCONNECT, () => disconnected.push(1));

    StellarWalletsKit.setWallet("a");
    await StellarWalletsKit.fetchAddress();
    await StellarWalletsKit.disconnect();

    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(disconnected).toEqual([1]);
    expect(activeAddress.value).toEqual(undefined);
    expect(selectedModuleId.value).toEqual(undefined);
    expect(getDefaultKit().getSnapshot().activeAddress).toEqual(undefined);
  });

  it("compat event subjects fire through the default instance", async () => {
    StellarWalletsKit.init({ modules: [fakeModule("a")] });
    const seen: string[] = [];
    const unsubscribe = addressUpdatedEvent.subscribe((result) => {
      if (typeof result === "string") seen.push(result);
    });

    StellarWalletsKit.setWallet("a");
    await StellarWalletsKit.fetchAddress();
    unsubscribe();
    unsubscribe();

    expect(seen).toEqual(["G_a"]);
  });

  it("persistence flows through the instance (V2 storage keys)", async () => {
    StellarWalletsKit.init({ modules: [fakeModule("a")] });
    StellarWalletsKit.setWallet("a");
    await StellarWalletsKit.fetchAddress();

    expect(globalThis.localStorage?.getItem("@StellarWalletsKit/activeAddress")).toEqual("G_a");
    expect(globalThis.localStorage?.getItem("@StellarWalletsKit/selectedModuleId")).toEqual("a");
    expect(JSON.parse(globalThis.localStorage?.getItem("@StellarWalletsKit/usedWalletsIds") ?? "[]")).toEqual(["a"]);

    await StellarWalletsKit.disconnect();
    expect(globalThis.localStorage?.getItem("@StellarWalletsKit/activeAddress")).toEqual(null);
  });

  it("refreshSupportedWallets stores results in the compat signals", async () => {
    StellarWalletsKit.init({ modules: [fakeModule("a")] });
    const results = await StellarWalletsKit.refreshSupportedWallets();
    expect(results).toHaveLength(1);
    expect(results[0].id).toEqual("a");
    expect(activeModule.value?.productId).toEqual(undefined); // nothing selected yet
  });

  it("repeated init() reconfigures the same default instance", () => {
    StellarWalletsKit.init({ modules: [fakeModule("a")] });
    const first = getDefaultKit();
    StellarWalletsKit.init({ modules: [fakeModule("b")] });
    expect(getDefaultKit()).toBe(first);
    expect(activeModules.value.map((m: ModuleInterface) => m.productId)).toEqual(["b"]);
  });
});

describe("kit instance isolation from the facade", () => {
  let restore: () => void = () => {};
  beforeEach(() => {
    restore = installFakeLocalStorage().restore;
    resetDefaultKit();
    resetWalletState();
  });
  afterEach(() => {
    restore();
  });

  it("a separate instance does not see or mutate the default one", async () => {
    StellarWalletsKit.init({ modules: [fakeModule("a")] });
    StellarWalletsKit.setWallet("a");
    await StellarWalletsKit.fetchAddress();

    const isolated = new Kit({ modules: [fakeModule("iso")] });
    isolated.setWallet("iso");
    await isolated.fetchAddress();
    isolated.setNetwork(Networks.TESTNET);

    expect(getDefaultKit().getSnapshot().activeAddress).toEqual("G_a");
    expect(getDefaultKit().network).toEqual(Networks.PUBLIC);
    expect(activeAddress.value).toEqual("G_a");
    expect(isolated.getSnapshot().activeAddress).toEqual("G_iso");
  });

  it("sharing a module instance across kits is rejected", () => {
    const shared = fakeModule("shared");
    StellarWalletsKit.init({ modules: [shared] });
    expect(() => new Kit({ modules: [shared] })).toThrowError(/already registered on another kit instance/);
  });

  it("the disconnect event subject is per-instance", async () => {
    const events: string[] = [];
    disconnectEvent.subscribe(() => events.push("default"));

    const isolated = new Kit({ modules: [fakeModule("iso")] });
    isolated.setWallet("iso");
    await isolated.disconnect();

    expect(events).toEqual([]);
  });
});
