import { xBullV2Module } from "./xbull-v2.js";

class FakePort {
  onmessage: ((event: { data: any }) => void) | null = null;
  closed = false;
  peer?: FakePort;

  postMessage(data: unknown): void {
    if (this.closed) throw new Error("Port is closed");
    this.peer?.onmessage?.({ data });
  }

  close(): void {
    this.closed = true;
    this.onmessage = null;
  }
}

class FakeMessageChannel {
  readonly port1 = new FakePort();
  readonly port2 = new FakePort();

  constructor() {
    this.port1.peer = this.port2;
    this.port2.peer = this.port1;
    channels.push(this);
  }
}

const channels: FakeMessageChannel[] = [];
const modules: xBullV2Module[] = [];

function makeWindow() {
  const listeners = new Set<(event: any) => void>();
  const wallet = {
    autoReady: true,
    autoRespond: true,
    popups: [] as any[],
  };

  const win = {
    open: vi.fn(() => {
      const popup = {
        closed: false,
        focused: 0,
        focus() {
          this.focused += 1;
        },
        close() {
          this.closed = true;
        },
        postMessage(data: any, _origin: string, ports: FakePort[]) {
          if (data?.type !== "xbullv2:hello") return;
          const port = ports[0];
          port.onmessage = (event) => {
            const message = event.data;
            if (message?.jsonrpc !== "2.0" || !wallet.autoRespond) return;
            const result = message.method === "getAddress" ? { address: "GTEST" } : { signedTxXdr: "SIGNED_XDR" };
            port.postMessage({ jsonrpc: "2.0", id: message.id, result });
          };
          if (wallet.autoReady) port.postMessage({ type: "xbullv2:ready" });
        },
      };
      wallet.popups.push(popup);
      return popup;
    }),
    addEventListener: vi.fn((type: string, listener: (event: any) => void) => {
      if (type === "message") listeners.add(listener);
    }),
    removeEventListener: vi.fn((type: string, listener: (event: any) => void) => {
      if (type === "message") listeners.delete(listener);
    }),
    setTimeout: globalThis.setTimeout.bind(globalThis),
    setInterval: globalThis.setInterval.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
  };

  vi.stubGlobal("window", win);
  vi.stubGlobal("MessageChannel", FakeMessageChannel);
  return { wallet, win, listeners };
}

function makeModule(): xBullV2Module {
  const module = new xBullV2Module();
  modules.push(module);
  return module;
}

beforeEach(() => {
  vi.useFakeTimers();
  channels.length = 0;
});

afterEach(async () => {
  for (const module of modules.splice(0)) await module.disconnect();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("disconnect settles pending requests and closes the established listener, timers, popup and local ports", async () => {
  const { wallet, listeners } = makeWindow();
  const module = makeModule();
  expect(await module.getAddress()).toEqual({ address: "GTEST" });
  expect(listeners.size).toBe(1);

  wallet.autoRespond = false;
  const rejection = module.signTransaction("XDR").then(
    () => undefined,
    (error) => error,
  );
  expect(vi.getTimerCount()).toBeGreaterThan(0);

  await module.disconnect();

  expect(await rejection).toMatchObject({ code: -4, message: "The wallet connection was closed by the module." });
  expect(listeners.size).toBe(0);
  expect(wallet.popups[0].closed).toBe(true);
  expect(channels.length).toBeGreaterThan(0);
  expect(channels.every((channel) => channel.port1.closed)).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});

it("detach cancels an in-flight handshake and permits a clean retry", async () => {
  const { wallet, listeners } = makeWindow();
  wallet.autoReady = false;
  const module = makeModule();

  const rejection = module.getAddress().then(
    () => undefined,
    (error) => error,
  );
  expect(vi.getTimerCount()).toBeGreaterThan(0);
  module.detach();

  expect(await rejection).toMatchObject({ code: -4, message: "The wallet connection was closed by the module." });
  expect(listeners.size).toBe(0);
  expect(wallet.popups[0].closed).toBe(true);
  expect(channels.every((channel) => channel.port1.closed)).toBe(true);
  expect(vi.getTimerCount()).toBe(0);

  wallet.autoReady = true;
  expect(await module.getAddress()).toEqual({ address: "GTEST" });
  expect(wallet.popups).toHaveLength(2);
  expect(listeners.size).toBe(1);
});

it("isAvailable is SSR-safe and does not create a window listener", async () => {
  const module = makeModule();
  expect(await module.isAvailable()).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});
