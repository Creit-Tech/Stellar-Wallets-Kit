import { Networks } from "@stellar-wallets-kit/core";
import { ScopulyModule } from "./scopuly.js";

const modules: ScopulyModule[] = [];

function makeWindow() {
  const listeners = new Map<string, Set<EventListener>>();
  const win = {
    scopuly: undefined as any,
    addEventListener: vi.fn((type: string, listener: EventListener) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(listener);
    }),
    removeEventListener: vi.fn((type: string, listener: EventListener) => {
      listeners.get(type)?.delete(listener);
    }),
    dispatch(type: string): void {
      for (const listener of [...(listeners.get(type) ?? [])]) listener(new Event(type));
    },
    listenerCount(type: string): number {
      return listeners.get(type)?.size ?? 0;
    },
  };
  vi.stubGlobal("window", win);
  return win;
}

function makeProvider() {
  let listener: ((event: any) => void) | undefined;
  const unsubscribe = vi.fn(() => {
    listener = undefined;
  });
  return {
    isScopuly: true,
    platform: "mobile",
    unsubscribe,
    onChange: vi.fn((callback: (event: any) => void) => {
      listener = callback;
      return unsubscribe;
    }),
    emit(): void {
      listener?.({
        address: "GCHANGED",
        network: "PUBLIC",
        networkPassphrase: Networks.PUBLIC,
      });
    },
  };
}

function makeModule(): ScopulyModule {
  const module = new ScopulyModule();
  modules.push(module);
  return module;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  for (const module of modules.splice(0)) module.detach();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("onChange returns an idempotent cleanup and detach removes the provider listener", () => {
  const win = makeWindow();
  const provider = makeProvider();
  const module = makeModule();
  const callback = vi.fn();
  win.scopuly = provider;

  const cleanup = module.onChange(callback);
  provider.emit();
  expect(callback).toHaveBeenCalledTimes(1);

  module.detach();
  cleanup();
  cleanup();
  provider.emit();

  expect(provider.unsubscribe).toHaveBeenCalledTimes(1);
  expect(callback).toHaveBeenCalledTimes(1);
  expect(win.listenerCount("scopuly#initialized")).toBe(0);
});

it("detach removes a deferred provider-initialization listener without subscribing late", () => {
  const win = makeWindow();
  const provider = makeProvider();
  const module = makeModule();
  const callback = vi.fn();

  module.onChange(callback);
  expect(win.listenerCount("scopuly#initialized")).toBe(1);
  module.detach();

  win.scopuly = provider;
  win.dispatch("scopuly#initialized");
  expect(win.listenerCount("scopuly#initialized")).toBe(0);
  expect(provider.onChange).not.toHaveBeenCalled();
  expect(callback).not.toHaveBeenCalled();
});

it("detach resolves a pending availability check and clears its timer", async () => {
  const win = makeWindow();
  const module = makeModule();
  const available = module.isAvailable();

  expect(win.listenerCount("scopuly#initialized")).toBe(1);
  expect(vi.getTimerCount()).toBe(1);
  module.detach();

  expect(await available).toBe(false);
  expect(win.listenerCount("scopuly#initialized")).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
});
