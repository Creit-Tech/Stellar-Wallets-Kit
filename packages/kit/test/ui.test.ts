// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Kit, ModuleType, Networks, type ModuleInterface } from "@stellar-wallets-kit/core";
import { getKitUi } from "../sdk/session.js";
import { getDefaultKit } from "../state/default-instance.js";
import { SwkAppDarkTheme, SwkAppLightTheme, type SwkAppTheme } from "../types/index.js";

function fakeModule(productId: string, overrides: Partial<ModuleInterface> = {}): ModuleInterface {
  return {
    moduleType: ModuleType.HOT_WALLET,
    productId,
    productName: productId,
    productUrl: `https://${productId}.example`,
    productIcon: "icon",
    isAvailable: () => Promise.resolve(true),
    getAddress: () => Promise.resolve({ address: `G_${productId}` }),
    signTransaction: () => Promise.resolve({ signedTxXdr: "SIGNED" }),
    signAuthEntry: () => Promise.resolve({ signedAuthEntry: "SIGNED" }),
    signMessage: () => Promise.resolve({ signedMessage: "SIGNED" }),
    getNetwork: () => Promise.resolve({ network: "PUBLIC", networkPassphrase: Networks.PUBLIC }),
    ...overrides,
  };
}

async function flush(): Promise<void> {
  for (let index = 0; index < 5; index += 1) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

beforeEach(() => {
  document.documentElement.style.removeProperty("--swk-background");
  document.body.innerHTML = "";
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("KitUi DOM lifecycle", () => {
  it("connects through the scoped kit and removes the resolved modal", async () => {
    const kit = new Kit({ modules: [fakeModule("scoped")] });
    const ui = getKitUi(kit);
    const handle = ui.mountAuthModal();
    await flush();

    const choice = document.querySelector<HTMLButtonElement>('button[aria-label="Connect scoped"]');
    expect(choice).toBeTruthy();
    choice!.click();
    await expect(handle.promise).resolves.toEqual({ address: "G_scoped" });
    expect(kit.getSnapshot().activeAddress).toEqual("G_scoped");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(getDefaultKit().modules).toHaveLength(0);
    expect(getDefaultKit().getSnapshot().activeAddress).toEqual(undefined);
  });

  it("does not lose a close event emitted during discovery", async () => {
    vi.useFakeTimers();
    const never = () => new Promise<boolean>(() => {});
    const kit = new Kit({ modules: [fakeModule("slow", { isAvailable: never })] });
    const handle = getKitUi(kit).mountAuthModal();
    kit.events.close.next();

    await expect(handle.promise).rejects.toMatchObject({ code: -1 });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.body.querySelector(".stellar-wallets-kit")).toBeNull();
    await vi.advanceTimersByTimeAsync(1100);
    expect(vi.getTimerCount()).toEqual(0);
  });

  it("settles replaced and cancelled auth requests and is StrictMode-safe", async () => {
    vi.useFakeTimers();
    const never = () => new Promise<boolean>(() => {});
    const kit = new Kit({ modules: [fakeModule("slow", { isAvailable: never })] });
    const ui = getKitUi(kit);
    const first = ui.mountAuthModal();
    const second = ui.mountAuthModal();

    await expect(first.promise).rejects.toMatchObject({ code: -1 });
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    second.unmount();
    await expect(second.promise).rejects.toMatchObject({ code: -1 });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await vi.advanceTimersByTimeAsync(2100);
  });

  it("supports out-of-order, idempotent button unmounts", () => {
    const kit = new Kit({ modules: [fakeModule("a")] });
    const ui = getKitUi(kit);
    const container = document.createElement("div");
    document.body.appendChild(container);
    const first = ui.mountButton(container, { children: "first" });
    const second = ui.mountButton(container, { children: "second" });

    expect(container.textContent).toContain("second");
    first.unmount();
    expect(container.textContent).toContain("second");
    second.unmount();
    second.unmount();
    expect(container.textContent).toEqual("");
  });

  it("updates mounted themes without touching the document root and restores caller styles", async () => {
    const kit = new Kit({ modules: [fakeModule("a")] });
    const ui = getKitUi(kit);
    const container = document.createElement("div");
    container.style.setProperty("--swk-background", "original");
    document.body.appendChild(container);
    const handle = ui.mountButton(container);

    ui.setTheme(SwkAppDarkTheme);
    await flush();
    expect(container.style.getPropertyValue("--swk-background")).toEqual(SwkAppDarkTheme.background);
    expect(document.documentElement.style.getPropertyValue("--swk-background")).toEqual("");
    handle.unmount();
    expect(container.style.getPropertyValue("--swk-background")).toEqual("original");
  });

  it("supports legacy custom themes without retaining optional SDS variables", async () => {
    const kit = new Kit({ modules: [fakeModule("a")] });
    const ui = getKitUi(kit);
    const container = document.createElement("div");
    container.style.setProperty("--swk-focus-ring", "original-focus");
    document.body.appendChild(container);
    const handle = ui.mountButton(container);

    ui.setTheme(SwkAppDarkTheme);
    await flush();
    expect(container.style.getPropertyValue("--swk-primary-hover")).toEqual(SwkAppDarkTheme["primary-hover"]);
    expect(container.style.getPropertyValue("--swk-font-monospace")).toEqual(SwkAppDarkTheme["font-monospace"]);

    const legacyTheme: SwkAppTheme = { ...SwkAppLightTheme };
    const optionalKeys = ["primary-hover", "focus-ring", "success", "overlay", "font-monospace"] as const;
    for (const key of optionalKeys) delete legacyTheme[key];
    ui.setTheme(legacyTheme);
    await flush();

    for (const key of optionalKeys) {
      expect(container.style.getPropertyValue(`--swk-${key}`)).toEqual("");
    }

    handle.unmount();
    expect(container.style.getPropertyValue("--swk-focus-ring")).toEqual("original-focus");
    expect(container.style.getPropertyValue("--swk-primary-hover")).toEqual("");
  });

  it("actually filters unsupported wallets", async () => {
    const kit = new Kit({ modules: [fakeModule("unavailable", { isAvailable: () => Promise.resolve(false) })] });
    const ui = getKitUi(kit);
    ui.signals.hideUnsupportedWallets.value = true;
    const handle = ui.mountAuthModal();
    handle.promise.catch(() => {});
    await flush();

    expect(document.querySelector('button[aria-label="Install unavailable"]')).toBeNull();
    ui.signals.hideUnsupportedWallets.value = false;
    await flush();
    expect(document.querySelector('button[aria-label="Install unavailable"]')).toBeTruthy();
    handle.unmount();
    await expect(handle.promise).rejects.toMatchObject({ code: -1 });
  });

  it("does not apply a late address after the user cancels a connection", async () => {
    let started = false;
    let finish: (value: { address: string }) => void = () => {};
    const module = fakeModule("pending", {
      getAddress: () => {
        started = true;
        return new Promise<{ address: string }>((resolve) => {
          finish = resolve;
        });
      },
    });
    const kit = new Kit({ modules: [module] });
    const handle = getKitUi(kit).mountAuthModal();
    await flush();
    document.querySelector<HTMLButtonElement>('button[aria-label="Connect pending"]')!.click();
    expect(started).toEqual(true);
    handle.unmount();
    await expect(handle.promise).rejects.toMatchObject({ code: -1 });

    finish({ address: "G_LATE" });
    await flush();
    expect(kit.getSnapshot().activeAddress).toEqual(undefined);
  });

  it("disconnects from the scoped profile and removes its modal", async () => {
    const kit = new Kit({ modules: [fakeModule("scoped")] });
    kit.setWallet("scoped");
    await kit.fetchAddress();
    const handle = getKitUi(kit).mountProfileModal();
    expect(handle).toBeTruthy();
    await handle.promise;
    document.querySelector<HTMLButtonElement>('button[aria-label="Disconnect wallet"]')!.click();
    await handle.closed;

    expect(kit.getSnapshot().activeAddress).toEqual(undefined);
    expect(kit.getSnapshot().selectedModuleId).toEqual(undefined);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(getDefaultKit().getSnapshot().activeAddress).toEqual(undefined);
  });

  it("closes on Escape and disposes all resources, allowing a fresh session", async () => {
    vi.useFakeTimers();
    const never = () => new Promise<boolean>(() => {});
    const kit = new Kit({ modules: [fakeModule("slow", { isAvailable: never })] });
    const ui = getKitUi(kit);
    const buttonHost = document.createElement("div");
    document.body.appendChild(buttonHost);
    ui.mountButton(buttonHost);
    const modal = ui.mountAuthModal();
    document
      .querySelector('[role="dialog"]')!
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

    await expect(modal.promise).rejects.toMatchObject({ code: -1 });
    ui.dispose();
    expect(document.querySelector(".stellar-wallets-kit")).toBeNull();
    expect(getKitUi(kit)).not.toBe(ui);
    await vi.advanceTimersByTimeAsync(1100);
  });
});
