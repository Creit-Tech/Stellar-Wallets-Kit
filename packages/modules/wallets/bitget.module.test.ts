import { expect } from "vitest";
import { BitgetModule } from "./bitget.js";

const g = globalThis as any;

function clearWindow(): void {
  delete g.window;
}

it("constructor does not throw when window is undefined (SSR/Node.js)", () => {
  clearWindow();
  try {
    const mod = new BitgetModule();
    expect(mod).not.toBe(undefined);
  } finally {
    clearWindow();
  }
});

it("isAvailable() returns false when window is undefined", async () => {
  clearWindow();
  try {
    const mod = new BitgetModule();
    expect(await mod.isAvailable()).toEqual(false);
  } finally {
    clearWindow();
  }
});

it("isAvailable() returns false when window exists but bitkeep is not injected", async () => {
  g.window = {};
  try {
    const mod = new BitgetModule();
    expect(await mod.isAvailable()).toEqual(false);
  } finally {
    clearWindow();
  }
});

it("isAvailable() returns true when bitkeep.stellar is injected", async () => {
  g.window = { bitkeep: { stellar: { connect: () => Promise.resolve("GA...") } } };
  try {
    const mod = new BitgetModule();
    expect(await mod.isAvailable()).toEqual(true);
  } finally {
    clearWindow();
  }
});
