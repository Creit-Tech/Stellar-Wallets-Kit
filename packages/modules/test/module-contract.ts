import { expect, vi } from "vitest";
import { Kit, type ModuleInterface } from "@stellar-wallets-kit/core";

async function settles<T>(
  operation: () => Promise<T>,
): Promise<{ status: "fulfilled" | "rejected"; value?: T; error?: unknown }> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timeout = setTimeout(() => reject(new Error("Module operation did not settle within 1500 ms")), 1500);
  });
  try {
    const outcome = Promise.race([
      operation().then(
        (value): { status: "fulfilled"; value: T } => ({ status: "fulfilled", value }),
        (error): { status: "rejected"; error: unknown } => ({ status: "rejected", error }),
      ),
      deadline,
    ]);
    // Some providers use short injection-readiness delays (for example Rabet).
    await vi.advanceTimersByTimeAsync(200);
    return await outcome;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

/** Runs the shared lifecycle contract against a fresh built-in or announced-provider module. */
export async function expectSharedModuleContract(
  module: ModuleInterface,
  options: { allowEmptyProductUrl?: boolean } = {},
): Promise<void> {
  expect(module.productId).toBeTruthy();
  expect(module.productName).toBeTruthy();
  if (options.allowEmptyProductUrl) expect(module.productUrl).toEqual("");
  else expect(module.productUrl).toMatch(/^https?:\/\//);
  expect(module.productIcon).toBeTruthy();
  for (const method of ["isAvailable", "getAddress", "signTransaction", "signAuthEntry", "signMessage", "getNetwork"]) {
    expect(typeof module[method as keyof ModuleInterface], method).toEqual("function");
  }

  const kit = new Kit({ modules: [module] });
  const discovery = kit.refreshSupportedWallets();
  await vi.advanceTimersByTimeAsync(1100);
  const [wallet] = await discovery;
  expect(wallet.id).toEqual(module.productId);
  expect(wallet.name).toEqual(module.productName);
  expect(typeof wallet.isAvailable).toEqual("boolean");
  expect(typeof wallet.isPlatformWrapper).toEqual("boolean");

  // With no injected provider/browser, direct module calls must resolve to a
  // supported value or fail in a controlled way rather than hang forever.
  const operations = [
    () => module.isAvailable(),
    () => module.getAddress(),
    () => module.signTransaction("not-xdr"),
    () => module.signAuthEntry("not-xdr"),
    () => module.signMessage("not-a-message"),
    () => module.getNetwork(),
    () => Promise.resolve(module.disconnect?.()),
  ];
  for (const operation of operations) {
    const settled = await settles<unknown>(operation);
    if (settled.status === "rejected") expect(settled.error).toBeTruthy();
  }

  await kit.dispose();
  expect(kit.modules).toHaveLength(0);
}
