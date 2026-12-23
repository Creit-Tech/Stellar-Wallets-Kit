import { TestBed } from "@angular/core/testing";
import { PLATFORM_ID, provideZonelessChangeDetection } from "@angular/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Kit, ModuleType, Networks, type ModuleInterface } from "@stellar-wallets-kit/core";
import type { KitConfigWithSep60 } from "@stellar-wallets-kit/kit/types";
import { KitService, provideStellarWalletsKit } from "../src/index.js";

const ANNOUNCE_EVENT = "sep0060:announceProvider";
const REQUEST_EVENT = "sep0060:requestProvider";

function fakeModule(productId: string): ModuleInterface {
  return {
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
}

function providerDetail(uuid: string, rdns: string, name: string, address: string) {
  return {
    info: { uuid, rdns, name, icon: "data:image/png;base64,aWNvbg==" },
    provider: {
      getAddress: vi.fn().mockResolvedValue({ address }),
      signTransaction: vi.fn().mockResolvedValue({ signedTxXdr: "SIGNED_TX", signerAddress: address }),
      signAuthEntry: vi.fn().mockResolvedValue({ signedAuthEntry: "SIGNED_ENTRY", signerAddress: address }),
      signMessage: vi.fn().mockResolvedValue({ signedMessage: "SIGNED_MESSAGE", signerAddress: address }),
      getNetwork: vi.fn().mockResolvedValue({ network: "PUBLIC", networkPassphrase: Networks.PUBLIC }),
    },
  };
}

type TestDetail = ReturnType<typeof providerDetail>;
const requestCleanups = new Set<() => void>();
const ownedKits = new Set<Kit>();

function announce(detail: TestDetail): void {
  window.dispatchEvent(new CustomEvent(ANNOUNCE_EVENT, { detail }));
}

function respondWith(detail: TestDetail) {
  const listener = vi.fn(() => announce(detail));
  window.addEventListener(REQUEST_EVENT, listener);
  requestCleanups.add(() => window.removeEventListener(REQUEST_EVENT, listener));
  return listener;
}

afterEach(async () => {
  TestBed.resetTestingModule();
  for (const cleanup of requestCleanups) cleanup();
  requestCleanups.clear();
  await Promise.all([...ownedKits].map((kit) => kit.dispose()));
  ownedKits.clear();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("Angular SEP-60 integration", () => {
  it("discovers through provideStellarWalletsKit, connects a modal, and updates signals for late providers", async () => {
    const announced = providerDetail("angular-provider", "com.example.wallet", "Angular SEP60", "G_ANGULAR_SEP60");
    const requests = respondWith(announced);
    const config: KitConfigWithSep60 = {
      modules: [fakeModule("legacy")],
      sep60: { enabled: true, settleMs: 0 },
    };
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideStellarWalletsKit(config)],
    });
    const service = TestBed.inject(KitService);
    ownedKits.add(service.kit);

    const initial = await service.refreshSupportedWallets();
    expect(requests).toHaveBeenCalledTimes(1);
    expect(initial.map(({ id }) => id)).toEqual(["legacy", "com.example.wallet"]);
    expect(service.supportedWallets().map(({ id }) => id)).toEqual(["legacy", "com.example.wallet"]);

    const modal = service.mountAuthModal();
    modal.promise.catch(() => {});
    await vi.waitFor(() => expect(document.querySelector('button[aria-label="Connect Angular SEP60"]')).toBeTruthy());
    document.querySelector<HTMLButtonElement>('button[aria-label="Connect Angular SEP60"]')!.click();
    await expect(modal.promise).resolves.toEqual({ address: "G_ANGULAR_SEP60" });
    expect(service.address()).toEqual("G_ANGULAR_SEP60");
    expect(service.kit.getSnapshot().selectedModuleId).toEqual("com.example.wallet");

    const late = providerDetail("angular-late-provider", "org.late.wallet", "Late Angular", "G_LATE_ANGULAR");
    respondWith(late);
    announce(late);
    await vi.waitFor(() => expect(service.supportedWallets()).toHaveLength(3));
    expect(service.kit.modules.map(({ productId }) => productId)).toEqual([
      "legacy",
      "com.example.wallet",
      "org.late.wallet",
    ]);
  });

  it("makes discovery inert when the configured kit is disposed", async () => {
    const announced = providerDetail("angular-dispose-provider", "com.example.wallet", "Angular SEP60", "G_ANGULAR");
    respondWith(announced);
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideStellarWalletsKit({ modules: [fakeModule("legacy")], sep60: { enabled: true, settleMs: 0 } }),
      ],
    });
    const service = TestBed.inject(KitService);
    ownedKits.add(service.kit);
    await service.refreshSupportedWallets();
    expect(service.supportedWallets()).toHaveLength(2);

    await service.kit.dispose();
    announce(providerDetail("after-angular-dispose", "org.after.wallet", "After Dispose", "G_AFTER"));
    await Promise.resolve();

    expect(service.kit.modules).toEqual([]);
  });

  it("falls back to legacy discovery without browser globals on the server platform", async () => {
    const originalWindow = globalThis.window;
    const originalDocument = globalThis.document;
    delete (globalThis as { window?: unknown }).window;
    delete (globalThis as { document?: unknown }).document;

    try {
      TestBed.configureTestingModule({
        providers: [
          provideZonelessChangeDetection(),
          provideStellarWalletsKit({ modules: [fakeModule("legacy")], sep60: { enabled: true } }),
          { provide: PLATFORM_ID, useValue: "server" },
        ],
      });
      const service = TestBed.inject(KitService);
      ownedKits.add(service.kit);

      const wallets = await service.refreshSupportedWallets();
      expect(wallets.map(({ id }) => id)).toEqual(["legacy"]);
      expect(service.kit.modules.map(({ productId }) => productId)).toEqual(["legacy"]);
    } finally {
      globalThis.window = originalWindow;
      globalThis.document = originalDocument;
    }
  });
});
