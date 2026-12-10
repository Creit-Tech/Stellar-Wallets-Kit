import { Networks } from "@stellar-wallets-kit/core";
import { MetaMaskModule } from "./metamask.js";

const vendor = vi.hoisted(() => ({
  getDefaultTransport: vi.fn(),
  isMetamaskInstalled: vi.fn(),
}));

vi.mock("@metamask/multichain-api-client", () => ({
  getDefaultTransport: vendor.getDefaultTransport,
  isMetamaskInstalled: vendor.isMetamaskInstalled,
}));

const modules: MetaMaskModule[] = [];
let notificationListener: ((data: unknown) => void) | undefined;
let removeNotificationListener: ReturnType<typeof vi.fn>;
let transport: any;
let session: any;

async function flushPromises(): Promise<void> {
  for (let i = 0; i < 8; i++) await Promise.resolve();
}

function accountSession(address = "GMETAMASK") {
  return {
    sessionScopes: {
      "stellar:pubnet": {
        accounts: [`stellar:pubnet:${address}`],
        methods: ["signMessage", "signTransaction", "signAuthEntry"],
        notifications: [],
      },
    },
  };
}

function makeTransport() {
  let connected = false;
  notificationListener = undefined;
  removeNotificationListener = vi.fn(() => {
    notificationListener = undefined;
  });
  session = undefined;

  return {
    warmupTimeout: 1000,
    isConnected: vi.fn(() => connected),
    connect: vi.fn(async () => {
      connected = true;
    }),
    disconnect: vi.fn(async () => {
      connected = false;
    }),
    onNotification: vi.fn((listener: (data: unknown) => void) => {
      notificationListener = listener;
      return removeNotificationListener;
    }),
    request: vi.fn(async ({ method, params }: any) => {
      let result: unknown;
      if (method === "wallet_getSession") result = session;
      else if (method === "wallet_createSession") {
        session = accountSession();
        result = session;
      } else if (method === "wallet_revokeSession") {
        session = undefined;
        result = undefined;
      } else if (method === "wallet_invokeMethod") {
        if (params.request.method === "signTransaction") {
          result = { signedTxXdr: "SIGNED_XDR", signerAddress: "GMETAMASK" };
        } else if (params.request.method === "signMessage") {
          result = { signedMessage: "SIGNED_MESSAGE", signerAddress: "GMETAMASK" };
        } else {
          result = { signedAuthEntry: "SIGNED_AUTH", signerAddress: "GMETAMASK" };
        }
      }
      return { id: 1, jsonrpc: "2.0", result };
    }),
  };
}

function makeModule(): MetaMaskModule {
  const module = new MetaMaskModule();
  modules.push(module);
  return module;
}

beforeEach(() => {
  vi.useFakeTimers();
  transport = makeTransport();
  vendor.getDefaultTransport.mockReset().mockReturnValue(transport);
  vendor.isMetamaskInstalled.mockReset().mockResolvedValue(true);
});

afterEach(async () => {
  for (const module of modules.splice(0)) await module.dispose();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("constructor, onChange and SSR availability never instantiate a browser transport", async () => {
  const module = makeModule();
  const cleanup = module.onChange(vi.fn());
  cleanup();

  expect(await module.isAvailable()).toBe(false);
  expect(vendor.isMetamaskInstalled).not.toHaveBeenCalled();
  expect(vendor.getDefaultTransport).not.toHaveBeenCalled();
});

it("availability checks do not initialize the client; wallet operations preserve result shapes", async () => {
  vi.stubGlobal("window", {});
  const module = makeModule();

  expect(await module.isAvailable()).toBe(true);
  expect(vendor.getDefaultTransport).not.toHaveBeenCalled();

  expect(await module.getAddress()).toEqual({ address: "GMETAMASK" });
  expect(vendor.getDefaultTransport).toHaveBeenCalledTimes(1);
  expect(transport.connect).toHaveBeenCalledTimes(1);
  expect(await module.getNetwork()).toEqual({ network: "PUBLIC", networkPassphrase: Networks.PUBLIC });
  expect(await module.signTransaction("XDR")).toEqual({
    signedTxXdr: "SIGNED_XDR",
    signerAddress: "GMETAMASK",
  });

  const invocation = transport.request.mock.calls.find(([request]: any) => request.method === "wallet_invokeMethod");
  expect(invocation[0].params).toMatchObject({
    scope: "stellar:pubnet",
    request: {
      method: "signTransaction",
      params: {
        xdr: "XDR",
        opts: { networkPassphrase: Networks.PUBLIC, address: "GMETAMASK" },
      },
    },
  });

  await module.disconnect();
  expect(transport.request).toHaveBeenCalledWith(expect.objectContaining({ method: "wallet_revokeSession" }));
});

it("account notifications are removable and dispose closes transport without revoking the session", async () => {
  vi.stubGlobal("window", {});
  const module = makeModule();
  const callback = vi.fn();
  const cleanup = module.onChange(callback);

  expect(vendor.getDefaultTransport).not.toHaveBeenCalled();
  await module.getAddress();

  notificationListener?.({ method: "wallet_sessionChanged", params: accountSession("GNEW") });
  await flushPromises();
  expect(callback).toHaveBeenLastCalledWith({
    address: "GNEW",
    network: "PUBLIC",
    networkPassphrase: Networks.PUBLIC,
  });

  cleanup();
  const calls = callback.mock.calls.length;
  notificationListener?.({ method: "wallet_sessionChanged", params: accountSession("GIGNORED") });
  await flushPromises();
  expect(callback).toHaveBeenCalledTimes(calls);

  await module.dispose();
  expect(removeNotificationListener).toHaveBeenCalledTimes(1);
  expect(transport.disconnect).toHaveBeenCalled();
  expect(transport.request).not.toHaveBeenCalledWith(expect.objectContaining({ method: "wallet_revokeSession" }));
});
