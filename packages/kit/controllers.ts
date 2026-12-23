import { ModuleType, type IKitError } from "@stellar-wallets-kit/core";
import { type ISupportedWallet, SwkAppRoute } from "./types/index.js";
import { getDefaultKitUi, type KitUi } from "./sdk/session.js";
import { navigateTo } from "./components/router.js";
import { isSep60ClaimedLegacy } from "./sdk/sep60.js";

const connectionRequests = new WeakMap<KitUi, number>();

/** Invalidates all connection completions belonging to this UI session. */
export function invalidateKitConnections(ui: KitUi): void {
  connectionRequests.set(ui, (connectionRequests.get(ui) ?? 0) + 1);
}

/** Orders available wallets first, recently used before other available wallets. */
export function sortSupportedWallets(
  wallets: readonly ISupportedWallet[],
  usedWalletsIds: readonly string[],
): ISupportedWallet[] {
  const available: ISupportedWallet[] = [];
  const unavailable: ISupportedWallet[] = [];
  for (const wallet of wallets) {
    (wallet.isAvailable ? available : unavailable).push(wallet);
  }

  const usedWallets: ISupportedWallet[] = [];
  const nonUsedWallets: ISupportedWallet[] = [];
  for (const wallet of available) {
    if (usedWalletsIds.includes(wallet.id)) usedWallets.push(wallet);
    else nonUsedWallets.push(wallet);
  }

  return [
    ...usedWallets.sort((a, b) => usedWalletsIds.indexOf(a.id) - usedWalletsIds.indexOf(b.id)),
    ...nonUsedWallets,
    ...unavailable,
  ];
}

/** Selects and connects a wallet on this exact UI session's core kit. */
export async function connectWallet(item: ISupportedWallet, ui: KitUi = getDefaultKitUi()): Promise<void> {
  if (!item.isAvailable) {
    if (!isSep60ClaimedLegacy(ui.kit, item.id)) globalThis.open(item.url, "_blank", "noopener,noreferrer");
    return;
  }

  const request = (connectionRequests.get(ui) ?? 0) + 1;
  connectionRequests.set(ui, request);
  ui.kit.setWallet(item.id);
  ui.kit.events.moduleSelected.next(item);

  if (item.type === ModuleType.HW_WALLET) {
    navigateTo(SwkAppRoute.HW_ACCOUNTS_FETCHER, ui);
    return;
  }

  try {
    const target = ui.kit.modules.find((module) => module.productId === item.id);
    if (!target) throw { code: -3, message: `Wallet id "${item.id}" is not and existing module` } satisfies IKitError;
    const { address } = await target.getAddress();
    // A slower request must never overwrite a newer wallet/address selection.
    if (connectionRequests.get(ui) !== request || ui.kit.getSnapshot().selectedModuleId !== item.id) return;
    ui.kit.setActiveAddress(address);
  } catch (error) {
    if (connectionRequests.get(ui) !== request) return;
    ui.kit.events.addressUpdated.next(error as IKitError);
  }
}

export function findPlatformWrapper(wallets: readonly ISupportedWallet[]): ISupportedWallet | undefined {
  return wallets.find((wallet) => wallet.isPlatformWrapper);
}
