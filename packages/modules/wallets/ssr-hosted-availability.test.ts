import { AlbedoModule } from "./albedo.js";
import { HotWalletModule } from "./hotwallet.js";
import { xBullModule } from "./xbull.js";

vi.mock("@albedo-link/intent", () => ({ default: {} }));
vi.mock("@hot-wallet/sdk", () => ({ HOT: { request: vi.fn() } }));
vi.mock("@creit.tech/xbull-wallet-connect", () => ({ xBullWalletConnect: vi.fn() }));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("hosted modules report unavailable during SSR but remain available with a browser window", async () => {
  for (const module of [new AlbedoModule(), new HotWalletModule(), new xBullModule()]) {
    expect(await module.isAvailable()).toBe(false);
  }

  vi.stubGlobal("window", {});
  for (const module of [new AlbedoModule(), new HotWalletModule(), new xBullModule()]) {
    expect(await module.isAvailable()).toBe(true);
  }
  expect(vi.getTimerCount()).toBe(0);
});
