import { afterEach, describe, expect, it, vi } from "vitest";
import { type ModuleContext, Networks, parseError } from "@stellar-wallets-kit/core";
import {
  ACCOUNT_SWITCH_REQUESTED,
  AccountSwitchRequestedError,
  NidoModule,
  decodeNidoAuthEntry,
  nidoAccountOrigin,
  nidoApexOrigin,
} from "./nido.js";

const ACCOUNT = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const OTHER_ACCOUNT = "CBQHNAXSI55GX2GN6D67GK7BHVPSLJUGZQEU7WJ5LKR5PNUCGLIMAO4K";
const DAPP = "https://dapp.example";
const APEX = "https://nido.example";
const ACCOUNT_ORIGIN = `https://${ACCOUNT.toLowerCase()}.nido.example`;

class FakePopup {
  closed = false;
  constructor(readonly url: URL) {}
  close(): void {
    this.closed = true;
  }
}

interface FakeBrowser extends EventTarget {
  popups: FakePopup[];
  blockPopups: boolean;
  location: { origin: string; href: string };
  open(url: string): FakePopup | null;
}

function installBrowser(): { win: FakeBrowser; storage: Map<string, string> } {
  const win = new EventTarget() as FakeBrowser;
  win.popups = [];
  win.blockPopups = false;
  win.location = { origin: DAPP, href: `${DAPP}/swap?pair=xlm` };
  win.open = (url: string) => {
    if (win.blockPopups) return null;
    const popup = new FakePopup(new URL(url));
    win.popups.push(popup);
    return popup;
  };
  const storage = new Map<string, string>();
  vi.stubGlobal("window", win);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
    removeItem: (key: string) => void storage.delete(key),
  });
  return { win, storage };
}

/** Waits for the module to open its next popup and returns it. */
async function nextPopup(win: FakeBrowser, count = 1): Promise<FakePopup> {
  await vi.waitFor(() => expect(win.popups).toHaveLength(count));
  return win.popups[count - 1];
}

/**
 * Posts a result to the dApp window the way Nido's `postResultToOpener` does:
 * from the newest popup unless `from` says otherwise.
 */
function reply(
  win: FakeBrowser,
  origin: string,
  search: string,
  { tag = "nido-wallet", from = win.popups.at(-1) as unknown }: { tag?: string; from?: unknown } = {},
): void {
  win.dispatchEvent(Object.assign(new Event("message"), { origin, source: from, data: { source: tag, search } }));
}

/** A kit context with its own storage, as `Kit` passes to `attach`. */
function kitContext(storage: Map<string, string>): ModuleContext {
  return {
    storage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => void storage.set(key, value),
      removeItem: (key) => void storage.delete(key),
    },
  } as ModuleContext;
}

/** Encodes an envelope the way Nido's sign page does: base64url JSON, no padding. */
function envelope(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function connected(): { module: NidoModule; win: FakeBrowser; storage: Map<string, string> } {
  const browser = installBrowser();
  browser.storage.set("nido:wallet-kit:address", ACCOUNT);
  return { module: new NidoModule({ base: "nido.example" }), ...browser };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("connect", () => {
  it("opens the apex picker and caches the chosen C-address", async () => {
    const { win, storage } = installBrowser();
    const module = new NidoModule({ base: "nido.example" });

    const pending = module.getAddress();
    const popup = await nextPopup(win);
    expect(popup.url.origin).toEqual(APEX);
    expect(popup.url.pathname).toEqual("/connect/");
    expect(popup.url.searchParams.get("dapp")).toEqual(DAPP);
    expect(popup.url.searchParams.get("return")).toEqual(`${DAPP}/swap?pair=xlm`);
    expect(popup.url.searchParams.has("previous")).toBe(false);

    reply(win, APEX, `?nido_address=${ACCOUNT.toLowerCase()}`);
    expect(await pending).toEqual({ address: ACCOUNT });
    expect(popup.closed).toBe(true);
    expect(storage.get("nido:wallet-kit:address")).toEqual(ACCOUNT);

    const again = module.getAddress();
    const second = await nextPopup(win, 2);
    expect(second.url.searchParams.get("previous")).toEqual(ACCOUNT);
    reply(win, APEX, `?nido_address=${OTHER_ACCOUNT}`);
    expect(await again).toEqual({ address: OTHER_ACCOUNT });
  });

  it("ignores results from another window, another origin or without the nido-wallet tag", async () => {
    const { win } = installBrowser();
    const pending = new NidoModule({ base: "nido.example" }).getAddress();
    await nextPopup(win);

    // Same origin and tag, but another window (say, a second Nido tab).
    reply(win, APEX, `?nido_address=${OTHER_ACCOUNT}`, { from: {} });
    reply(win, "https://evil.example", `?nido_address=${OTHER_ACCOUNT}`);
    reply(win, APEX, `?nido_address=${OTHER_ACCOUNT}`, { tag: "someone-else" });
    reply(win, APEX, `?nido_address=${ACCOUNT}`);
    expect(await pending).toEqual({ address: ACCOUNT });
  });

  it("reads only the cache with skipRequestAccess", async () => {
    const { module, win, storage } = connected();
    expect(await module.getAddress({ skipRequestAccess: true })).toEqual({ address: ACCOUNT });
    expect(win.popups).toHaveLength(0);

    await module.disconnect();
    expect(storage.has("nido:wallet-kit:address")).toBe(false);
    await expect(module.getAddress({ skipRequestAccess: true })).rejects.toEqual({
      code: -3,
      message: "Nido: no account connected yet.",
    });
  });

  it("keeps the address in the kit's storage once attached", async () => {
    const { win, storage: local } = installBrowser();
    const kitStorage = new Map<string, string>();
    const module = new NidoModule({ base: "nido.example" });
    module.attach(kitContext(kitStorage));

    const pending = module.getAddress();
    await nextPopup(win);
    reply(win, APEX, `?nido_address=${ACCOUNT}`);
    await pending;
    expect(kitStorage.get("nido:wallet-kit:address")).toEqual(ACCOUNT);
    expect(local.size).toBe(0);

    expect(await module.getAddress({ skipRequestAccess: true })).toEqual({ address: ACCOUNT });
    await module.disconnect();
    expect(kitStorage.size).toBe(0);
  });

  it("rejects with SEP-43 codes: a cancelled picker, a blocked popup and a closed window", async () => {
    const { win } = installBrowser();
    const module = new NidoModule({ base: "nido.example" });

    const cancelled = module.getAddress();
    await nextPopup(win);
    reply(win, APEX, "?nido_connect=cancelled");
    await expect(cancelled).rejects.toEqual({ code: -4, message: "Nido: account selection was cancelled." });

    win.blockPopups = true;
    await expect(module.getAddress()).rejects.toMatchObject({ code: -1, message: expect.stringMatching(/blocked/) });
    win.blockPopups = false;

    vi.useFakeTimers();
    const closed = module.getAddress();
    const assertion = expect(closed).rejects.toMatchObject({ code: -4, message: expect.stringMatching(/closed/) });
    await vi.advanceTimersByTimeAsync(0);
    win.popups[win.popups.length - 1].close();
    // The poll notices the close, then waits out the grace period for a late result.
    await vi.advanceTimersByTimeAsync(500 + 1000);
    await assertion;
  });
});

describe("sign through /sign/", () => {
  it("asks for sign-only (submit=false) on the account subdomain and returns the signed XDR", async () => {
    const { module, win } = connected();

    const pending = module.signTransaction("AAAA-tx-xdr", { networkPassphrase: Networks.TESTNET });
    const popup = await nextPopup(win);
    expect(popup.url.origin).toEqual(ACCOUNT_ORIGIN);
    expect(popup.url.pathname).toEqual("/sign/");
    expect(Object.fromEntries(popup.url.searchParams)).toEqual({
      kind: "tx",
      xdr: "AAAA-tx-xdr",
      network: Networks.TESTNET,
      submit: "false",
      dapp: DAPP,
      return: `${DAPP}/swap?pair=xlm`,
    });

    // The apex is not the account's origin: its result is ignored.
    reply(win, APEX, "?nido_signed=FORGED&kind=tx");
    reply(win, ACCOUNT_ORIGIN, "?nido_signed=SIGNED&kind=tx");
    expect(await pending).toEqual({ signedTxXdr: "SIGNED", signerAddress: ACCOUNT });
  });

  it("flags a transaction an older Nido submitted anyway", async () => {
    const { module, win } = connected();
    const pending = module.signTransaction("AAAA", { address: OTHER_ACCOUNT });
    const popup = await nextPopup(win);
    const origin = `https://${OTHER_ACCOUNT.toLowerCase()}.nido.example`;
    expect(popup.url.origin).toEqual(origin);
    // With no passphrase from the caller the module asks for its configured network.
    expect(popup.url.searchParams.get("network")).toEqual(Networks.TESTNET);

    reply(win, origin, "?nido_submitted=abc123&kind=tx");
    expect(await pending).toEqual({ signedTxXdr: "abc123", signerAddress: OTHER_ACCOUNT, submitted: true });
  });

  it("has Nido submit in signAndSubmitTransaction", async () => {
    const { module, win } = connected();

    const submitted = module.signAndSubmitTransaction("AAAA");
    const popup = await nextPopup(win);
    expect(popup.url.searchParams.has("submit")).toBe(false);
    reply(win, ACCOUNT_ORIGIN, "?nido_submitted=feed&kind=tx");
    expect(await submitted).toEqual({ status: "success", hash: "feed" });

    const signedOnly = module.signAndSubmitTransaction("AAAA");
    await nextPopup(win, 2);
    reply(win, ACCOUNT_ORIGIN, "?nido_signed=SIGNED&kind=tx");
    await expect(signedOnly).rejects.toMatchObject({ code: -1, message: expect.stringMatching(/did not submit/) });
  });

  it("signs an auth entry for a passkey-only account (nido-webauthn-assertion)", async () => {
    const { module, win } = connected();
    const assertion = {
      type: "nido-webauthn-assertion",
      publicKey: "04aa",
      authenticatorData: "49960de5",
      clientData: "7b2274797065",
      signature: "3045022100",
      ruleIds: [2, 0],
      revision: "7",
      verifier: "CAXDHE6EI5RM6DBQ7GXHD3TAVYL5RDNS6XEJUBDHANTJ4ZTKAK3SXDCN",
    };

    const pending = module.signAuthEntry("PREIMAGE+/=");
    const popup = await nextPopup(win);
    expect(popup.url.searchParams.get("kind")).toEqual("authEntry");
    expect(popup.url.searchParams.get("authEntry")).toEqual("PREIMAGE+/=");
    expect(popup.url.searchParams.get("network")).toEqual(Networks.TESTNET);

    reply(win, ACCOUNT_ORIGIN, `?${new URLSearchParams({ nido_signed: envelope(assertion), kind: "authEntry" })}`);
    const { signedAuthEntry, signerAddress } = await pending;
    expect(signerAddress).toEqual(ACCOUNT);
    expect(decodeNidoAuthEntry(signedAuthEntry)).toEqual(assertion);
  });

  it("signs an auth entry for a hybrid account (nido-auth-payload)", async () => {
    const { module, win } = connected();
    // Long enough that the base64url form needs `-`/`_` and drops padding.
    const authPayload = btoa(String.fromCharCode(...Array.from({ length: 300 }, (_, i) => (i * 37) % 256)));

    const pending = module.signAuthEntry("PREIMAGE");
    await nextPopup(win);
    const signed = envelope({ type: "nido-auth-payload", v: 1, authPayload });
    reply(win, ACCOUNT_ORIGIN, `?${new URLSearchParams({ nido_signed: signed, kind: "authEntry" })}`);

    expect(decodeNidoAuthEntry((await pending).signedAuthEntry)).toEqual({
      type: "nido-auth-payload",
      v: 1,
      authPayload,
    });
  });

  it("signs a message without a network parameter", async () => {
    const { module, win } = connected();
    const pending = module.signMessage("hello nido");
    const popup = await nextPopup(win);
    expect(popup.url.searchParams.get("kind")).toEqual("message");
    expect(popup.url.searchParams.get("message")).toEqual("hello nido");
    expect(popup.url.searchParams.has("network")).toBe(false);

    reply(win, ACCOUNT_ORIGIN, "?nido_signed=ENVELOPE&kind=message");
    expect(await pending).toEqual({ signedMessage: "ENVELOPE", signerAddress: ACCOUNT });
  });

  it("keeps a result that arrives after the popup has already closed itself", async () => {
    // Nido's page posts its result and closes at once; the closed poll can run before the message is delivered.
    const { module, win } = connected();
    vi.useFakeTimers();
    const pending = module.signTransaction("AAAA");
    await vi.advanceTimersByTimeAsync(0);
    win.popups[0].close();
    await vi.advanceTimersByTimeAsync(500);
    reply(win, ACCOUNT_ORIGIN, "?nido_signed=LATE&kind=tx");
    expect(await pending).toMatchObject({ signedTxXdr: "LATE" });
  });

  it("clears the cached account and rejects with ACCOUNT_SWITCH_REQUESTED on switch-account", async () => {
    const { module, win, storage } = connected();
    const pending = module.signTransaction("AAAA");
    await nextPopup(win);
    reply(win, ACCOUNT_ORIGIN, "?nido_sign=switch-account");

    const error = await pending.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AccountSwitchRequestedError);
    expect(error).toMatchObject({ name: ACCOUNT_SWITCH_REQUESTED, code: -4, ext: ACCOUNT_SWITCH_REQUESTED });
    expect(parseError(error)).toMatchObject({ code: -4, ext: ACCOUNT_SWITCH_REQUESTED });
    expect(storage.has("nido:wallet-kit:address")).toBe(false);
  });

  it("closes a pending Nido window on disconnect and on detach", async () => {
    const { module, win } = connected();

    const signing = module.signTransaction("AAAA");
    const first = await nextPopup(win);
    await module.disconnect();
    await expect(signing).rejects.toEqual({ code: -4, message: "Nido: the request was closed by the module." });
    expect(first.closed).toBe(true);

    const connecting = module.getAddress();
    const second = await nextPopup(win, 2);
    module.detach();
    await expect(connecting).rejects.toMatchObject({ code: -4 });
    expect(second.closed).toBe(true);
    // A late reply from the closed window changes nothing.
    reply(win, APEX, `?nido_address=${ACCOUNT}`, { from: second });
  });

  it("surfaces cancellations and wallet errors", async () => {
    const { module, win } = connected();

    const cancelled = module.signAuthEntry("PREIMAGE");
    await nextPopup(win);
    reply(win, ACCOUNT_ORIGIN, "?nido_sign=cancelled");
    await expect(cancelled).rejects.toEqual({ code: -4, message: "Nido: signing was cancelled." });

    const failed = module.signTransaction("AAAA");
    await nextPopup(win, 2);
    reply(win, ACCOUNT_ORIGIN, `?${new URLSearchParams({ nido_sign: "error", nido_error: "classic tx" })}`);
    await expect(failed).rejects.toEqual({ code: -3, message: "Nido: classic tx" });
  });

  it("connects first when there is no cached account", async () => {
    const { win } = installBrowser();
    const module = new NidoModule({ base: "nido.example" });

    const pending = module.signTransaction("AAAA");
    await nextPopup(win);
    reply(win, APEX, `?nido_address=${ACCOUNT}`);
    const sign = await nextPopup(win, 2);
    expect(sign.url.origin).toEqual(ACCOUNT_ORIGIN);
    reply(win, ACCOUNT_ORIGIN, "?nido_signed=BEEF&kind=tx");
    expect((await pending).signedTxXdr).toEqual("BEEF");
  });

  it("refuses an address that is not a contract before opening anything", async () => {
    const { module, win } = connected();
    await expect(
      module.signTransaction("AAAA", { address: "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7" }),
    ).rejects.toMatchObject({ code: -3, message: expect.stringMatching(/not a contract address/) });
    expect(win.popups).toHaveLength(0);
  });
});

describe("origins", () => {
  it("keeps an explicit scheme and defaults to https", () => {
    expect(nidoApexOrigin("nido.fyi")).toEqual("https://nido.fyi");
    expect(nidoApexOrigin("https://nido.fyi/")).toEqual("https://nido.fyi");
    expect(nidoAccountOrigin("http://nido.localhost:4321", ACCOUNT)).toEqual(
      `http://${ACCOUNT.toLowerCase()}.nido.localhost:4321`,
    );
  });

  it("folds a pull-request preview into one subdomain label", () => {
    const label = ACCOUNT.toLowerCase();
    expect(nidoAccountOrigin("475.nido.fyi", ACCOUNT)).toEqual(`https://${label}--475.nido.fyi`);
    expect(nidoAccountOrigin("pr-475.nido.fyi", ACCOUNT)).toEqual(`https://${label}--475.nido.fyi`);
  });
});

describe("decodeNidoAuthEntry", () => {
  it("rejects unknown envelopes and versions", () => {
    expect(() => decodeNidoAuthEntry(envelope({ type: "other" }))).toThrow(/unknown auth entry envelope/);
    expect(() => decodeNidoAuthEntry(envelope({ type: "nido-auth-payload", v: 2, authPayload: "AA" }))).toThrow(
      /unsupported nido-auth-payload version 2/,
    );
    const assertion = {
      type: "nido-webauthn-assertion",
      publicKey: "04",
      authenticatorData: "aa",
      clientData: "bb",
      signature: "cc",
    };
    expect(() => decodeNidoAuthEntry(envelope({ type: "nido-webauthn-assertion", publicKey: "04" }))).toThrow(
      /no authenticatorData/,
    );
    expect(() => decodeNidoAuthEntry(envelope({ ...assertion, ruleIds: ["0"] }))).toThrow(/malformed ruleIds/);
    // Older Nido builds send the assertion without the rule fields.
    expect(decodeNidoAuthEntry(envelope(assertion))).toEqual(assertion);
  });
});

it("needs a base and reports its network", async () => {
  expect(() => new NidoModule({ base: "" })).toThrow(/requires a `base`/);
  expect(await new NidoModule({ base: "nido.fyi" }).getNetwork()).toEqual({
    network: "testnet",
    networkPassphrase: Networks.TESTNET,
  });
  expect(await new NidoModule({ base: "nido.fyi" }).isAvailable()).toBe(false);
});
