import { act, cleanup, render, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Kit, ModuleType, Networks, type ModuleInterface } from "@stellar-wallets-kit/core";
import type { KitConfigWithSep60 } from "@stellar-wallets-kit/kit/types";
import { KitConnectButton, KitProvider, useKit, useSupportedWallets } from "../src/index.js";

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
  cleanup();
  for (const cleanupRequest of requestCleanups) cleanupRequest();
  requestCleanups.clear();
  await Promise.all([...ownedKits].map((kit) => kit.dispose()));
  ownedKits.clear();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("React SEP-60 integration", () => {
  it("discovers in StrictMode, connects through the exact kit modal, and updates late announcements", async () => {
    const announced = providerDetail("react-provider", "com.example.wallet", "React SEP60", "G_REACT_SEP60");
    const requests = respondWith(announced);
    const config: KitConfigWithSep60 = {
      modules: [fakeModule("legacy")],
      sep60: { enabled: true, settleMs: 0 },
    };
    let kitRef: Kit | undefined;

    function Probe() {
      const kit = useKit();
      kitRef = kit;
      const { wallets } = useSupportedWallets();
      return <span data-testid="react-sep60-wallet-count">{wallets.length}</span>;
    }

    const { container, getByTestId } = render(
      <StrictMode>
        <KitProvider config={config}>
          <KitConnectButton />
          <Probe />
        </KitProvider>
      </StrictMode>,
    );
    ownedKits.add(kitRef!);

    await waitFor(() => expect(getByTestId("react-sep60-wallet-count").textContent).toEqual("2"));
    expect(requests).toHaveBeenCalledTimes(1);
    expect(kitRef!.modules.map(({ productId }) => productId)).toEqual(["legacy", "com.example.wallet"]);

    await act(async () => {
      container.querySelector("button")!.click();
    });
    await waitFor(() => expect(document.querySelector('button[aria-label="Connect React SEP60"]')).toBeTruthy());
    await act(async () => {
      document.querySelector<HTMLButtonElement>('button[aria-label="Connect React SEP60"]')!.click();
    });
    await waitFor(() => expect(kitRef!.getSnapshot().activeAddress).toEqual("G_REACT_SEP60"));
    expect(kitRef!.getSnapshot().selectedModuleId).toEqual("com.example.wallet");
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    const late = providerDetail("react-late-provider", "org.late.wallet", "Late React", "G_LATE_REACT");
    respondWith(late);
    await act(async () => announce(late));
    await waitFor(() => expect(getByTestId("react-sep60-wallet-count").textContent).toEqual("3"));
    expect(kitRef!.modules.map(({ productId }) => productId)).toEqual([
      "legacy",
      "com.example.wallet",
      "org.late.wallet",
    ]);
  });

  it("makes discovery inert when the provider-owned kit is disposed", async () => {
    const announced = providerDetail("react-dispose-provider", "com.example.wallet", "React SEP60", "G_REACT");
    respondWith(announced);
    let kitRef: Kit | undefined;

    function Probe() {
      kitRef = useKit();
      const { wallets } = useSupportedWallets();
      return <span data-testid="react-dispose-wallet-count">{wallets.length}</span>;
    }

    const { getByTestId } = render(
      <KitProvider config={{ modules: [fakeModule("legacy")], sep60: { enabled: true, settleMs: 0 } }}>
        <Probe />
      </KitProvider>,
    );
    ownedKits.add(kitRef!);
    await waitFor(() => expect(getByTestId("react-dispose-wallet-count").textContent).toEqual("2"));

    await act(async () => {
      await kitRef!.dispose();
    });
    await act(async () => {
      announce(providerDetail("after-react-dispose", "org.after.wallet", "After Dispose", "G_AFTER"));
      await Promise.resolve();
    });

    expect(kitRef!.modules).toEqual([]);
  });
});
