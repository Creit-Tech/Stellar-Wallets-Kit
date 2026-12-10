import { expect } from "vitest";
import { assertRejects } from "../test/asserts.js";
import { Networks } from "@stellar-wallets-kit/core";
import { NOIR_ID, NoirModule } from "./noir.js";

const g = globalThis as any;

function makeProvider() {
  const calls: string[] = [];
  return {
    calls,
    isNoir: true as const,
    isConnected: () => Promise.resolve({ isConnected: true }),
    isAllowed: () => Promise.resolve({ isAllowed: true }),
    requestAccess: () => {
      calls.push("requestAccess");
      return Promise.resolve({ address: "GACCESS" });
    },
    getAddress: () => {
      calls.push("getAddress");
      return Promise.resolve({ address: "GADDRESS" });
    },
    getNetwork: () => Promise.resolve({ network: "TESTNET", networkPassphrase: Networks.TESTNET }),
    signTransaction: (xdr: string, opts?: { networkPassphrase?: string; address?: string }) => {
      calls.push(`signTransaction:${xdr}:${opts?.networkPassphrase}:${opts?.address}`);
      return Promise.resolve({ signedTxXdr: "SIGNED", signerAddress: "GSIGNER" });
    },
    signAuthEntry: () => Promise.resolve({ signedAuthEntry: "AUTH_SIG", signerAddress: "GSIGNER" }),
    signMessage: () => Promise.resolve({ signedMessage: "MSG_SIG", signerAddress: "GSIGNER" }),
  };
}

function install(provider?: ReturnType<typeof makeProvider>): void {
  g.window = provider ? { noir: { stellar: provider } } : {};
}

it("NoirModule exposes its id and is unavailable without the extension", async () => {
  install();
  const module = new NoirModule();
  expect(module.productId).toEqual(NOIR_ID);
  expect(await module.isAvailable()).toEqual(false);
  await assertRejects(() => module.getAddress());
  delete g.window;
});

it("NoirModule requests access unless told to skip it", async () => {
  const provider = makeProvider();
  install(provider);
  const module = new NoirModule();
  expect(await module.isAvailable()).toEqual(true);
  expect(await module.getAddress()).toEqual({ address: "GACCESS" });
  expect(await module.getAddress({ skipRequestAccess: true })).toEqual({ address: "GADDRESS" });
  expect(provider.calls).toEqual(["requestAccess", "getAddress"]);
  delete g.window;
});

it("NoirModule passes SEP-43 options through and maps results", async () => {
  const provider = makeProvider();
  install(provider);
  const module = new NoirModule();
  const tx = await module.signTransaction("XDR", {
    networkPassphrase: Networks.TESTNET,
    address: "GSIGNER",
    path: "x",
  });
  expect(tx).toEqual({ signedTxXdr: "SIGNED", signerAddress: "GSIGNER" });
  expect(provider.calls.at(-1)).toEqual(`signTransaction:XDR:${Networks.TESTNET}:GSIGNER`);
  expect(await module.signAuthEntry("ENTRY")).toEqual({ signedAuthEntry: "AUTH_SIG", signerAddress: "GSIGNER" });
  expect(await module.signMessage("hi")).toEqual({ signedMessage: "MSG_SIG", signerAddress: "GSIGNER" });
  expect(await module.getNetwork()).toEqual({ network: "TESTNET", networkPassphrase: Networks.TESTNET });
  delete g.window;
});

it("NoirModule throws the provider's error object", async () => {
  const provider = makeProvider();
  provider.signMessage = () =>
    Promise.resolve({ error: { code: -4, message: "The user rejected this request." } }) as never;
  install(provider);
  const module = new NoirModule();
  const err = await module.signMessage("hi").catch((e) => e);
  expect(err).toEqual({ code: -4, message: "The user rejected this request.", ext: undefined });
  delete g.window;
});
