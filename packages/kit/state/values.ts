import { Networks, type ISupportedWallet, type ModuleInterface } from "@stellar-wallets-kit/core";
import { computed, type ReadonlySignal, type Signal, signal } from "@preact/signals";
import { SwkAppLightTheme, SwkAppMode, SwkAppRoute, type SwkAppTheme } from "../types/index.js";
import { getDefaultKit } from "./default-instance.js";

type SignalLike = { value: unknown };

/**
 * Compatibility signals attach to the default kit on first use, not merely
 * when an unrelated facade method happens to initialize it. Property access
 * stays lazy, so importing this module remains free of storage side effects.
 */
function lazySignal<T extends SignalLike>(target: T): T {
  return new Proxy(target, {
    get(signal, property) {
      getDefaultKit();
      return Reflect.get(signal, property, signal);
    },
    set(signal, property, value) {
      getDefaultKit();
      return Reflect.set(signal, property, value, signal);
    },
  });
}

///////////////////////////////////
/// Configuration state signals ///
///////////////////////////////////
export const mode: Signal<SwkAppMode> = signal<SwkAppMode>(SwkAppMode.FIXED);
export const modalTitle: Signal<string> = signal<string>("Connect a Wallet");
export const showInstallLabel: Signal<boolean> = signal<boolean>(true);
export const hideUnsupportedWallets: Signal<boolean> = signal<boolean>(true);
export const installText: Signal<string> = signal<string>("Install");
export const horizonUrl: Signal<string> = signal<string>("https://horizon.stellar.org");
export const selectedNetwork: Signal<Networks> = lazySignal(signal<Networks>(Networks.PUBLIC));
export const theme: Signal<SwkAppTheme> = signal<SwkAppTheme>(SwkAppLightTheme);

///////////////////////////////////
///      App state signals      ///
///////////////////////////////////
export const route: Signal<SwkAppRoute> = signal<SwkAppRoute>(SwkAppRoute.AUTH_OPTIONS);
export const routerHistory: Signal<SwkAppRoute[]> = signal<SwkAppRoute[]>([SwkAppRoute.AUTH_OPTIONS]);

///////////////////////////////////
///    Wallets state signals    ///
///////////////////////////////////
// NOTE: These signals are a compatibility view of the default kit instance's
// state (see ./bridge.ts). Direct mutation is deprecated: prefer the instance
// API (`StellarWalletsKit.setWallet(...)`, etc.) or your own `Kit` instance.
export const activeAddress: Signal<string | undefined> = lazySignal(signal<string | undefined>(undefined));
export const selectedModuleId: Signal<string | undefined> = lazySignal(signal<string | undefined>(undefined));
export const allowedWallets: Signal<ISupportedWallet[]> = lazySignal(signal<ISupportedWallet[]>([]));
export const activeModules: Signal<ModuleInterface[]> = lazySignal(signal<ModuleInterface[]>([]));
export const activeModule: ReadonlySignal<ModuleInterface | undefined> = lazySignal(
  computed((): ModuleInterface | undefined => {
    return activeModules.value.find((m: ModuleInterface): boolean => m.productId === selectedModuleId.value);
  }),
);
export const hardwareWalletPaths: Signal<Array<{ publicKey: string; index: number }>> = lazySignal(
  signal<Array<{ publicKey: string; index: number }>>([]),
);
export const mnemonicPath: Signal<string | undefined> = computed(() => {
  const path = hardwareWalletPaths.value.find(({ publicKey }): boolean => publicKey === activeAddress.value);
  if (!path) return undefined;
  return `44'/148'/${path.index}'`;
});
export const wcSessionPaths: Signal<Array<{ publicKey: string; topic: string }>> = lazySignal(
  signal<Array<{ publicKey: string; topic: string }>>([]),
);

export function resetWalletState(): void {
  routerHistory.value = [];
  hardwareWalletPaths.value = [];
  wcSessionPaths.value = [];

  activeAddress.value = undefined;
  selectedModuleId.value = undefined;
}
