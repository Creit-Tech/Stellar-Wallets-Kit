import { Kit, createMemoryStorage } from "@stellar-wallets-kit/core";
import { WalletConnectModule } from "./wallet-connect.js";

const vendor = vi.hoisted(() => ({
  init: vi.fn(),
  createAppKit: vi.fn(),
}));

vi.mock("@walletconnect/sign-client", () => ({ SignClient: { init: vendor.init } }));
vi.mock("@reown/appkit/core", () => ({ createAppKit: vendor.createAppKit }));
vi.mock("@reown/appkit/networks", () => ({ mainnet: { id: 1 } }));

const modules: WalletConnectModule[] = [];

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

async function flushPromises(): Promise<void> {
  for (let i = 0; i < 8; i++) await Promise.resolve();
}

function makeClient() {
  const listeners = new Map<string, Set<(event: any) => void>>();
  return {
    on: vi.fn((event: string, listener: (event: any) => void) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(listener);
    }),
    off: vi.fn((event: string, listener: (event: any) => void) => {
      listeners.get(event)?.delete(listener);
    }),
    emit(event: string, payload: unknown): void {
      for (const listener of [...(listeners.get(event) ?? [])]) listener(payload);
    },
    session: { values: [] },
    disconnect: vi.fn().mockResolvedValue(undefined),
    connect: vi.fn(),
    request: vi.fn(),
    core: {
      relayer: {
        transportClose: vi.fn().mockResolvedValue(undefined),
        subscriber: { stop: vi.fn().mockResolvedValue(undefined) },
      },
      heartbeat: { stop: vi.fn() },
    },
  };
}

function makeModal() {
  return {
    open: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
  };
}

function makeModule(): WalletConnectModule {
  const module = new WalletConnectModule({
    projectId: "project-id",
    metadata: { name: "Test", description: "Test", url: "https://app.example", icons: [] },
  });
  modules.push(module);
  return module;
}

let client: ReturnType<typeof makeClient>;
let modal: ReturnType<typeof makeModal>;

beforeEach(() => {
  vi.useFakeTimers();
  client = makeClient();
  modal = makeModal();
  vendor.init.mockReset().mockResolvedValue(client);
  vendor.createAppKit.mockReset().mockReturnValue(modal);
});

afterEach(async () => {
  for (const module of modules.splice(0)) await module.dispose();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("does not initialize in the constructor or during SSR availability checks", async () => {
  const module = makeModule();
  expect(vendor.init).not.toHaveBeenCalled();
  expect(vendor.createAppKit).not.toHaveBeenCalled();
  expect(await module.isAvailable()).toBe(false);
  expect(await module.isPlatformWrapper()).toBe(false);
  expect(vendor.init).not.toHaveBeenCalled();
});

it("shares lazy initialization and disposes listeners, modal and relay resources", async () => {
  vi.stubGlobal("window", {});
  const module = makeModule();

  await Promise.all([module.runChecks(), module.isAvailable()]);
  expect(module.initiated).toBe(true);
  expect(vendor.init).toHaveBeenCalledTimes(1);
  expect(vendor.createAppKit).toHaveBeenCalledTimes(1);

  await module.dispose();
  expect(module.initiated).toBe(false);
  expect(module.signClient).toBeUndefined();
  expect(module.modal).toBeUndefined();
  expect(client.off).toHaveBeenCalledTimes(2);
  expect(modal.close).toHaveBeenCalledTimes(1);
  expect(client.core.relayer.transportClose).toHaveBeenCalledTimes(1);
  expect(client.core.relayer.subscriber.stop).toHaveBeenCalledTimes(1);
  expect(client.core.heartbeat.stop).toHaveBeenCalledTimes(1);
});

it("cleans a partially initialized client and allows retry after AppKit failure", async () => {
  vi.stubGlobal("window", {});
  const module = makeModule();
  vendor.createAppKit.mockImplementationOnce(() => {
    throw new Error("AppKit failed");
  });

  expect(await module.isAvailable()).toBe(false);
  expect(module.initiated).toBe(false);
  expect(client.core.relayer.transportClose).toHaveBeenCalledTimes(1);

  expect(await module.isAvailable()).toBe(true);
  expect(vendor.init).toHaveBeenCalledTimes(2);
  expect(vendor.createAppKit).toHaveBeenCalledTimes(2);
});

it("disposal wins a race with pending SignClient initialization", async () => {
  vi.stubGlobal("window", {});
  const module = makeModule();
  const pending = deferred<typeof client>();
  vendor.init.mockReturnValue(pending.promise);

  const available = module.isAvailable();
  await vi.waitFor(() => expect(vendor.init).toHaveBeenCalledTimes(1));

  const disposing = module.dispose();
  pending.resolve(client);
  await disposing;

  expect(await available).toBe(false);
  expect(vendor.createAppKit).not.toHaveBeenCalled();
  expect(client.core.relayer.transportClose).toHaveBeenCalledTimes(1);
  expect(module.signClient).toBeUndefined();
});

it("remote session deletion updates kit state without recursively disconnecting the client", async () => {
  vi.stubGlobal("window", {});
  const module = makeModule();
  let paths = [{ publicKey: "GACCOUNT", topic: "topic-1" }];
  const context = {
    getWcSessionPaths: () => paths,
    setWcSessionPaths: vi.fn((next) => {
      paths = next;
    }),
    disconnect: vi.fn().mockResolvedValue(undefined),
  };
  module.attach(context as any);
  await module.runChecks();

  client.emit("session_delete", { topic: "topic-1" });
  await flushPromises();

  expect(paths).toEqual([]);
  expect(context.disconnect).toHaveBeenCalledTimes(1);
  expect(client.disconnect).not.toHaveBeenCalled();
});

it("kit disconnect closes the last session instead of waiting on itself", async () => {
  vi.stubGlobal("window", {});
  const module = makeModule();
  const kit = new Kit({ storage: createMemoryStorage(), modules: [module], selectedWalletId: "wallet_connect" });
  await module.runChecks();
  client.session.values = [{ topic: "topic-1" }] as any;
  module["context"]!.setWcSessionPaths([{ publicKey: "GACCOUNT", topic: "topic-1" }]);

  const outcome = Promise.race([
    kit.disconnect().then(() => "done"),
    new Promise((resolve) => setTimeout(() => resolve("hung"), 1000)),
  ]);
  await vi.advanceTimersByTimeAsync(1000);

  expect(await outcome).toBe("done");
  expect(client.disconnect).toHaveBeenCalledWith(expect.objectContaining({ topic: "topic-1" }));
  expect(module["context"]?.getWcSessionPaths() ?? []).toEqual([]);
  kit.dispose?.();
});

it("closing the last session ends it once and disconnects the kit", async () => {
  vi.stubGlobal("window", {});
  const module = makeModule();
  const kit = new Kit({ storage: createMemoryStorage(), modules: [module], selectedWalletId: "wallet_connect" });
  await module.runChecks();
  client.session.values = [{ topic: "topic-1" }] as any;
  // A topic that is gone makes the real client reject a second disconnect.
  client.disconnect.mockImplementation(async ({ topic }: { topic: string }) => {
    if (!client.session.values.some((session: any) => session.topic === topic)) throw new Error("No matching key");
    client.session.values = client.session.values.filter((session: any) => session.topic !== topic);
  });
  module["context"]!.setWcSessionPaths([{ publicKey: "GACCOUNT", topic: "topic-1" }]);

  const outcome = Promise.race([
    module.closeSession("topic-1").then(() => "done"),
    new Promise((resolve) => setTimeout(() => resolve("hung"), 1000)),
  ]);
  await vi.advanceTimersByTimeAsync(1000);

  expect(await outcome).toBe("done");
  expect(client.disconnect).toHaveBeenCalledTimes(1);
  expect(module["context"]?.getWcSessionPaths() ?? []).toEqual([]);
  await kit.dispose();
});
