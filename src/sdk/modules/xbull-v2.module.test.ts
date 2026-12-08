/// <reference lib="deno.ns" />
import { assertEquals, assertNotStrictEquals } from "jsr:@std/assert@1";
import { xBullV2Module } from "./xbull-v2.module.ts";

// deno-lint-ignore no-explicit-any
const g = globalThis as any;

type FakePopup = {
  closed: boolean;
  focusCalls: number;
  focus(): void;
  postMessage(data: unknown, origin: string, ports: MessagePort[]): void;
};

type FakeWallet = {
  openCalls: number;
  popups: FakePopup[];
  /** Whether newly opened popups complete the handshake. */
  autoReady: boolean;
  /** Whether the wallet answers JSON-RPC requests. */
  autoRespond: boolean;
  /** When set, the wallet answers every request with this SEP-43 error. */
  rpcError: { code: number; message: string } | null;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Fails the test instead of hanging forever if the promise never settles. */
function within<T>(ms: number, promise: Promise<T>): Promise<T> {
  return Promise.race([
    promise,
    sleep(ms).then(() => {
      throw new Error(`Timed out after ${ms}ms`);
    }),
  ]);
}

function makeWindow(): FakeWallet {
  const wallet: FakeWallet = {
    openCalls: 0,
    popups: [],
    autoReady: true,
    autoRespond: true,
    rpcError: null,
  };

  g.window = {
    open: () => {
      wallet.openCalls += 1;
      const popup: FakePopup = {
        closed: false,
        focusCalls: 0,
        focus() {
          this.focusCalls += 1;
        },
        postMessage(data: unknown, _origin: string, ports: MessagePort[]) {
          if ((data as { type?: string })?.type !== "xbullv2:hello") return;
          const port2 = ports[0];
          // Wallet side: answer JSON-RPC requests arriving on the transferred port.
          port2.onmessage = (e) => {
            const m = e.data;
            if (m?.jsonrpc !== "2.0" || !wallet.autoRespond) return;
            if (wallet.rpcError) {
              port2.postMessage({ jsonrpc: "2.0", id: m.id, error: wallet.rpcError });
              return;
            }
            const result = m.method === "getAddress" ? { address: "GTEST" } : { signedTxXdr: "SIGNED_XDR" };
            port2.postMessage({ jsonrpc: "2.0", id: m.id, result });
          };
          if (wallet.autoReady) port2.postMessage({ type: "xbullv2:ready" });
        },
      };
      wallet.popups.push(popup);
      return popup;
    },
    addEventListener: () => {},
    setTimeout: globalThis.setTimeout.bind(globalThis),
    setInterval: globalThis.setInterval.bind(globalThis),
  };

  return wallet;
}

function clearWindow(): void {
  delete g.window;
}

// The transport intentionally keeps a close-watch interval and long-lived
// MessagePorts per wallet session, so op/resource sanitizers are disabled.
function test(name: string, fn: () => Promise<void>): void {
  Deno.test({ name, sanitizeOps: false, sanitizeResources: false, fn });
}

test("getAddress(): concurrent requests share a single popup handshake", async () => {
  const wallet = makeWindow();

  try {
    const module = new xBullV2Module();
    const [a, b] = await within(3000, Promise.all([module.getAddress(), module.getAddress()]));

    assertEquals(a, { address: "GTEST" });
    assertEquals(b, { address: "GTEST" });
    assertEquals(wallet.openCalls, 1);
  } finally {
    clearWindow();
  }
});

test("getAddress(): reuses the established channel and focuses the popup", async () => {
  const wallet = makeWindow();

  try {
    const module = new xBullV2Module();
    await within(3000, module.getAddress());

    assertEquals(await within(3000, module.getAddress()), { address: "GTEST" });
    assertEquals(wallet.openCalls, 1);
    assertEquals(wallet.popups[0].focusCalls >= 1, true);
  } finally {
    clearWindow();
  }
});

test("signTransaction(): rejects when the popup closes mid-request and recovers on the next request", async () => {
  const wallet = makeWindow();

  try {
    const module = new xBullV2Module();
    await within(3000, module.getAddress()); // establish the session

    wallet.autoRespond = false; // wallet goes silent: the sign request stays in flight
    const pending = module.signTransaction("XDR");
    await sleep(200); // let the request reach the wallet
    wallet.popups[0].closed = true;

    const error = await within(3000, pending.then(() => undefined, (reason) => reason));
    assertEquals(error, { code: -4, message: "The user closed the wallet window." });

    wallet.autoRespond = true;
    assertEquals(await within(3000, module.getAddress()), { address: "GTEST" });
    assertEquals(wallet.openCalls, 2);
  } finally {
    clearWindow();
  }
});

test("handshake: a stale handshake failing late does not clobber the newer session", async () => {
  const wallet = makeWindow();

  try {
    const module = new xBullV2Module();

    wallet.autoReady = false; // popup A never completes the handshake
    const stale = module.getAddress();
    await sleep(150); // handshake A is in flight
    const popupA = wallet.popups[0];
    popupA.closed = true;

    wallet.autoReady = true;
    const current = module.getAddress(); // tears down A and opens popup B
    const popupB = wallet.popups[1];
    assertNotStrictEquals(popupB, popupA);

    const staleError = await within(3000, stale.then(() => undefined, (reason) => reason));
    assertEquals(staleError, { code: -4, message: "The user closed the wallet window." });
    assertEquals(await within(3000, current), { address: "GTEST" });

    // The newer session is intact: follow-up requests reuse popup B.
    assertEquals(await within(3000, module.getAddress()), { address: "GTEST" });
    assertEquals(wallet.openCalls, 2);
    assertEquals(popupB.focusCalls >= 1, true);
  } finally {
    clearWindow();
  }
});

test("getAddress(): surfaces a popup-blocked error and retries cleanly", async () => {
  const wallet = makeWindow();

  try {
    const module = new xBullV2Module();
    const open = g.window.open;
    g.window.open = () => null;

    const error = await module.getAddress().then(() => undefined, (reason) => reason);
    assertEquals(error, {
      code: -1,
      message: "The wallet popup was blocked. Click 'Open wallet' and try again.",
    });

    g.window.open = open;
    assertEquals(await within(3000, module.getAddress()), { address: "GTEST" });
    assertEquals(wallet.openCalls, 1);
  } finally {
    clearWindow();
  }
});

test("signTransaction(): propagates SEP-43 errors returned by the wallet", async () => {
  const wallet = makeWindow();

  try {
    const module = new xBullV2Module();
    wallet.rpcError = { code: -2, message: "The user rejected the request." };

    const error = await within(3000, module.signTransaction("XDR").then(() => undefined, (reason) => reason));
    assertEquals(error, { code: -2, message: "The user rejected the request." });
  } finally {
    clearWindow();
  }
});
