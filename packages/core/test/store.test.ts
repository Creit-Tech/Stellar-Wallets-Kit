import { expect, it, describe, beforeEach, afterEach } from "vitest";
import { installFakeLocalStorage } from "./fake-storage.js";
import { KitStore } from "../src/state/store.js";
import { createSubject } from "../src/events.js";
import { createStorage } from "../src/storage.js";
import { LocalStorageKeys, Networks } from "../src/types.js";

const fakeStorage = {
  restore: (): void => {},
};

beforeEach(() => {
  fakeStorage.restore = installFakeLocalStorage().restore;
  globalThis.localStorage?.clear();
});

afterEach(() => {
  fakeStorage.restore();
});

describe("KitStore", () => {
  it("hydrates session state from storage (V2 keys preserved)", () => {
    globalThis.localStorage?.setItem(LocalStorageKeys.activeAddress, "GABC");
    globalThis.localStorage?.setItem(LocalStorageKeys.selectedModuleId, "freighter");
    globalThis.localStorage?.setItem(
      LocalStorageKeys.hardwareWalletPaths,
      JSON.stringify([{ publicKey: "G1", index: 3 }]),
    );

    const store = new KitStore({ storage: createStorage() });
    const snapshot = store.getSnapshot();
    expect(snapshot.activeAddress).toEqual("GABC");
    expect(snapshot.selectedModuleId).toEqual("freighter");
    expect(snapshot.hardwareWalletPaths).toEqual([{ publicKey: "G1", index: 3 }]);
    expect(snapshot.selectedNetwork).toEqual(Networks.PUBLIC);

    globalThis.localStorage?.removeItem(LocalStorageKeys.activeAddress);
    globalThis.localStorage?.removeItem(LocalStorageKeys.selectedModuleId);
    globalThis.localStorage?.removeItem(LocalStorageKeys.hardwareWalletPaths);
  });

  it("survives malformed JSON in storage", () => {
    globalThis.localStorage?.setItem(LocalStorageKeys.hardwareWalletPaths, "{not json");
    const store = new KitStore({ storage: createStorage() });
    expect(store.getSnapshot().hardwareWalletPaths).toEqual([]);
    globalThis.localStorage?.removeItem(LocalStorageKeys.hardwareWalletPaths);
  });

  it("notifies subscribers on change and persists write-through", () => {
    const store = new KitStore({ storage: createStorage() });
    const seen: unknown[] = [];
    const unsubscribe = store.subscribe((s) => seen.push(s.activeAddress));

    store.set({ activeAddress: "G1" });
    expect(store.getSnapshot().activeAddress).toEqual("G1");
    expect(globalThis.localStorage?.getItem(LocalStorageKeys.activeAddress)).toEqual("G1");
    unsubscribe();
    unsubscribe(); // idempotent

    store.set({ activeAddress: "G2" });
    expect(seen).toEqual(["G1"]);

    // Resetting also clears the persisted value.
    store.set({ activeAddress: undefined });
    expect(globalThis.localStorage?.getItem(LocalStorageKeys.activeAddress)).toEqual(null);
  });

  it("getSnapshot identity is stable until state changes", () => {
    const store = new KitStore();
    const first = store.getSnapshot();
    expect(store.getSnapshot()).toBe(first);
    store.set({ selectedNetwork: Networks.TESTNET });
    expect(store.getSnapshot()).not.toBe(first);
    expect(Object.isFrozen(store.getSnapshot().modules)).toEqual(true);
    expect(() => {
      (store.getSnapshot().modules as unknown as unknown[]).push("unexpected");
    }).toThrow(TypeError);
  });

  it("tracks recently used wallets", () => {
    const store = new KitStore();
    store.set({ selectedModuleId: "freighter" });
    store.set({ selectedModuleId: "albedo" });
    store.set({ selectedModuleId: "freighter" });
    expect(store.getUsedWalletsIds()).toEqual(["freighter", "albedo"]);
  });

  it("is isolated per instance", () => {
    const a = new KitStore();
    const b = new KitStore();
    a.set({ activeAddress: "GA" });
    expect(b.getSnapshot().activeAddress).toEqual(undefined);
  });
});

describe("createSubject", () => {
  it("delivers synchronously and unsubscribes idempotently", () => {
    const subject = createSubject<number>();
    const seen: number[] = [];
    const unsubscribe = subject.subscribe((v) => seen.push(v));
    subject.next(1);
    unsubscribe();
    unsubscribe();
    subject.next(2);
    expect(seen).toEqual([1]);
  });

  it("supports error and completion", () => {
    const subject = createSubject<number>();
    expect(subject.hasError()).toEqual(false);
    subject.error(new Error("x"));
    expect(subject.hasError()).toEqual(true);
    const late: number[] = [];
    subject.subscribe((v) => late.push(v));
    subject.next(1);
    expect(late).toEqual([]);
  });
});
