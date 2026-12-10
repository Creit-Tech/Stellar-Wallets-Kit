import { LedgerModule } from "./ledger.js";

const transportVendor = vi.hoisted(() => ({
  isSupported: vi.fn(),
  create: vi.fn(),
}));

vi.mock("@ledgerhq/hw-app-str", () => ({ default: class Str {} }));
vi.mock("@ledgerhq/hw-transport-webusb", () => ({ default: transportVendor }));

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

beforeEach(() => {
  vi.useFakeTimers();
  transportVendor.isSupported.mockReset();
  transportVendor.create.mockReset();
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("isAvailable does not consult WebUSB during SSR", async () => {
  expect(await new LedgerModule().isAvailable()).toBe(false);
  expect(transportVendor.isSupported).not.toHaveBeenCalled();
});

it("disconnect clears ownership immediately and awaits transport.close", async () => {
  vi.stubGlobal("window", {});
  vi.stubGlobal("navigator", { usb: {} });
  transportVendor.isSupported.mockReturnValue(true);
  const module = new LedgerModule();
  const closing = deferred<void>();
  const close = vi.fn().mockReturnValue(closing.promise);
  const transport = { close };
  (module as any)._transport = transport;

  let completed = false;
  const disconnecting = module.disconnect().then(() => {
    completed = true;
  });

  expect((module as any)._transport).toBeUndefined();
  expect(close).toHaveBeenCalledTimes(1);
  await Promise.resolve();
  expect(completed).toBe(false);

  closing.resolve();
  await disconnecting;
  expect(completed).toBe(true);
  expect(await module.isAvailable()).toBe(true);
});
