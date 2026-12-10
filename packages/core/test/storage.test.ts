import { expect, it, describe, beforeEach, afterEach } from "vitest";
import { createStorage } from "../src/storage.js";
import { installFakeLocalStorage } from "./fake-storage.js";

describe("createStorage", () => {
  let restore: () => void = () => {};

  beforeEach(() => {
    restore = installFakeLocalStorage().restore;
  });

  afterEach(() => {
    restore();
  });

  it("is lazy: creating the adapter does not touch localStorage", () => {
    // With no localStorage at all, creation must not throw.
    const current = (globalThis as { localStorage?: Storage }).localStorage;
    delete (globalThis as { localStorage?: Storage }).localStorage;
    try {
      expect(() => createStorage()).not.toThrow();
      const storage = createStorage("ns:");
      // Falls back to memory transparently.
      storage.setItem("k", "v");
      expect(storage.getItem("k")).toEqual("v");
    } finally {
      (globalThis as { localStorage?: Storage }).localStorage = current;
    }
  });

  it("round-trips values through localStorage when available", () => {
    const storage = createStorage();
    storage.setItem("key", "value");
    expect(globalThis.localStorage?.getItem("key")).toEqual("value");
    expect(storage.getItem("key")).toEqual("value");
    storage.removeItem("key");
    expect(storage.getItem("key")).toEqual(null);
  });

  it("namespaces keys", () => {
    const a = createStorage("kit-a:");
    const b = createStorage("kit-b:");
    a.setItem("key", "a");
    b.setItem("key", "b");
    expect(a.getItem("key")).toEqual("a");
    expect(b.getItem("key")).toEqual("b");
    expect(globalThis.localStorage?.getItem("kit-a:key")).toEqual("a");
    expect(globalThis.localStorage?.getItem("kit-b:key")).toEqual("b");
  });

  it("falls back to memory when localStorage access throws", () => {
    const throwing = {
      getItem: () => {
        throw new Error("security");
      },
      setItem: () => {
        throw new Error("security");
      },
      removeItem: () => {
        throw new Error("security");
      },
      clear: () => {},
    };
    (globalThis as { localStorage?: Storage }).localStorage = throwing as unknown as Storage;
    const storage = createStorage();
    storage.setItem("k", "v");
    expect(storage.getItem("k")).toEqual("v");
    storage.removeItem("k");
    expect(storage.getItem("k")).toEqual(null);
  });
});
