import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SEP60_REQUEST_PROVIDER, Sep60Discovery, type StellarProviderDetail } from "../src/index.js";
import { announce, createFakeProvider, makeDetail, makeInfo } from "./helpers.js";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Sep60Discovery", () => {
  it("listens before requesting and catches synchronous handshake announcements", async () => {
    const target = new EventTarget();
    const discovery = new Sep60Discovery(target);
    const detail = makeDetail();
    const requests: Event[] = [];

    target.addEventListener(SEP60_REQUEST_PROVIDER, (event) => {
      requests.push(event);
      announce(target, detail);
    });

    const request = discovery.requestProviders();
    expect(requests).toHaveLength(1);
    expect(requests[0]).toBeInstanceOf(Event);
    expect(requests[0]).not.toBeInstanceOf(CustomEvent);
    expect(discovery.getProviders()).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(500);
    await expect(request).resolves.toEqual(discovery.getProviders());
    expect(requests[0]?.type).toBe(SEP60_REQUEST_PROVIDER);
  });

  it("uses window by default without requiring a request first", () => {
    const discovery = new Sep60Discovery();
    const detail = makeDetail(createFakeProvider(), { uuid: "window-default" });

    announce(window, detail);

    expect(discovery.getProviders()[0]?.provider).toBe(detail.provider);
    discovery.stop();
  });

  it("deduplicates by uuid, snapshots and freezes metadata, and retains the first provider", () => {
    const target = new EventTarget();
    const discovery = new Sep60Discovery(target);
    const firstProvider = createFakeProvider();
    const secondProvider = createFakeProvider();
    const raw = makeDetail(firstProvider);
    const listener = vi.fn();
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    discovery.subscribe(listener);

    announce(target, raw);
    raw.info.name = "Mutated after announcement";
    raw.info.rdns = "mutated.invalid";

    const [accepted] = discovery.getProviders();
    expect(accepted).toBeDefined();
    expect(accepted).not.toBe(raw);
    expect(accepted?.info).not.toBe(raw.info);
    expect(accepted?.info.name).toBe("Example Wallet");
    expect(accepted?.info.rdns).toBe("app.freighter");
    expect(accepted?.provider).toBe(firstProvider);
    expect(Object.isFrozen(accepted)).toBe(true);
    expect(Object.isFrozen(accepted?.info)).toBe(true);

    announce(target, makeDetail(firstProvider, { name: "Duplicate metadata" }));
    expect(warning).not.toHaveBeenCalled();

    announce(target, makeDetail(secondProvider));
    expect(warning).toHaveBeenCalledTimes(1);
    expect(discovery.getProviders()).toHaveLength(1);
    expect(discovery.getProviders()[0]?.provider).toBe(firstProvider);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(accepted);
  });

  it("waits for the settle period and includes announcements arriving during it", async () => {
    const target = new EventTarget();
    const discovery = new Sep60Discovery(target);
    let settled = false;
    const request = discovery.requestProviders(500).then((providers) => {
      settled = true;
      return providers;
    });

    await vi.advanceTimersByTimeAsync(249);
    expect(settled).toBe(false);
    announce(target, makeDetail(createFakeProvider(), { uuid: "during-settle" }));
    await vi.advanceTimersByTimeAsync(250);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    const providers = await request;
    expect(providers.map((detail) => detail.info.uuid)).toEqual(["during-settle"]);
    const snapshot = discovery.getProviders();
    snapshot.pop();
    expect(discovery.getProviders()).toHaveLength(1);
  });

  it("notifies subscribers only about newly accepted announcements and supports unsubscribe", () => {
    const target = new EventTarget();
    const discovery = new Sep60Discovery(target);
    const listener = vi.fn();

    announce(target, makeDetail(createFakeProvider(), { uuid: "before-subscribe" }));
    const unsubscribe = discovery.subscribe(listener);
    expect(listener).not.toHaveBeenCalled();

    const late = makeDetail(createFakeProvider(), { uuid: "late" });
    announce(target, late);
    announce(target, late);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0]?.[0].info.uuid).toBe("late");

    unsubscribe();
    unsubscribe();
    announce(target, makeDetail(createFakeProvider(), { uuid: "after-unsubscribe" }));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(discovery.getProviders()).toHaveLength(3);
  });

  it("isolates subscriber failures so later listeners still receive announcements", () => {
    const target = new EventTarget();
    const discovery = new Sep60Discovery(target);
    const failure = new Error("consumer failed");
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const first = vi.fn(() => {
      throw failure;
    });
    const second = vi.fn();
    discovery.subscribe(first);
    discovery.subscribe(second);

    expect(() => announce(target, makeDetail())).not.toThrow();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith("SEP-60 provider subscriber failed.", failure);
    expect(discovery.getProviders()).toHaveLength(1);
  });

  it("stop resolves pending requests, does not remove the listener, and makes it inert", async () => {
    const target = new EventTarget();
    const removeListener = vi.spyOn(target, "removeEventListener");
    const requestListener = vi.fn();
    target.addEventListener(SEP60_REQUEST_PROVIDER, requestListener);

    const discovery = new Sep60Discovery(target);
    const subscriber = vi.fn();
    discovery.subscribe(subscriber);
    announce(target, makeDetail(createFakeProvider(), { uuid: "before-stop" }));

    const pending = discovery.requestProviders(1_000);
    expect(requestListener).toHaveBeenCalledTimes(1);
    discovery.stop();
    discovery.stop();

    await expect(pending).resolves.toEqual([]);
    expect(discovery.getProviders()).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);

    announce(target, makeDetail(createFakeProvider(), { uuid: "after-stop" }));
    expect(subscriber).toHaveBeenCalledTimes(1);
    expect(discovery.getProviders()).toEqual([]);

    await expect(discovery.requestProviders()).resolves.toEqual([]);
    expect(requestListener).toHaveBeenCalledTimes(1);
    expect(removeListener).not.toHaveBeenCalled();
  });

  it("does not schedule a timer when a request listener stops discovery synchronously", async () => {
    const target = new EventTarget();
    const discovery = new Sep60Discovery(target);
    target.addEventListener(SEP60_REQUEST_PROVIDER, () => discovery.stop());

    await expect(discovery.requestProviders(1_000)).resolves.toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });
});

const malformedCases: Array<[string, () => unknown]> = [
  ["a null detail", () => null],
  ["a missing info object", () => ({ provider: createFakeProvider() })],
  ["an empty required info string", () => ({ ...makeDetail(), info: makeInfo({ name: "  " }) })],
  ["a non-data image icon", () => ({ ...makeDetail(), info: makeInfo({ icon: "https://example.test/icon.png" }) })],
  ["a malformed image data URI", () => ({ ...makeDetail(), info: makeInfo({ icon: "data:image/png;base64" }) })],
  ["an invalid reverse-DNS name", () => ({ ...makeDetail(), info: makeInfo({ rdns: "bad_domain.example" }) })],
  ["an empty reverse-DNS label", () => ({ ...makeDetail(), info: makeInfo({ rdns: "com..wallet" }) })],
  ["a non-string version", () => ({ ...makeDetail(), info: { ...makeInfo(), version: 1 } })],
  ["a null provider", () => ({ info: makeInfo(), provider: null })],
];

for (const method of ["getAddress", "signTransaction", "signAuthEntry", "signMessage", "getNetwork"] as const) {
  malformedCases.push([
    `a provider without ${method}`,
    () => ({ info: makeInfo(), provider: { ...createFakeProvider(), [method]: undefined } }),
  ]);
}

describe.each(malformedCases)("malformed announcement: %s", (_name, makeMalformed) => {
  it("is ignored without notifying subscribers", () => {
    const target = new EventTarget();
    const discovery = new Sep60Discovery(target);
    const subscriber = vi.fn();
    discovery.subscribe(subscriber);

    expect(() => announce(target, makeMalformed())).not.toThrow();
    expect(discovery.getProviders()).toEqual([]);
    expect(subscriber).not.toHaveBeenCalled();
  });
});

it("returns independent frozen detail snapshots to each caller", () => {
  const target = new EventTarget();
  const discovery = new Sep60Discovery(target);
  announce(target, makeDetail());

  const first: StellarProviderDetail[] = discovery.getProviders();
  const second = discovery.getProviders();
  expect(first).not.toBe(second);
  expect(first[0]).toBe(second[0]);
  expect(Object.isFrozen(first[0])).toBe(true);
});
