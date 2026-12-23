// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ModuleType, Networks, type ModuleInterface } from "@stellar-wallets-kit/core";
import {
  SEP60_ANNOUNCE_PROVIDER,
  SEP60_REQUEST_PROVIDER,
  type StellarProvider,
  type StellarProviderDetail,
} from "@stellar-wallets-kit/sep60";
import { StellarWalletsKit } from "../sdk/kit.js";
import { getDefaultKitUi } from "../sdk/session.js";
import { isSep60ClaimedLegacy } from "../sdk/sep60.js";
import { getDefaultKit, resetDefaultKit } from "../state/default-instance.js";
import { resetWalletState } from "../state/values.js";
import { connectWallet } from "../controllers.js";
import { installFakeLocalStorage } from "./fake-storage.js";

function fakeModule(productId: string, overrides: Partial<ModuleInterface> = {}): ModuleInterface {
  return {
    moduleType: ModuleType.HOT_WALLET,
    productId,
    productName: productId,
    productUrl: `https://${productId}.example`,
    productIcon: "data:image/png;base64,aWNvbg==",
    isAvailable: () => Promise.resolve(true),
    getAddress: () => Promise.resolve({ address: `G_${productId}` }),
    signTransaction: () => Promise.resolve({ signedTxXdr: "SIGNED_TX" }),
    signAuthEntry: () => Promise.resolve({ signedAuthEntry: "SIGNED_ENTRY" }),
    signMessage: () => Promise.resolve({ signedMessage: "SIGNED_MESSAGE" }),
    getNetwork: () => Promise.resolve({ network: "PUBLIC", networkPassphrase: Networks.PUBLIC }),
    ...overrides,
  };
}

function fakeProvider(): StellarProvider {
  return {
    getAddress: vi.fn().mockResolvedValue({ address: "G_SEP60" }),
    signTransaction: vi.fn().mockResolvedValue({ signedTxXdr: "SIGNED_TX", signerAddress: "G_SEP60" }),
    signAuthEntry: vi.fn().mockResolvedValue({ signedAuthEntry: "SIGNED_ENTRY", signerAddress: "G_SEP60" }),
    signMessage: vi.fn().mockResolvedValue({ signedMessage: "SIGNED_MESSAGE", signerAddress: "G_SEP60" }),
    getNetwork: vi.fn().mockResolvedValue({ network: "PUBLIC", networkPassphrase: Networks.PUBLIC }),
  };
}

function detail(uuid: string, rdns = "com.example.wallet", name = "Announced Wallet"): StellarProviderDetail {
  return {
    info: { uuid, name, icon: "data:image/png;base64,aWNvbg==", rdns },
    provider: fakeProvider(),
  };
}

function announce(value: StellarProviderDetail): void {
  window.dispatchEvent(new CustomEvent(SEP60_ANNOUNCE_PROVIDER, { detail: value }));
}

async function flush(): Promise<void> {
  for (let index = 0; index < 6; index += 1) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

const requestCleanups = new Set<() => void>();

function respondWith(details: StellarProviderDetail[]) {
  const listener = vi.fn(() => {
    for (const value of details) announce(value);
  });
  window.addEventListener(SEP60_REQUEST_PROVIDER, listener);
  requestCleanups.add(() => window.removeEventListener(SEP60_REQUEST_PROVIDER, listener));
  return listener;
}

let restoreStorage: () => void = () => {};
beforeEach(() => {
  restoreStorage = installFakeLocalStorage().restore;
  resetDefaultKit();
  resetWalletState();
  document.body.innerHTML = "";
});

afterEach(() => {
  resetDefaultKit();
  resetWalletState();
  for (const cleanup of requestCleanups) cleanup();
  requestCleanups.clear();
  restoreStorage();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("SEP-60 facade integration", () => {
  it("is completely inactive unless explicitly enabled", async () => {
    const addListener = vi.spyOn(window, "addEventListener");
    StellarWalletsKit.init({ modules: [fakeModule("legacy")], sep60: { enabled: false } });
    expect(addListener.mock.calls.some(([type]) => type === SEP60_ANNOUNCE_PROVIDER)).toBe(false);

    const requests = respondWith([detail("disabled-wallet")]);
    announce(detail("disabled-late-wallet"));
    const wallets = await StellarWalletsKit.refreshSupportedWallets();

    expect(requests).not.toHaveBeenCalled();
    expect(wallets.map(({ id }) => id)).toEqual(["legacy"]);
    expect(getDefaultKit().modules.map(({ productId }) => productId)).toEqual(["legacy"]);
  });

  it("registers announced providers and coalesces concurrent refreshes into one request", async () => {
    StellarWalletsKit.init({ modules: [fakeModule("legacy")], sep60: { enabled: true, settleMs: 0 } });
    const requests = respondWith([detail("shared-request-wallet")]);

    const [first, second] = await Promise.all([
      StellarWalletsKit.refreshSupportedWallets(),
      StellarWalletsKit.refreshSupportedWallets(),
    ]);

    expect(requests).toHaveBeenCalledTimes(1);
    expect(first).toEqual(second);
    expect(first.map(({ id }) => id)).toEqual(["legacy", "com.example.wallet"]);
    expect(getDefaultKit().modules.map(({ productId }) => productId)).toEqual(["legacy", "com.example.wallet"]);
    expect(first[1]?.isAvailable).toBe(true);
    expect(first[1]?.url).toBe("");
    expect(isSep60ClaimedLegacy(getDefaultKit(), "com.example.wallet")).toBe(false);
  });

  it("keeps a registered legacy module and suppresses its unavailable install/open action", async () => {
    StellarWalletsKit.init({
      modules: [fakeModule("app.freighter", { productName: "Varial", isAvailable: () => Promise.resolve(false) })],
      authModal: { hideUnsupportedWallets: false },
      sep60: { enabled: true, settleMs: 0 },
    });
    respondWith([detail("freighter-provider", "app.freighter", "Varial")]);
    const open = vi.spyOn(globalThis, "open").mockImplementation(() => null);

    const wallets = await StellarWalletsKit.refreshSupportedWallets();
    expect(wallets.map(({ id }) => id)).toEqual(["app.freighter"]);
    expect(getDefaultKit().modules.map(({ productId }) => productId)).toEqual(["app.freighter"]);
    expect(isSep60ClaimedLegacy(getDefaultKit(), "app.freighter")).toBe(true);

    await connectWallet(wallets[0], getDefaultKitUi());
    expect(open).not.toHaveBeenCalled();

    const modal = StellarWalletsKit.mountAuthModal();
    modal.promise.catch(() => {});
    await flush();
    expect(document.querySelector('button[aria-label="Install Varial"]')).toBeNull();
    modal.unmount();
    await expect(modal.promise).rejects.toMatchObject({ code: -1 });
  });

  it("lets application mappings claim announcements for custom modules", async () => {
    StellarWalletsKit.init({
      modules: [fakeModule("my-custom-module")],
      sep60: {
        enabled: true,
        settleMs: 0,
        extraRdnsMap: { "COM.Example.Wallet": "my-custom-module" },
      },
    });
    respondWith([detail("custom-claimed")]);

    const wallets = await StellarWalletsKit.refreshSupportedWallets();
    expect(wallets.map(({ id }) => id)).toEqual(["my-custom-module"]);
    expect(isSep60ClaimedLegacy(getDefaultKit(), "my-custom-module")).toBe(true);
    expect(getDefaultKit().modules).toHaveLength(1);
  });

  it("lets an explicit alias take precedence over a canonical product-id claim", async () => {
    StellarWalletsKit.init({
      modules: [fakeModule("app.freighter"), fakeModule("legacy-varial")],
      sep60: {
        enabled: true,
        settleMs: 0,
        extraRdnsMap: { "app.freighter": "legacy-varial" },
      },
    });
    respondWith([detail("aliased-freighter", "app.freighter")]);

    await StellarWalletsKit.refreshSupportedWallets();
    expect(isSep60ClaimedLegacy(getDefaultKit(), "legacy-varial")).toBe(true);
    expect(isSep60ClaimedLegacy(getDefaultKit(), "app.freighter")).toBe(false);
    expect(getDefaultKit().modules.map(({ productId }) => productId)).toEqual(["app.freighter", "legacy-varial"]);
  });

  it("adds a late announcement to an already open picker", async () => {
    StellarWalletsKit.init({ modules: [fakeModule("legacy")], sep60: { enabled: true, settleMs: 0 } });
    const modal = StellarWalletsKit.mountAuthModal();
    modal.promise.catch(() => {});
    await vi.waitFor(() => {
      expect(document.querySelector('button[aria-label="Connect legacy"]')).toBeTruthy();
    });
    expect(document.querySelector('button[aria-label="Connect Announced Wallet"]')).toBeNull();

    const late = detail("late-picker-wallet");
    respondWith([late]);
    announce(late);

    await vi.waitFor(() => {
      expect(document.querySelector('button[aria-label="Connect Announced Wallet"]')).toBeTruthy();
    });
    expect(getDefaultKit().modules.map(({ productId }) => productId)).toEqual(["legacy", "com.example.wallet"]);

    modal.unmount();
    await expect(modal.promise).rejects.toMatchObject({ code: -1 });
  });

  it("deduplicates repeated rdns without conflating distinct canonical identities", async () => {
    StellarWalletsKit.init({ modules: [fakeModule("legacy")], sep60: { enabled: true, settleMs: 0 } });
    respondWith([
      detail("first-provider", "com.example.wallet", "First"),
      detail("second-provider-same-rdns", "com.example.wallet", "Second"),
      detail("distinct-canonical-identity", "com-example.wallet", "Distinct"),
    ]);

    const wallets = await StellarWalletsKit.refreshSupportedWallets();
    expect(wallets.map(({ id }) => id)).toEqual(["legacy", "com.example.wallet", "com-example.wallet"]);
    expect(getDefaultKit().modules.map(({ productId }) => productId)).toEqual([
      "legacy",
      "com.example.wallet",
      "com-example.wallet",
    ]);
  });

  it("does not start discovery when disabled before the lazy import resolves", async () => {
    StellarWalletsKit.init({ modules: [fakeModule("legacy")], sep60: { enabled: true, settleMs: 0 } });
    StellarWalletsKit.init({ modules: [fakeModule("legacy")] });
    const requests = respondWith([detail("disabled-before-import")]);

    const wallets = await StellarWalletsKit.refreshSupportedWallets();
    await flush();
    announce(detail("late-after-disable"));

    expect(wallets.map(({ id }) => id)).toEqual(["legacy"]);
    expect(requests).not.toHaveBeenCalled();
    expect(getDefaultKit().modules.map(({ productId }) => productId)).toEqual(["legacy"]);
  });

  it("reprocesses known providers after repeated enabled initialization replaces modules", async () => {
    StellarWalletsKit.init({ modules: [fakeModule("legacy")], sep60: { enabled: true, settleMs: 0 } });
    respondWith([detail("known-after-reinit")]);
    await StellarWalletsKit.refreshSupportedWallets();
    expect(getDefaultKit().modules.map(({ productId }) => productId)).toEqual(["legacy", "com.example.wallet"]);

    StellarWalletsKit.init({ modules: [fakeModule("legacy")], sep60: { enabled: true, settleMs: 0 } });
    await StellarWalletsKit.refreshSupportedWallets();

    expect(getDefaultKit().modules.map(({ productId }) => productId)).toEqual(["legacy", "com.example.wallet"]);
  });

  it("does not register into a kit disposed during the settle period", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    StellarWalletsKit.init({ modules: [fakeModule("legacy")], sep60: { enabled: true, settleMs: 20 } });
    respondWith([detail("initial-during-settle")]);
    const pending = StellarWalletsKit.refreshSupportedWallets();
    await flush();

    await getDefaultKit().dispose();
    announce(detail("after-dispose"));

    await expect(pending).resolves.toEqual([]);
    expect(getDefaultKit().modules).toEqual([]);
    announce(detail("ignored-after-stop"));
    expect(getDefaultKit().modules).toEqual([]);
  });
});
