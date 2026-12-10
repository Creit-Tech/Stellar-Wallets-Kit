import { expect } from "vitest";
import { assertRejects } from "../test/asserts.js";
import { Networks } from "@stellar-wallets-kit/core";
import { GhostsigModule } from "./ghostsig.js";

/**
 * GHOSTSIG is a hosted wallet reached through a popup. The module opens
 * ghostsig.dev and sends one request per signature over postMessage, taking
 * replies from that origin and that popup only. These tests install the app's
 * window as the global `window` and script the page's replies.
 */

type Any = any;

function makeWindowPair() {
  const listeners = new Set<(e: Any) => void>();
  const received: Any[] = [];
  const popup: Any = {
    closed: false,
    close() {
      this.closed = true;
    },
    focus() {},
    postMessage(data: unknown) {
      received.push(data);
    },
  };
  const dapp: Any = {
    opened: 0,
    outerWidth: 1440,
    outerHeight: 900,
    screenX: 0,
    screenY: 0,
    screen: { width: 1440, height: 900 },
    addEventListener(t: string, fn: (e: Any) => void) {
      if (t === "message") listeners.add(fn);
    },
    removeEventListener(_t: string, fn: (e: Any) => void) {
      listeners.delete(fn);
    },
    open() {
      dapp.opened += 1;
      popup.closed = false;
      return popup;
    },
  };
  const page = {
    received,
    last: () => received[received.length - 1],
    post(data: unknown) {
      for (const fn of [...listeners]) fn({ origin: "https://ghostsig.dev", source: popup, data });
    },
    ready() {
      this.post({ ghostsig: 1, type: "ready" });
    },
    reply(id: string, result: unknown) {
      this.post({ ghostsig: 1, id, type: "result", result });
    },
    fail(id: string, error: { code: number; message: string }) {
      this.post({ ghostsig: 1, id, type: "error", error });
    },
  };
  globalThis.window = dapp;
  return { dapp, page, popup };
}

const ACCOUNT = { address: "GGHOSTSIG", publicKey: "ab".repeat(32) };
const SIGNED = { ...ACCOUNT, hash: "CAFE", blob: "AAAAAgAA", signature: "ff".repeat(64) };

it("metadata: a hot wallet, always available, with its icon", async () => {
  makeWindowPair();
  const mod = new GhostsigModule();
  expect(mod.productId).toEqual("ghostsig");
  expect(mod.productName).toEqual("GHOSTSIG");
  expect(mod.productIcon.startsWith("data:image/svg+xml;base64,")).toEqual(true);
  expect(await mod.isAvailable()).toEqual(true);
});

it("getAddress asks the page on the module's network and returns the address", async () => {
  const { dapp, page } = makeWindowPair();
  const mod = new GhostsigModule({ network: Networks.TESTNET });
  const pending = mod.getAddress();
  expect(dapp.opened).toEqual(1);
  page.ready();
  expect(page.last().method).toEqual("connect");
  expect(page.last().chain).toEqual("stellar");
  expect(page.last().network).toEqual("testnet");
  page.reply(page.last().id, ACCOUNT);
  expect(await pending).toEqual({ address: "GGHOSTSIG" });
});

it("signTransaction returns the signed envelope and the signer, on the passphrase the call names", async () => {
  const { page } = makeWindowPair();
  const mod = new GhostsigModule();
  const pending = mod.signTransaction("AAAA", { networkPassphrase: Networks.PUBLIC, address: "GGHOSTSIG" });
  page.ready();
  expect(page.last().method).toEqual("sign");
  expect(page.last().network).toEqual("mainnet");
  expect(page.last().params).toEqual({ payload: "AAAA", submit: false, address: "GGHOSTSIG" });
  page.reply(page.last().id, SIGNED);
  expect(await pending).toEqual({ signedTxXdr: "AAAAAgAA", signerAddress: "GGHOSTSIG" });
  expect(await mod.getNetwork()).toEqual({ network: "PUBLIC", networkPassphrase: Networks.PUBLIC });
});

it("signAuthEntry and signMessage return the base64 signature the page gives", async () => {
  const { dapp, page } = makeWindowPair();
  const mod = new GhostsigModule({ network: Networks.TESTNET });
  const auth = mod.signAuthEntry("AAAACQ", { address: "GGHOSTSIG" });
  page.ready();
  page.reply(page.last().id, { ...ACCOUNT, hash: "H", blob: "AAAACQ", signature: "c2ln" });
  expect(await auth).toEqual({ signedAuthEntry: "c2ln", signerAddress: "GGHOSTSIG" });
  const msg = mod.signMessage("hello", { address: "GGHOSTSIG" });
  page.ready();
  page.reply(page.last().id, { ...ACCOUNT, signature: "bXNn" });
  expect(await msg).toEqual({ signedMessage: "bXNn", signerAddress: "GGHOSTSIG" });
  expect(dapp.opened, "a signature closes the page, so the next request opens a popup").toEqual(2);
});

it("an unknown passphrase is refused with -3 before any popup and leaves the network; a declined prompt is -4", async () => {
  const { dapp, page } = makeWindowPair();
  const mod = new GhostsigModule();
  const e = await assertRejects(() =>
    mod.signTransaction("AAAA", { networkPassphrase: "Standalone Network ; February 2017" }),
  );
  expect((e as { code: number }).code).toEqual(-3);
  expect(dapp.opened).toEqual(0);
  expect(await mod.getNetwork()).toEqual({ network: "PUBLIC", networkPassphrase: Networks.PUBLIC });
  const pending = mod.getAddress();
  page.ready();
  page.fail(page.last().id, { code: -4, message: "declined" });
  const declined = await assertRejects(() => pending);
  expect((declined as { code: number; message: string }).code).toEqual(-4);
  expect((declined as { code: number; message: string }).message).toEqual("declined");
});

it("signAndSubmitTransaction: success once validated, pending while open, refused when nothing went out", async () => {
  const { page } = makeWindowPair();
  const mod = new GhostsigModule({ network: Networks.TESTNET });
  const submit = (answer: Any) => {
    const pending = mod.signAndSubmitTransaction("AAAA", { address: "GGHOSTSIG" });
    page.ready();
    expect(page.last().params).toEqual({ payload: "AAAA", submit: true, address: "GGHOSTSIG" });
    page.reply(page.last().id, { ...SIGNED, ...answer });
    return pending;
  };
  const refused = async (answer: Any) => await assertRejects(() => submit(answer));

  expect(await submit({ submitted: { kind: "validated", ledger: 7, ok: true } })).toEqual({ status: "success" });
  for (const submitted of [{ kind: "lost" }, { kind: "unknown" }, { kind: "validated", ledger: 7, ok: null }]) {
    expect(await submit({ submitted })).toEqual({ status: "pending" });
  }
  for (const kind of ["offline", "unsent", "locked", "moved"]) {
    expect(await refused({ submitted: { kind } })).toEqual({
      code: -2,
      message: `Nothing was submitted: ${kind}. Transaction hash: CAFE`,
    });
  }
  expect(await refused({ handOver: "a login challenge for app.example" })).toEqual({
    code: -2,
    message: "Nothing was submitted: a login challenge for app.example. Transaction hash: CAFE",
  });
  expect(await refused({ submitted: { kind: "refused", code: "tx_bad_seq", ok: false } })).toEqual({
    code: -2,
    message: "The transaction failed: tx_bad_seq. Transaction hash: CAFE",
  });
});
