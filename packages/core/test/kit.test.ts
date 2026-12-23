import { expect, it, describe, vi, beforeEach, afterEach } from "vitest";
import { Kit } from "../src/kit.js";
import { KitEventType, type ModuleContext, ModuleType, Networks, type ModuleInterface } from "../src/types.js";
import { installFakeLocalStorage } from "./fake-storage.js";

let restoreStorage: () => void = () => {};
beforeEach(() => {
  restoreStorage = installFakeLocalStorage().restore;
});
afterEach(() => {
  vi.useRealTimers();
  restoreStorage();
});

function fakeModule(productId: string, overrides: Partial<ModuleInterface> = {}): ModuleInterface {
  return {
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
    ...overrides,
  };
}

describe("Kit instance", () => {
  it("configures modules, selection and network", () => {
    const kit = new Kit({ modules: [fakeModule("a"), fakeModule("b")], network: Networks.TESTNET });
    kit.setWallet("b");
    expect(kit.selectedModule.productId).toEqual("b");
    expect(kit.network).toEqual(Networks.TESTNET);
    expect(kit.getSnapshot().selectedNetwork).toEqual(Networks.TESTNET);
  });

  it("setWallet throws on unknown ids (same message as V2)", () => {
    const kit = new Kit({ modules: [fakeModule("a")] });
    expect(() => kit.setWallet("nope")).toThrowError(`Wallet id "nope" is not and existing module`);
  });

  it("selectedModule throws the V2 error object when unset", () => {
    const kit = new Kit();
    expect(() => kit.selectedModule).toThrow();
    try {
      void kit.selectedModule;
    } catch (e: any) {
      expect(e.code).toEqual(-3);
      expect(e.message).toEqual("Please set the wallet first");
    }
  });

  it("getAddress reflects the active address; fetchAddress pulls from the module", async () => {
    const kit = new Kit({ modules: [fakeModule("a")] });
    kit.setWallet("a");

    await expect(kit.getAddress()).rejects.toMatchObject({ code: -1 });

    const events: string[] = [];
    kit.on(KitEventType.STATE_UPDATED, (e) => events.push(e.payload.address ?? ""));
    const { address } = await kit.fetchAddress();
    expect(address).toEqual("G_a");
    await expect(kit.getAddress()).resolves.toEqual({ address: "G_a" });
  });

  it("signing methods forward the selected network passphrase", async () => {
    const signTransaction = vi.fn().mockResolvedValue({ signedTxXdr: "X" });
    const module = fakeModule("a", { signTransaction });
    const kit = new Kit({ modules: [module], network: Networks.TESTNET });
    kit.setWallet("a");

    await kit.signTransaction("TX");
    expect(signTransaction).toHaveBeenCalledWith("TX", { networkPassphrase: Networks.TESTNET });

    await kit.signTransaction("TX", { networkPassphrase: "CUSTOM", address: "G1", path: "44'/148'/0'" });
    expect(signTransaction).toHaveBeenCalledWith("TX", {
      networkPassphrase: "CUSTOM",
      address: "G1",
      path: "44'/148'/0'",
    });
  });

  it("signAndSubmitTransaction throws the V2 error object when unsupported", async () => {
    const kit = new Kit({ modules: [fakeModule("a")] });
    kit.setWallet("a");
    try {
      await kit.signAndSubmitTransaction("TX");
      expect.unreachable("Expected signAndSubmitTransaction to throw");
    } catch (e: any) {
      expect(e.code).toEqual(-3);
      expect(e.message).toEqual(`The selected module "A" does not support the "signAndSubmitTransaction" method.`);
    }
  });

  it("refreshSupportedWallets caches results and applies the timeout", async () => {
    const slow = fakeModule("slow", { isAvailable: () => new Promise<boolean>(() => {}) });
    const fast = fakeModule("fast");
    const kit = new Kit({ modules: [slow, fast] });

    const results = await kit.refreshSupportedWallets();
    expect(results.find((r) => r.id === "slow")?.isAvailable).toEqual(false);
    expect(results.find((r) => r.id === "fast")?.isAvailable).toEqual(true);
    expect(kit.getSnapshot().allowedWallets).toEqual(results);
  });

  it("emits WALLET_SELECTED and DISCONNECT events", async () => {
    const kit = new Kit({ modules: [fakeModule("a")] });
    const selected: Array<string | undefined> = [];
    const disconnected: number[] = [];
    kit.on(KitEventType.WALLET_SELECTED, (e) => selected.push(e.payload.id));
    kit.on(KitEventType.DISCONNECT, () => disconnected.push(1));

    kit.setWallet("a");
    await kit.disconnect();

    expect(selected).toEqual(["a", undefined]);
    expect(disconnected).toEqual([1]);
    expect(kit.getSnapshot().activeAddress).toEqual(undefined);
    expect(kit.getSnapshot().selectedModuleId).toEqual(undefined);
  });

  it("disconnect awaits module cleanup and swallows vendor failures", async () => {
    const cleanup = vi.fn().mockResolvedValue(undefined);
    const failing = vi.fn().mockRejectedValue(new Error("vendor broke"));
    const kit = new Kit({
      modules: [fakeModule("a", { disconnect: cleanup }), fakeModule("b", { disconnect: failing })],
    });
    kit.setWallet("b");
    await kit.fetchAddress();
    await kit.disconnect();
    // Only the selected module's cleanup runs; its failure is swallowed so
    // the reset and events always happen.
    expect(cleanup).not.toHaveBeenCalled();
    expect(failing).toHaveBeenCalledTimes(1);
    expect(kit.getSnapshot().activeAddress).toEqual(undefined);
    expect(kit.getSnapshot().selectedModuleId).toEqual(undefined);
  });

  it("provides a module context and rejects sharing modules across kits", async () => {
    const contexts: ModuleContext[] = [];
    const module = fakeModule("a", {
      attach: (ctx) => contexts.push(ctx),
    });
    const kit = new Kit({ modules: [module], network: Networks.TESTNET });
    expect(contexts.length).toEqual(1);

    kit.setWallet("a");
    await kit.fetchAddress();
    expect(contexts[0].getActiveAddress()).toEqual("G_a");
    expect(contexts[0].getNetwork()).toEqual(Networks.TESTNET);
    contexts[0].setHardwareWalletPaths([{ publicKey: "G_a", index: 2 }]);
    expect(contexts[0].getMnemonicPath()).toEqual("44'/148'/2'");

    expect(() => new Kit({ modules: [module] })).toThrowError(/already registered on another kit instance/);
  });

  it("two instances stay fully isolated", async () => {
    const kitA = new Kit({ modules: [fakeModule("a")] });
    const kitB = new Kit({ modules: [fakeModule("b")] });

    kitA.setWallet("a");
    await kitA.fetchAddress();
    kitA.setNetwork(Networks.TESTNET);

    expect(kitB.getSnapshot().activeAddress).toEqual(undefined);
    expect(kitB.getSnapshot().selectedModuleId).toEqual(undefined);
    expect(kitB.network).toEqual(Networks.PUBLIC);
    expect(kitA.getSnapshot().modules).toHaveLength(1);
    expect(kitB.getSnapshot().modules).toHaveLength(1);
  });

  it("state subscriptions see the owning instance only", async () => {
    const kitA = new Kit({ modules: [fakeModule("a")] });
    const kitB = new Kit({ modules: [fakeModule("b")] });
    const seenB: string[] = [];
    kitB.subscribe((s) => seenB.push(s.activeAddress ?? ""));

    kitA.setWallet("a");
    await kitA.fetchAddress();
    expect(seenB).toEqual([]);

    kitB.setWallet("b");
    await kitB.fetchAddress();
    // setWallet already notifies (with no address yet), then the fetch lands.
    expect(seenB).toEqual(["", "G_b"]);
  });

  it("does not hydrate another kit's persisted session by default", async () => {
    const first = new Kit({ modules: [fakeModule("first")], persistSession: true });
    first.setWallet("first");
    await first.fetchAddress();

    const second = new Kit({ modules: [fakeModule("second")] });
    expect(second.getSnapshot().selectedModuleId).toEqual(undefined);
    expect(second.getSnapshot().activeAddress).toEqual(undefined);
    await expect(second.getAddress()).rejects.toMatchObject({ code: -1 });
    await second.disconnect();
    expect(first.getSnapshot().activeAddress).toEqual("G_first");
    expect(globalThis.localStorage?.getItem("@StellarWalletsKit/activeAddress")).toEqual("G_first");
  });

  it("replayed initialization is side-effect free for unchanged modules", () => {
    const attach = vi.fn();
    const onChange = vi.fn();
    const module = fakeModule("a", { attach, onChange });
    const kit = new Kit();

    kit.init({ modules: [module] });
    kit.init({ modules: [module] });
    expect(attach).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("registers modules additively and notifies subscribers without reattaching existing modules", async () => {
    const firstAttach = vi.fn();
    const secondAttach = vi.fn();
    const first = fakeModule("first", { attach: firstAttach });
    const second = fakeModule("second", { attach: secondAttach });
    const kit = new Kit({ modules: [first] });
    kit.setWallet("first");
    await kit.fetchAddress();
    const subscriber = vi.fn();
    kit.subscribe(subscriber);

    kit.registerModules([second]);

    expect(kit.modules.map((module) => module.productId)).toEqual(["first", "second"]);
    expect(firstAttach).toHaveBeenCalledTimes(1);
    expect(secondAttach).toHaveBeenCalledTimes(1);
    expect(subscriber).toHaveBeenCalledTimes(1);
    expect(kit.getSnapshot().selectedModuleId).toEqual("first");
    expect(kit.getSnapshot().activeAddress).toEqual("G_first");

    kit.registerModules([]);
    expect(subscriber).toHaveBeenCalledTimes(1);
    const [firstResult, secondResult] = await kit.refreshSupportedWallets();
    expect(firstResult.id).toEqual("first");
    expect(secondResult.id).toEqual("second");
  });

  it("validates additive module identities before causing side effects", () => {
    const kit = new Kit({ modules: [fakeModule("existing")] });
    const attach = vi.fn();
    const duplicateId = fakeModule("existing", { attach });
    const duplicateInstance = kit.modules[0];

    expect(() => kit.registerModules([duplicateId])).toThrowError(/product id "existing"/);
    expect(() => kit.registerModules([duplicateInstance])).toThrowError(/same module instance/);
    expect(() => kit.registerModules([fakeModule("new"), fakeModule("new")])).toThrowError(/product id "new"/);
    expect(attach).not.toHaveBeenCalled();
    expect(kit.modules.map((module) => module.productId)).toEqual(["existing"]);
  });

  it("rolls back a partially attached module batch when validation or attach fails", () => {
    const detach = vi.fn();
    const first = fakeModule("first", { detach });
    const kit = new Kit();
    const owner = new Kit({ modules: [fakeModule("owned")] });
    const owned = owner.modules[0];

    expect(() => kit.setModules([first, owned])).toThrowError(/already registered/);
    expect(detach).not.toHaveBeenCalled();

    const failing = fakeModule("bad", {
      attach: () => {
        throw new Error("attach failed");
      },
    });
    expect(() => kit.setModules([first, failing])).toThrowError("attach failed");
    expect(detach).toHaveBeenCalledTimes(1);
    expect(() => new Kit({ modules: [first] })).not.toThrow();
  });

  it("propagates selected-module changes and cleans up onChange", async () => {
    let listener: ((event: any) => void) | undefined;
    const unsubscribe = vi.fn();
    const module = fakeModule("a", {
      onChange: (callback) => {
        listener = callback;
        return unsubscribe;
      },
    });
    const kit = new Kit({ modules: [module] });
    kit.setWallet("a");

    listener?.({ address: "G_CHANGED", network: "TESTNET", networkPassphrase: Networks.TESTNET });
    expect(kit.getSnapshot().activeAddress).toEqual("G_CHANGED");
    expect(kit.network).toEqual(Networks.TESTNET);

    kit.setModules([]);
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    listener?.({ address: "G_LATE", network: "PUBLIC", networkPassphrase: Networks.PUBLIC });
    expect(kit.getSnapshot().activeAddress).toEqual("G_CHANGED");
  });

  it("shares in-flight disconnect work and emits events once", async () => {
    let finish: () => void = () => {};
    const cleanup = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const kit = new Kit({ modules: [fakeModule("a", { disconnect: cleanup })] });
    kit.setWallet("a");
    const disconnected = vi.fn();
    kit.on(KitEventType.DISCONNECT, disconnected);

    const first = kit.disconnect();
    const second = kit.disconnect();
    expect(second).toBe(first);
    expect(kit.getSnapshot().selectedModuleId).toEqual("a");
    finish();
    await Promise.all([first, second]);
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(disconnected).toHaveBeenCalledTimes(1);
    expect(kit.getSnapshot().selectedModuleId).toEqual(undefined);
  });

  it("marks synchronous provider failures unavailable and clears availability timers", async () => {
    vi.useFakeTimers();
    const broken = fakeModule("broken", {
      isAvailable: () => {
        throw new Error("window is unavailable");
      },
    });
    const good = fakeModule("good");
    const kit = new Kit({ modules: [broken, good] });

    const results = await kit.refreshSupportedWallets();
    expect(results.find((result) => result.id === "broken")?.isAvailable).toEqual(false);
    expect(results.find((result) => result.id === "good")?.isAvailable).toEqual(true);
    expect(vi.getTimerCount()).toEqual(0);
  });

  it("notifies disposal listeners once and supports unsubscribe", async () => {
    const kit = new Kit({ modules: [fakeModule("a")] });
    const removed = vi.fn();
    const disposed = vi.fn();
    const unsubscribe = kit.onDispose(removed);
    kit.onDispose(disposed);

    unsubscribe();
    unsubscribe();
    await kit.dispose();
    await kit.dispose();

    expect(removed).not.toHaveBeenCalled();
    expect(disposed).toHaveBeenCalledTimes(1);
    expect(() => kit.onDispose(vi.fn())).toThrowError(/has been disposed/);
  });

  it("delivers V2-compatible initial events on subscription", () => {
    const kit = new Kit({ modules: [fakeModule("a")], selectedWalletId: "a" });
    const state = vi.fn();
    const selected = vi.fn();
    kit.on(KitEventType.STATE_UPDATED, state);
    kit.on(KitEventType.WALLET_SELECTED, selected);

    expect(state).toHaveBeenCalledTimes(1);
    expect(state).toHaveBeenCalledWith({
      eventType: KitEventType.STATE_UPDATED,
      payload: { address: undefined, networkPassphrase: Networks.PUBLIC },
    });
    expect(selected).toHaveBeenCalledWith({ eventType: KitEventType.WALLET_SELECTED, payload: { id: "a" } });
  });
});
