import { GhostsigModule } from "./ghostsig.js";

const modules: GhostsigModule[] = [];

function makeWindowPair() {
  const listeners = new Set<(event: any) => void>();
  const popup = {
    closed: false,
    close: vi.fn(() => {
      popup.closed = true;
    }),
    postMessage: vi.fn(),
  };
  const win = {
    outerWidth: 1440,
    outerHeight: 900,
    screenX: 0,
    screenY: 0,
    screen: { width: 1440, height: 900 },
    addEventListener: vi.fn((type: string, listener: (event: any) => void) => {
      if (type === "message") listeners.add(listener);
    }),
    removeEventListener: vi.fn((type: string, listener: (event: any) => void) => {
      if (type === "message") listeners.delete(listener);
    }),
    open: vi.fn(() => popup),
    dispatch(data: unknown): void {
      for (const listener of [...listeners]) {
        listener({ origin: "https://ghostsig.dev", source: popup, data });
      }
    },
  };
  vi.stubGlobal("window", win);
  return { listeners, popup, win };
}

function makeModule(): GhostsigModule {
  const module = new GhostsigModule();
  modules.push(module);
  return module;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(async () => {
  for (const module of modules.splice(0)) await module.disconnect();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("disconnect cancels a pending popup request and removes every listener and timer", async () => {
  const { listeners, popup, win } = makeWindowPair();
  const module = makeModule();
  const rejection = module.getAddress().then(
    () => undefined,
    (error) => error,
  );

  expect(win.open).toHaveBeenCalledOnce();
  expect(listeners.size).toBe(1);
  expect(vi.getTimerCount()).toBeGreaterThan(0);

  await module.disconnect();

  expect(await rejection).toMatchObject({
    code: -4,
    message: "The GHOSTSIG request was cancelled by disconnect",
    ext: "popup_closed",
  });
  expect(listeners.size).toBe(0);
  expect(popup.close).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);

  // Late wallet events are stale and cannot complete a cancelled connection.
  win.dispatch({ ghostsig: 1, type: "ready" });
  expect(popup.postMessage).not.toHaveBeenCalled();
});

it("detach offers the same cancellation and is idempotent", async () => {
  const { listeners, popup } = makeWindowPair();
  const module = makeModule();
  const rejection = module.signMessage("hello").then(
    () => undefined,
    (error) => error,
  );

  module.detach();
  module.detach();

  expect(await rejection).toMatchObject({ code: -4, ext: "popup_closed" });
  expect(listeners.size).toBe(0);
  expect(popup.close).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
