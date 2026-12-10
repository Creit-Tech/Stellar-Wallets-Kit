import { VarialModule } from "./varial.js";
import { LobstrModule } from "./lobstr.js";
import { DcentModule } from "./dcent.js";

const freighter = vi.hoisted(() => ({
  getAddress: vi.fn(),
  getNetwork: vi.fn(),
  isConnected: vi.fn(),
  requestAccess: vi.fn(),
  signAuthEntry: vi.fn(),
  signMessage: vi.fn(),
  signTransaction: vi.fn(),
}));
const lobstr = vi.hoisted(() => ({
  getPublicKey: vi.fn(),
  isConnected: vi.fn(),
  signMessage: vi.fn(),
  signTransaction: vi.fn(),
}));

vi.mock("@stellar/freighter-api", () => ({ default: freighter }));
vi.mock("@lobstrco/signer-extension-api", () => ({ default: lobstr }));

beforeEach(() => {
  vi.useFakeTimers();
  freighter.isConnected.mockReset();
  freighter.requestAccess.mockReset();
  freighter.getAddress.mockReset();
  lobstr.isConnected.mockReset();
  lobstr.getPublicKey.mockReset();
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("Varial/Freighter and LOBSTR use their CommonJS default API objects and remain SSR-safe", async () => {
  const varial = new VarialModule();
  const lobstrModule = new LobstrModule();

  expect(await varial.isAvailable()).toBe(false);
  expect(await lobstrModule.isAvailable()).toBe(false);
  expect(freighter.isConnected).not.toHaveBeenCalled();
  expect(lobstr.isConnected).not.toHaveBeenCalled();

  vi.stubGlobal("window", {});
  freighter.isConnected.mockResolvedValue({ isConnected: true });
  freighter.requestAccess.mockResolvedValue({ address: "GVARIAL" });
  freighter.getAddress.mockResolvedValue({ address: "GVARIAL" });
  lobstr.isConnected.mockResolvedValue(true);
  lobstr.getPublicKey.mockResolvedValue("GLOBSTR");

  expect(await varial.isAvailable()).toBe(true);
  expect(await varial.getAddress({})).toEqual({ address: "GVARIAL" });
  expect(await lobstrModule.isAvailable()).toBe(true);
  expect(await lobstrModule.getAddress()).toEqual({ address: "GLOBSTR" });
});

it("Varial keeps the mobile-wrapper exclusion without consulting the CJS API", async () => {
  vi.stubGlobal("window", { stellar: { provider: "varial", platform: "mobile" } });
  expect(await new VarialModule().isAvailable()).toBe(false);
  expect(freighter.isConnected).not.toHaveBeenCalled();
});

it("D'CENT availability and wrapper detection are immediate and SSR-safe", async () => {
  const module = new DcentModule();
  expect(await module.isAvailable()).toBe(false);
  expect(await module.isPlatformWrapper()).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});

it("D'CENT removes its provider-injection listener when availability times out", async () => {
  const listeners = new Set<EventListener>();
  vi.stubGlobal("window", {
    addEventListener: (_type: string, listener: EventListener) => listeners.add(listener),
    removeEventListener: (_type: string, listener: EventListener) => listeners.delete(listener),
  });
  const available = new DcentModule().isAvailable();

  expect(listeners.size).toBe(1);
  await vi.advanceTimersByTimeAsync(800);
  expect(await available).toBe(false);
  expect(listeners.size).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
});
