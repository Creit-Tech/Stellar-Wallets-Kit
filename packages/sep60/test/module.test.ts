import { describe, expect, it } from "vitest";
import { ModuleType, type ModuleInterface } from "@stellar-wallets-kit/core";
import { createSep60Module } from "../src/index.js";
import { ADDRESS, TESTNET, createFakeProvider, makeDetail, type FakeProvider } from "./helpers.js";

const PROVIDER_METHODS = ["getAddress", "signTransaction", "signAuthEntry", "signMessage", "getNetwork"] as const;
type ProviderMethod = (typeof PROVIDER_METHODS)[number];

const REQUIRED_SUCCESS_FIELDS: Record<ProviderMethod, readonly string[]> = {
  getAddress: ["address"],
  signTransaction: ["signedTxXdr"],
  signAuthEntry: ["signedAuthEntry"],
  signMessage: ["signedMessage"],
  getNetwork: ["network", "networkPassphrase"],
};

const VALID_RESULTS: Record<ProviderMethod, Record<string, string>> = {
  getAddress: { address: ADDRESS },
  signTransaction: { signedTxXdr: "SIGNED_TRANSACTION" },
  signAuthEntry: { signedAuthEntry: "SIGNED_AUTH_ENTRY" },
  signMessage: { signedMessage: "SIGNED_MESSAGE" },
  getNetwork: { network: "TESTNET", networkPassphrase: TESTNET },
};

function invoke(module: ModuleInterface, method: ProviderMethod): Promise<unknown> {
  switch (method) {
    case "getAddress":
      return module.getAddress();
    case "signTransaction":
      return module.signTransaction("TRANSACTION");
    case "signAuthEntry":
      return module.signAuthEntry("AUTH_ENTRY");
    case "signMessage":
      return module.signMessage("MESSAGE");
    case "getNetwork":
      return module.getNetwork();
  }
}

describe("createSep60Module", () => {
  it("creates hot-wallet metadata from snapshots and is always available", async () => {
    const provider = createFakeProvider();
    const detail = makeDetail(provider, { rdns: "COM.Example--Wallet" });
    const module = createSep60Module(detail);

    expect(module.moduleType).toBe(ModuleType.HOT_WALLET);
    expect(module.productId).toBe("com.example--wallet");
    expect(module.productName).toBe("Example Wallet");
    expect(module.productIcon).toBe("data:image/png;base64,aWNvbg==");
    expect(module.productUrl).toBe("");
    await expect(module.isAvailable()).resolves.toBe(true);

    detail.info.name = "Changed";
    detail.info.icon = "data:image/png;base64,Y2hhbmdlZA==";
    detail.info.rdns = "changed.example";
    expect(module.productId).toBe("com.example--wallet");
    expect(module.productName).toBe("Example Wallet");
    expect(module.productIcon).toBe("data:image/png;base64,aWNvbg==");
    expect(module.productUrl).toBe("");
  });

  it("forwards all methods and only SEP-43 network/address options", async () => {
    const provider = createFakeProvider();
    const module = createSep60Module(makeDetail(provider));

    await expect(module.getAddress({ path: "44'/148'/0'", skipRequestAccess: false })).resolves.toEqual({
      address: ADDRESS,
    });
    expect(provider.getAddress).toHaveBeenCalledWith();

    const options = { networkPassphrase: TESTNET, address: ADDRESS };
    await expect(module.signTransaction("TRANSACTION", { ...options, path: "ignored" })).resolves.toEqual({
      signedTxXdr: "SIGNED_TRANSACTION",
      signerAddress: ADDRESS,
    });
    expect(provider.signTransaction).toHaveBeenCalledWith("TRANSACTION", options);

    await expect(module.signAuthEntry("AUTH_ENTRY", { ...options, path: "ignored" })).resolves.toEqual({
      signedAuthEntry: "SIGNED_AUTH_ENTRY",
      signerAddress: ADDRESS,
    });
    expect(provider.signAuthEntry).toHaveBeenCalledWith("AUTH_ENTRY", options);

    await expect(module.signMessage("MESSAGE", { ...options, path: "ignored" })).resolves.toEqual({
      signedMessage: "SIGNED_MESSAGE",
      signerAddress: ADDRESS,
    });
    expect(provider.signMessage).toHaveBeenCalledWith("MESSAGE", options);

    await expect(module.getNetwork()).resolves.toEqual({ network: "TESTNET", networkPassphrase: TESTNET });
    expect(provider.getNetwork).toHaveBeenCalledWith();
  });

  it.each(PROVIDER_METHODS)("%s normalizes resolved SEP-43 errors", async (method) => {
    const provider = createFakeProvider();
    const module = createSep60Module(makeDetail(provider));
    provider[method].mockResolvedValue({
      error: { code: -4, message: "The user rejected this request.", ext: ["Rejected by user", "No changes made"] },
    });

    const error = await invoke(module, method).then(
      () => undefined,
      (reason) => reason,
    );
    expect(error).toEqual({
      code: -4,
      message: "The user rejected this request.",
      ext: "Rejected by user, No changes made",
    });
  });

  it.each(PROVIDER_METHODS)("%s normalizes rejected provider promises", async (method) => {
    const provider = createFakeProvider();
    const module = createSep60Module(makeDetail(provider));
    provider[method].mockRejectedValue({ code: -2, message: "RPC unavailable", ext: ["Try again", "RPC offline"] });

    const error = await invoke(module, method).then(
      () => undefined,
      (reason) => reason,
    );
    expect(error).toEqual({ code: -2, message: "RPC unavailable", ext: "Try again, RPC offline" });
  });

  it.each(PROVIDER_METHODS)("%s rejects missing and empty required success values", async (method) => {
    const provider = createFakeProvider();
    const module = createSep60Module(makeDetail(provider));

    for (const field of REQUIRED_SUCCESS_FIELDS[method]) {
      const missing = { ...VALID_RESULTS[method] };
      delete missing[field];
      provider[method].mockResolvedValueOnce(missing);

      const missingError = await invoke(module, method).then(
        () => undefined,
        (reason) => reason,
      );
      expect(missingError).toEqual({
        code: -3,
        message: expect.stringContaining(field),
        ext: undefined,
      });

      provider[method].mockResolvedValueOnce({ ...VALID_RESULTS[method], [field]: "  " });
      const emptyError = await invoke(module, method).then(
        () => undefined,
        (reason) => reason,
      );
      expect(emptyError).toEqual({
        code: -3,
        message: expect.stringContaining(field),
        ext: undefined,
      });
    }
  });

  it("rejects non-object success values and permits an omitted signerAddress", async () => {
    const provider = createFakeProvider();
    const module = createSep60Module(makeDetail(provider));
    provider.getAddress.mockResolvedValueOnce(null);
    provider.signTransaction.mockResolvedValueOnce({ signedTxXdr: "SIGNED_WITHOUT_SIGNER" });

    await expect(module.getAddress()).rejects.toEqual({
      code: -3,
      message: expect.stringContaining("result must be an object"),
      ext: undefined,
    });
    await expect(module.signTransaction("TRANSACTION")).resolves.toEqual({
      signedTxXdr: "SIGNED_WITHOUT_SIGNER",
    });
  });

  it("joins nested extension details and preserves error code 0", async () => {
    const provider = createFakeProvider();
    const module = createSep60Module(makeDetail(provider));
    provider.signMessage.mockRejectedValueOnce({
      error: { code: 0, message: "Provider-specific failure", ext: ["first", "second"] },
    });

    await expect(module.signMessage("MESSAGE")).rejects.toEqual({
      code: 0,
      message: "Provider-specific failure",
      ext: "first, second",
    });
  });

  it("retains the provider as the receiver for every forwarded method", async () => {
    const provider = createFakeProvider();
    const module = createSep60Module(makeDetail(provider));
    const receivers: unknown[] = [];

    for (const method of PROVIDER_METHODS) {
      provider[method].mockImplementation(function (this: unknown) {
        receivers.push(this);
        return Promise.resolve(VALID_RESULTS[method]);
      });
    }

    for (const method of PROVIDER_METHODS) await invoke(module, method);

    expect(receivers).toHaveLength(PROVIDER_METHODS.length);
    expect(receivers.every((receiver) => receiver === provider)).toBe(true);
  });

  it("normalizes nested rejected errors and ordinary exceptions", async () => {
    const provider = createFakeProvider();
    const module = createSep60Module(makeDetail(provider));
    provider.signMessage.mockRejectedValueOnce({ error: { code: -3, message: "Bad message" } });
    provider.getNetwork.mockRejectedValueOnce(new Error("Wallet crashed"));

    await expect(module.signMessage("MESSAGE")).rejects.toEqual({
      code: -3,
      message: "Bad message",
      ext: undefined,
    });
    await expect(module.getNetwork()).rejects.toEqual({
      code: -1,
      message: "Wallet crashed",
      ext: undefined,
    });
  });

  it("captures the original provider reference rather than following detail mutations", async () => {
    const original: FakeProvider = createFakeProvider();
    const replacement = createFakeProvider();
    replacement.getAddress.mockResolvedValue({ address: "GREPLACEMENT" });
    const detail = makeDetail(original);
    const module = createSep60Module(detail);

    detail.provider = replacement;

    await expect(module.getAddress()).resolves.toEqual({ address: ADDRESS });
    expect(original.getAddress).toHaveBeenCalledTimes(1);
    expect(replacement.getAddress).not.toHaveBeenCalled();
  });
});
