import { act, cleanup, render, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeLocalStorage } from "./fake-storage.js";
import { Kit, KitEventType, ModuleType, Networks, type ModuleInterface } from "@stellar-wallets-kit/core";
import { StellarWalletsKit } from "@stellar-wallets-kit/kit/sdk";
import { SwkAppDarkTheme } from "@stellar-wallets-kit/kit/types";
import {
  KitAuthModalTrigger,
  KitConnectButton,
  KitProvider,
  useAddress,
  useKit,
  useKitActions,
  useKitEvent,
  useKitState,
  useNetwork,
  useSupportedWallets,
  useWallet,
} from "../src/index.js";

let restoreStorage: () => void = () => {};
beforeEach(() => {
  restoreStorage = installFakeLocalStorage().restore;
});
afterEach(() => {
  restoreStorage();
});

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

function probe(onState: (s: { address: string | undefined; wallet: string | undefined }) => void): void {
  function Probe() {
    const address = useAddress();
    const wallet = useWallet();
    const snapshot = useKitState();
    onState({ address, wallet: wallet?.productId, network: snapshot.selectedNetwork } as any);
    return null;
  }
  render(
    <KitProvider config={{ modules: [fakeModule("a")], selectedWalletId: "a" }}>
      <Probe />
    </KitProvider>,
  );
}

describe("KitProvider + hooks", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("provides the scoped instance to useKit()", () => {
    let observed: Kit | undefined;
    render(
      <KitProvider config={{ modules: [fakeModule("a")] }}>
        <ProbeCapture onCapture={(k) => (observed = k)} />
      </KitProvider>,
    );
    expect(observed).toBeInstanceOf(Kit);
  });

  it("exposes state snapshots through useSyncExternalStore", async () => {
    const seen: Array<string | undefined> = [];
    act(() => {
      probe((s) => seen.push(s.address));
    });
    // selectedWalletId is set in config; the address is not connected yet.
    expect(seen.at(-1)).toEqual(undefined);
  });

  it("reflects wallet callbacks outside render", async () => {
    const seen: Array<string | undefined> = [];
    let kitRef: Kit | undefined;
    function Probe() {
      const address = useAddress();
      const kit = useKit();
      kitRef = kit;
      seen.push(address);
      return null;
    }
    render(
      <KitProvider config={{ modules: [fakeModule("a")] }}>
        <Probe />
      </KitProvider>,
    );

    await act(async () => {
      kitRef!.setWallet("a");
      await kitRef!.fetchAddress();
    });

    expect(seen.at(-1)).toEqual("G_a");
  });

  it("useKitEvent subscribes and cleans up on unmount", async () => {
    const handler = vi.fn();
    let kitRef: Kit | undefined;
    function Probe() {
      const kit = useKit();
      kitRef = kit;
      useKitEvent(KitEventType.WALLET_SELECTED, handler);
      return null;
    }
    const { unmount } = render(
      <KitProvider config={{ modules: [fakeModule("a"), fakeModule("b")] }}>
        <Probe />
      </KitProvider>,
    );

    await act(async () => {
      kitRef!.setWallet("a");
    });
    expect(handler).toHaveBeenCalledTimes(1);

    unmount();
    await act(async () => {
      kitRef!.setWallet("b");
    });
    // After unmount, no further callbacks (subscription cleaned up).
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("StrictMode does not duplicate state or leak subscriptions", async () => {
    const handler = vi.fn();
    const seen: Array<string | undefined> = [];
    let kitRef: Kit | undefined;
    function Probe() {
      const kit = useKit();
      kitRef = kit;
      const address = useAddress();
      seen.push(address);
      useKitEvent(KitEventType.WALLET_SELECTED, handler);
      return null;
    }
    render(
      <StrictMode>
        <KitProvider config={{ modules: [fakeModule("a")] }}>
          <Probe />
        </KitProvider>
      </StrictMode>,
    );

    const before = handler.mock.calls.length;
    await act(async () => {
      kitRef!.setWallet("a");
      await kitRef!.fetchAddress();
    });

    // The event fired exactly once despite StrictMode's double effects.
    expect(handler.mock.calls.length - before).toEqual(1);
    expect(seen.at(-1)).toEqual("G_a");
  });

  it("useKitActions delegates to the scoped instance", async () => {
    let actions: ReturnType<typeof useKitActions> | undefined;
    let kitRef: Kit | undefined;
    function Probe() {
      const kit = useKit();
      kitRef = kit;
      actions = useKitActions();
      return null;
    }
    render(
      <KitProvider config={{ modules: [fakeModule("a")], network: Networks.TESTNET }}>
        <Probe />
      </KitProvider>,
    );

    await act(async () => {
      actions!.setWallet("a");
      const { address } = await actions!.fetchAddress();
      expect(address).toEqual("G_a");
      const signed = await actions!.signTransaction("TX");
      expect(signed.signedTxXdr).toEqual("SIGNED");
    });
    expect(kitRef!.getSnapshot().selectedNetwork).toEqual(Networks.TESTNET);
  });

  it("reuses the default kit when no props are passed (no hidden second store)", () => {
    let observed: Kit | undefined;
    render(
      <KitProvider>
        <ProbeCapture onCapture={(k) => (observed = k)} />
      </KitProvider>,
    );
    StellarWalletsKit.init({ modules: [fakeModule("facade")] });
    expect(observed).toBe(StellarWalletsKit.instance);
  });

  it("discovers after provider configuration in non-StrictMode", async () => {
    function WalletsProbe() {
      const { wallets } = useSupportedWallets();
      return <span data-testid="wallet-count">{wallets.length}</span>;
    }
    const { getByTestId } = render(
      <KitProvider config={{ modules: [fakeModule("configured")] }}>
        <WalletsProbe />
      </KitProvider>,
    );
    await waitFor(() => expect(getByTestId("wallet-count").textContent).toEqual("1"));
  });

  it("uses the configured kit for mounted buttons and modals", async () => {
    function AddressProbe() {
      return <span data-testid="mounted-address">{useAddress() ?? "none"}</span>;
    }
    function WalletsProbe() {
      const { wallets } = useSupportedWallets();
      return <span data-testid="mounted-wallet-count">{wallets.length}</span>;
    }
    const { container, getByTestId } = render(
      <KitProvider config={{ modules: [fakeModule("a")] }}>
        <KitConnectButton />
        <WalletsProbe />
        <AddressProbe />
      </KitProvider>,
    );
    await waitFor(() => expect(getByTestId("mounted-wallet-count").textContent).toEqual("1"));
    container.querySelector("button")!.click();
    await waitFor(() => expect(document.querySelector('button[aria-label="Connect A"]')).toBeTruthy());
    await act(async () => {
      document.querySelector<HTMLButtonElement>('button[aria-label="Connect A"]')!.click();
    });
    await waitFor(() => expect(getByTestId("mounted-address").textContent).toEqual("G_a"));
    expect(StellarWalletsKit.instance.getSnapshot().activeAddress).not.toEqual("G_a");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("applies the provider theme to its mounted button and modal", async () => {
    const theme = { ...SwkAppDarkTheme, background: "#101010", primary: "#123456" };
    const { container } = render(
      <KitProvider config={{ modules: [fakeModule("a")] }} theme={theme}>
        <KitConnectButton />
      </KitProvider>,
    );

    const buttonHost = container.querySelector<HTMLElement>("[data-stellar-wallets-kit-button]")!;
    await waitFor(() => expect(buttonHost.style.getPropertyValue("--swk-primary")).toEqual("#123456"));

    await act(async () => {
      container.querySelector("button")!.click();
    });
    await waitFor(() => expect(document.querySelector("[data-swk-dialog]")).toBeTruthy());

    const modalWrapper = document.querySelector("[data-swk-dialog]")?.closest(".stellar-wallets-kit")
      ?.parentElement as HTMLElement;
    expect(modalWrapper.style.getPropertyValue("--swk-background")).toEqual("#101010");
    expect(modalWrapper.style.getPropertyValue("--swk-primary")).toEqual("#123456");

    await act(async () => {
      document.querySelector<HTMLButtonElement>('button[aria-label="Close wallet dialog"]')!.click();
    });
    await waitFor(() => expect(document.querySelector("[data-swk-dialog]")).toBeNull());
  });

  it("StrictMode modal triggers leave one mount and clean up on unmount", async () => {
    vi.useFakeTimers();
    const kit = new Kit({
      modules: [fakeModule("a", { isAvailable: () => new Promise<boolean>(() => {}) })],
    });
    const rendered = render(
      <StrictMode>
        <KitProvider kit={kit}>
          <KitAuthModalTrigger onResolved={vi.fn()} />
        </KitProvider>
      </StrictMode>,
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    rendered.unmount();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await vi.advanceTimersByTimeAsync(1100);
    expect(vi.getTimerCount()).toEqual(0);
  });

  it("uses a newly supplied kit prop instead of retaining the first instance", () => {
    const first = new Kit({ modules: [fakeModule("first")], network: Networks.PUBLIC });
    const second = new Kit({ modules: [fakeModule("second")], network: Networks.TESTNET });
    function NetworkProbe() {
      return <span data-testid="provider-network">{useNetwork()}</span>;
    }
    const rendered = render(
      <KitProvider kit={first}>
        <NetworkProbe />
      </KitProvider>,
    );
    expect(rendered.getByTestId("provider-network").textContent).toEqual(Networks.PUBLIC);
    rendered.rerender(
      <KitProvider kit={second}>
        <NetworkProbe />
      </KitProvider>,
    );
    expect(rendered.getByTestId("provider-network").textContent).toEqual(Networks.TESTNET);
  });

  it("hydrates a restored session without server/client text mismatches", async () => {
    globalThis.localStorage?.setItem("@StellarWalletsKit/activeAddress", "GPERSISTED");
    globalThis.localStorage?.setItem("@StellarWalletsKit/selectedModuleId", "a");
    const onRecoverableError = vi.fn();
    function AddressProbe() {
      return <span>{useAddress() ?? "none"}</span>;
    }
    const element = (
      <KitProvider config={{ modules: [fakeModule("a")], persistSession: true }}>
        <AddressProbe />
      </KitProvider>
    );
    const host = document.createElement("div");
    document.body.appendChild(host);
    host.innerHTML = renderToString(element);
    expect(host.textContent).toEqual("none");

    render(element, { container: host, hydrate: true, onRecoverableError });
    expect(onRecoverableError).not.toHaveBeenCalled();
    await waitFor(() => expect(host.textContent).toEqual("GPERSISTED"));
    host.remove();
  });
});

function ProbeCapture({ onCapture }: { onCapture: (kit: Kit) => void }) {
  const kit = useKit();
  onCapture(kit);
  return null;
}
