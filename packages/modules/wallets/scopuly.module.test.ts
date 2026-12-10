import { expect } from "vitest";
import { Networks } from "@stellar-wallets-kit/core";
import { ScopulyModule } from "./scopuly.js";

const g = globalThis as any;

type ProviderChange = {
  address: string;
  isConnected: boolean;
  network: string;
  networkPassphrase: string;
  changed: Array<"address" | "isConnected" | "network" | "networkPassphrase">;
};

type FakeProvider = ReturnType<typeof makeProvider>;

interface FakeWindow extends EventTarget {
  scopuly?: FakeProvider;
}

function makeWindow(): FakeWindow {
  const win = new EventTarget() as FakeWindow;
  g.window = win;
  return win;
}

function clearWindow(): void {
  delete g.window;
}

function makeProvider(platform: "mobile" | "extension" | "unknown" = "mobile") {
  let changeListener: ((event: ProviderChange) => void) | undefined;
  const calls = {
    requestAccess: 0,
    getAddress: 0,
    disconnect: 0,
  };

  return {
    isScopuly: true,
    platform,
    calls,
    emitChange(event: ProviderChange): void {
      changeListener?.(event);
    },
    isConnected: () => Promise.resolve({ isConnected: true }),
    requestAccess: () => {
      calls.requestAccess += 1;
      return Promise.resolve({ address: "GACCESS" });
    },
    getAddress: () => {
      calls.getAddress += 1;
      return Promise.resolve({ address: "GADDRESS" });
    },
    getPublicKey: () => Promise.resolve("GPUBLIC"),
    getNetwork: () => Promise.resolve({ network: "PUBLIC", networkPassphrase: Networks.PUBLIC }),
    signTransaction: () => Promise.resolve({ signedTxXdr: "", signedXDR: "SIGNED_XDR", signerAddress: "GSIGNER" }),
    signAndSubmitTransaction: () => Promise.resolve({ status: "success" as const, hash: "TX_HASH" }),
    signMessage: () => Promise.resolve({ signedMessage: "SIGNED_MESSAGE", signerAddress: "GSIGNER" }),
    signAuthEntry: () => Promise.resolve({ signedAuthEntry: "SIGNED_AUTH", signerAddress: "GSIGNER" }),
    disconnect: () => {
      calls.disconnect += 1;
      return Promise.resolve();
    },
    onChange(listener: (event: ProviderChange) => void): () => void {
      changeListener = listener;
      return () => {
        if (changeListener === listener) changeListener = undefined;
      };
    },
    removeListener(listener: (event: ProviderChange) => void): void {
      if (changeListener === listener) changeListener = undefined;
    },
  };
}

it("isAvailable(): returns false without a browser window", async () => {
  clearWindow();
  expect(await new ScopulyModule().isAvailable()).toEqual(false);
});

it("isAvailable(): waits for the Scopuly mobile provider initialization event", async () => {
  const win = makeWindow();

  try {
    const module = new ScopulyModule();
    const pending = module.isAvailable();

    win.scopuly = makeProvider();
    win.dispatchEvent(new Event("scopuly#initialized"));

    expect(await pending).toEqual(true);
    expect(await module.isPlatformWrapper()).toEqual(true);
  } finally {
    clearWindow();
  }
});

it("isAvailable(): detects an injected Scopuly browser extension", async () => {
  const win = makeWindow();
  win.scopuly = makeProvider("extension");

  try {
    const module = new ScopulyModule();

    expect(await module.isAvailable()).toEqual(true);
    expect(await module.isPlatformWrapper()).toEqual(false);
  } finally {
    clearWindow();
  }
});

it("isAvailable(): waits for the Scopuly browser extension initialization event", async () => {
  const win = makeWindow();

  try {
    const module = new ScopulyModule();
    const pending = module.isAvailable();

    win.scopuly = makeProvider("extension");
    win.dispatchEvent(new Event("scopuly#initialized"));

    expect(await pending).toEqual(true);
    expect(await module.isPlatformWrapper()).toEqual(false);
  } finally {
    clearWindow();
  }
});

it("isAvailable(): rejects an unsupported Scopuly platform", async () => {
  const win = makeWindow();
  win.scopuly = makeProvider("unknown");

  try {
    expect(await new ScopulyModule().isAvailable()).toEqual(false);
  } finally {
    clearWindow();
  }
});

it("isAvailable(): returns false when the provider is not injected before the timeout", async () => {
  makeWindow();

  try {
    expect(await new ScopulyModule().isAvailable()).toEqual(false);
  } finally {
    clearWindow();
  }
});

it("onChange(): subscribes when the provider is injected after module initialization", () => {
  const win = makeWindow();
  const provider = makeProvider();

  try {
    let address: string | undefined;
    const module = new ScopulyModule();

    module.onChange((event) => (address = event.address));
    win.scopuly = provider;
    win.dispatchEvent(new Event("scopuly#initialized"));
    provider.emitChange({
      address: "GINITIALIZED",
      isConnected: true,
      network: "PUBLIC",
      networkPassphrase: Networks.PUBLIC,
      changed: ["address"],
    });

    expect(address).toEqual("GINITIALIZED");
  } finally {
    clearWindow();
  }
});

it("getAddress(): requests access unless explicitly skipped", async () => {
  const win = makeWindow();
  const provider = makeProvider();
  win.scopuly = provider;

  try {
    const module = new ScopulyModule();

    expect(await module.getAddress()).toEqual({ address: "GACCESS" });
    expect(await module.getAddress({ skipRequestAccess: true })).toEqual({ address: "GADDRESS" });
    expect(provider.calls.requestAccess).toEqual(1);
    expect(provider.calls.getAddress).toEqual(1);
  } finally {
    clearWindow();
  }
});

it("provider methods: delegate supported signing, network, change, and disconnect flows", async () => {
  const win = makeWindow();
  const provider = makeProvider();
  win.scopuly = provider;

  try {
    const module = new ScopulyModule();
    let changeEvent: { address: string; network: string; networkPassphrase: string } | undefined;

    module.onChange((event) => (changeEvent = event));
    provider.emitChange({
      address: "GCHANGED",
      isConnected: true,
      network: "PUBLIC",
      networkPassphrase: Networks.PUBLIC,
      changed: ["address"],
    });

    expect(changeEvent).toEqual({
      address: "GCHANGED",
      network: "PUBLIC",
      networkPassphrase: Networks.PUBLIC,
    });
    expect(await module.signTransaction("XDR")).toEqual({
      signedTxXdr: "SIGNED_XDR",
      signerAddress: "GSIGNER",
    });
    expect(await module.signAndSubmitTransaction("XDR")).toEqual({ status: "success" });
    expect(await module.signAuthEntry("AUTH")).toEqual({
      signedAuthEntry: "SIGNED_AUTH",
      signerAddress: "GSIGNER",
    });
    expect(await module.signMessage("MESSAGE")).toEqual({
      signedMessage: "SIGNED_MESSAGE",
      signerAddress: "GSIGNER",
    });
    expect(await module.getNetwork()).toEqual({ network: "PUBLIC", networkPassphrase: Networks.PUBLIC });

    await module.disconnect();
    expect(provider.calls.disconnect).toEqual(1);
  } finally {
    clearWindow();
  }
});

it("signTransaction(): rejects an empty provider result", async () => {
  const win = makeWindow();
  const provider = makeProvider();
  provider.signTransaction = () => Promise.resolve({ signedTxXdr: "", signedXDR: "", signerAddress: "GSIGNER" });
  win.scopuly = provider;

  try {
    const error = await new ScopulyModule().signTransaction("XDR").then(
      () => undefined,
      (reason) => reason,
    );

    expect(error).toEqual({
      code: -3,
      message: "Scopuly returned an empty signed transaction.",
      ext: undefined,
    });
  } finally {
    clearWindow();
  }
});
