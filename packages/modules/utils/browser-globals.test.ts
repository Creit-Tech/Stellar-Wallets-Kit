import { afterEach, expect, it } from "vitest";
import { ensureVendorBuffer } from "./browser-globals.js";

const original = globalThis.Buffer;
afterEach(() => {
  if (original) globalThis.Buffer = original;
  else delete (globalThis as { Buffer?: unknown }).Buffer;
});

it("installs the browser Buffer implementation only when absent", () => {
  delete (globalThis as { Buffer?: unknown }).Buffer;
  ensureVendorBuffer();
  expect(globalThis.Buffer.from("test").toString()).toEqual("test");

  const current = globalThis.Buffer;
  ensureVendorBuffer();
  expect(globalThis.Buffer).toBe(current);
});
