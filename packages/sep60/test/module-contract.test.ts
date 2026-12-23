import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { expectSharedModuleContract } from "../../modules/test/module-contract.js";
import { createSep60Module } from "../src/index.js";
import { createFakeProvider, makeDetail } from "./helpers.js";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("satisfies the shared module lifecycle contract with a functional SEP-43 provider", async () => {
  const module = createSep60Module(makeDetail(createFakeProvider()));
  expect(module.productId).toBe("app.freighter");
  await expectSharedModuleContract(module, { allowEmptyProductUrl: true });
}, 20_000);
