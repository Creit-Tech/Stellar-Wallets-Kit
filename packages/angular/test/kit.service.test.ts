import { TestBed } from "@angular/core/testing";
import { PLATFORM_ID, provideZonelessChangeDetection } from "@angular/core";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { installFakeLocalStorage } from "./fake-storage.js";
import { Kit, KitEventType, ModuleType, Networks, type ModuleInterface } from "@stellar-wallets-kit/core";
import {
  KitAuthModalTriggerComponent,
  KitConnectButtonComponent,
  KitService,
  provideStellarWalletsKit,
} from "../src/index.js";
import { StellarWalletsKit } from "@stellar-wallets-kit/kit/sdk";

function fakeModule(productId: string, overrides: Partial<ModuleInterface> = {}): ModuleInterface {
  const base: ModuleInterface = {
    moduleType: ModuleType.HOT_WALLET,
    productId,
    productName: productId.toUpperCase(),
    productUrl: `https://${productId}.example`,
    productIcon: "icon",
    isAvailable: () => Promise.resolve(true),
    getAddress: () => Promise.resolve({ address: `G_${productId}` }),
    signTransaction: () => Promise.resolve({ signedTxXdr: "SIGNED" }),
    signAuthEntry: () => Promise.resolve({ signedAuthEntry: "SIGNED" }),
    signMessage: () => Promise.resolve({ signedMessage: "SIGNED" }),
    getNetwork: () => Promise.resolve({ network: "PUBLIC", networkPassphrase: Networks.PUBLIC }),
  };
  return Object.assign(base, overrides) as ModuleInterface;
}

describe("KitService", () => {
  let restoreStorage: () => void = () => {};
  beforeEach(() => {
    restoreStorage = installFakeLocalStorage().restore;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
    restoreStorage();
  });

  it("falls back to the default kit instance when no provider is configured", () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const service = TestBed.inject(KitService);
    expect(service.kit).toBeTruthy();
  });

  it("uses the instance provided by provideStellarWalletsKit(config)", async () => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideStellarWalletsKit({ modules: [fakeModule("a")], network: Networks.TESTNET }),
      ],
    });
    const service = TestBed.inject(KitService);

    expect(service.kit).toBeInstanceOf(Kit);
    expect(service.network()).toEqual(Networks.TESTNET);
    expect(service.supportedWallets()).toEqual([]);

    await service.refreshSupportedWallets();
    expect(service.supportedWallets().length).toEqual(1);

    service.setWallet("a");
    expect(service.wallet()?.productId).toEqual("a");

    const { address } = await service.fetchAddress();
    expect(address).toEqual("G_a");
    expect(service.address()).toEqual("G_a");
  });

  it("does not create a second global store: shares the facade's instance", () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const service = TestBed.inject(KitService);
    expect(service.kit).toBe(StellarWalletsKit.instance);
  });

  it("signals update from wallet callbacks and events unsubscribe", async () => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideStellarWalletsKit({ modules: [fakeModule("a")] })],
    });
    const service = TestBed.inject(KitService);

    const handler = vi.fn();
    const unsubscribe = service.on(KitEventType.WALLET_SELECTED, handler);

    service.setWallet("a");
    await service.fetchAddress();
    expect(service.address()).toEqual("G_a");
    expect(handler).toHaveBeenCalledTimes(1);

    unsubscribe();
    unsubscribe(); // idempotent

    await service.disconnect();
    expect(service.address()).toEqual(undefined);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("an SSR-like environment can construct the service (no DOM access)", () => {
    const document = globalThis.document;
    delete (globalThis as { document?: unknown }).document;
    try {
      TestBed.configureTestingModule({
        providers: [provideZonelessChangeDetection(), provideStellarWalletsKit({ modules: [fakeModule("a")] })],
      });
      const service = TestBed.inject(KitService);
      expect(service.kit.modules.length).toEqual(1);
    } finally {
      globalThis.document = document;
    }
  });

  it("unsubscribes its internal snapshot listener on injector destruction", () => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideStellarWalletsKit({ modules: [fakeModule("a")] })],
    });
    const service = TestBed.inject(KitService);
    const kit = service.kit;
    expect(service.network()).toEqual(Networks.PUBLIC);

    TestBed.resetTestingModule();
    kit.setNetwork(Networks.TESTNET);
    expect(service.network()).toEqual(Networks.PUBLIC);
  });

  it("cancels tracked modals on injector destruction", async () => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideStellarWalletsKit({
          modules: [fakeModule("a", { isAvailable: () => new Promise<boolean>(() => {}) })],
        }),
      ],
    });
    const service = TestBed.inject(KitService);
    const handle = service.mountAuthModal();
    handle.promise.catch(() => {});
    expect(document.querySelector('[role="dialog"]')).toBeTruthy();

    TestBed.resetTestingModule();
    await expect(handle.promise).rejects.toMatchObject({ code: -1 });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await vi.advanceTimersByTimeAsync(1100);
    expect(vi.getTimerCount()).toEqual(0);
  });

  it("does not mount browser UI while rendering on the server platform", () => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideStellarWalletsKit({ modules: [fakeModule("a")] }),
        { provide: PLATFORM_ID, useValue: "server" },
      ],
    });
    const button = TestBed.createComponent(KitConnectButtonComponent);
    const trigger = TestBed.createComponent(KitAuthModalTriggerComponent);
    expect(() => {
      button.detectChanges();
      trigger.detectChanges();
    }).not.toThrow();
    expect(document.querySelector(".stellar-wallets-kit")).toBeNull();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
});
