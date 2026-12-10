import { TrezorModule } from "./trezor.js";

const vendor = vi.hoisted(() => ({
  init: vi.fn(),
  dispose: vi.fn(),
  stellarGetAddress: vi.fn(),
  stellarSignTransaction: vi.fn(),
}));

vi.mock("@trezor/connect-web", () => ({ default: vendor }));

const params = { appName: "Test app", appUrl: "https://app.example", email: "test@example.com" };
const modules: TrezorModule[] = [];

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeModule(): TrezorModule {
  const module = new TrezorModule(params);
  modules.push(module);
  return module;
}

beforeEach(() => {
  vi.useFakeTimers();
  vendor.init.mockReset().mockResolvedValue(undefined);
  vendor.dispose.mockReset();
  vendor.stellarGetAddress.mockReset().mockResolvedValue({
    success: true,
    payload: { address: "GTREZOR" },
  });
  vendor.stellarSignTransaction.mockReset();
});

afterEach(() => {
  for (const module of modules.splice(0)) module.dispose();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("constructor and SSR availability are side-effect free", async () => {
  const module = makeModule();
  expect(vendor.init).not.toHaveBeenCalled();
  expect(await module.isAvailable()).toBe(false);
  expect(vendor.init).not.toHaveBeenCalled();
});

it("initializes lazily once for concurrent operations and detaches the vendor", async () => {
  vi.stubGlobal("window", {});
  const module = makeModule();
  const address = module.getAddress({ path: "m/44'/148'/0'" });
  const available = module.isAvailable();

  expect(await address).toEqual({ address: "GTREZOR" });
  expect(await available).toBe(true);
  expect(vendor.init).toHaveBeenCalledTimes(1);
  expect(vendor.stellarGetAddress).toHaveBeenCalledWith({ path: "m/44'/148'/0'", showOnTrezor: false });

  module.detach();
  expect(vendor.dispose).toHaveBeenCalledTimes(1);
});

it("a failed initialization cleans up and can be retried", async () => {
  vi.stubGlobal("window", {});
  const module = makeModule();
  vendor.init.mockRejectedValueOnce(new Error("init failed"));

  expect(await module.isAvailable()).toBe(false);
  expect(vendor.dispose).toHaveBeenCalledTimes(1);

  expect(await module.isAvailable()).toBe(true);
  expect(vendor.init).toHaveBeenCalledTimes(2);
});

it("a late initialization completion cannot revive a detached module", async () => {
  vi.stubGlobal("window", {});
  const module = makeModule();
  const pending = deferred<void>();
  vendor.init.mockReturnValue(pending.promise);

  const result = module.runChecks().then(
    () => undefined,
    (error) => error,
  );
  await vi.waitFor(() => expect(vendor.init).toHaveBeenCalledTimes(1));

  module.detach();
  pending.resolve();

  expect(await result).toMatchObject({ message: "Trezor module was disposed during initialization." });
  expect(vendor.dispose).toHaveBeenCalledTimes(1);
  expect((module as any)._isAvailable).toBe(false);
  expect(vendor.init).toHaveBeenCalledTimes(1);
});
