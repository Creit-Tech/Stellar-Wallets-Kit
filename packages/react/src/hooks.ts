import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import {
  Kit,
  Networks,
  KitEventType,
  type ISupportedWallet,
  type KitEventDisconnected,
  type KitEventStateUpdated,
  type KitEventWalletSelected,
  type KitStateSnapshot,
} from "@stellar-wallets-kit/core";
import { refreshSupportedWallets } from "@stellar-wallets-kit/kit/sdk";
import { useKit, useKitReady } from "./provider.js";

const hydrationSnapshots = new WeakMap<Kit, KitStateSnapshot>();

/**
 * A server render cannot access a browser session. Returning the same empty
 * session snapshot during hydration prevents persisted client storage from
 * producing different initial markup; the live store takes over afterwards.
 */
function getHydrationSnapshot(kit: Kit): KitStateSnapshot {
  let snapshot = hydrationSnapshots.get(kit);
  if (!snapshot) {
    const current = kit.getSnapshot();
    snapshot = {
      ...current,
      modules: [],
      selectedModuleId: undefined,
      activeAddress: undefined,
      allowedWallets: [],
      hardwareWalletPaths: [],
      wcSessionPaths: [],
    };
    hydrationSnapshots.set(kit, snapshot);
  }
  return snapshot;
}

/**
 * Subscribes to the kit instance's state with `useSyncExternalStore`.
 *
 * The snapshot object identity is stable between changes, so derived values
 * can be memoized without re-render loops.
 */
export function useKitState(): KitStateSnapshot {
  const kit = useKit();
  const subscribe = useCallback((listener: () => void): (() => void) => kit.subscribe(listener), [kit]);
  const getServerSnapshot = useCallback((): KitStateSnapshot => getHydrationSnapshot(kit), [kit]);

  return useSyncExternalStore(subscribe, () => kit.getSnapshot(), getServerSnapshot);
}

/** The address of the currently connected account, if any. */
export function useAddress(): string | undefined {
  return useKitState().activeAddress;
}

/** The selected module instance, if a wallet is selected. */
export function useWallet() {
  const snapshot = useKitState();
  return useMemo(
    () => snapshot.modules.find((m) => m.productId === snapshot.selectedModuleId),
    [snapshot.modules, snapshot.selectedModuleId],
  );
}

/** The network passphrase selected on the kit. */
export function useNetwork() {
  return useKitState().selectedNetwork;
}

/**
 * The supported wallets evaluated by `refreshSupportedWallets()`. A refresh
 * is scheduled once per mount (results are cached on the kit instance).
 */
export function useSupportedWallets(): {
  wallets: readonly ISupportedWallet[];
  refresh: () => Promise<ISupportedWallet[]>;
} {
  const kit = useKit();
  const ready = useKitReady();
  const snapshot = useKitState();
  const wallets = snapshot.allowedWallets;
  const disposed = useRef(false);

  useEffect(() => {
    disposed.current = false;
    return kit.onDispose(() => {
      disposed.current = true;
    });
  }, [kit]);

  useEffect(() => {
    if (ready && !disposed.current) void refreshSupportedWallets(kit);
  }, [kit, ready, snapshot.modules]);

  const refresh = useCallback((): Promise<ISupportedWallet[]> => refreshSupportedWallets(kit), [kit]);

  return { wallets, refresh };
}

export type KitEventMap = {
  [KitEventType.STATE_UPDATED]: KitEventStateUpdated;
  [KitEventType.WALLET_SELECTED]: KitEventWalletSelected;
  [KitEventType.DISCONNECT]: KitEventDisconnected;
};

/**
 * Subscribes to a kit event (`STATE_UPDATED`, `WALLET_SELECTED`,
 * `DISCONNECT`). The subscription is renewed only when `type` changes, the
 * latest callback is always used, and the subscription is cleaned up on
 * unmount (StrictMode-safe).
 */
export function useKitEvent<K extends keyof KitEventMap>(type: K, callback: (event: KitEventMap[K]) => void): void {
  const kit = useKit();

  const ref = useRefWithLatest(callback);

  useEffect(() => {
    return kit.on(type as any, (event: any) => ref.current(event));
  }, [kit, type, ref]);
}
function useRefWithLatest<T>(value: T): { current: T } {
  const ref = useRef<T>(value);
  ref.current = value;
  return ref;
}

/**
 * Action helpers over the kit instance in scope. The functions are stable
 * for the lifetime of the instance and handle errors by rethrowing after
 * the kit's own event flow.
 */
export function useKitActions() {
  const kit = useKit();

  const setWallet = useCallback((id: string): void => kit.setWallet(id), [kit]);
  const setNetwork = useCallback((network: Networks): void => kit.setNetwork(network), [kit]);
  const getAddress = useCallback((): Promise<{ address: string }> => kit.getAddress(), [kit]);
  const fetchAddress = useCallback((): Promise<{ address: string }> => kit.fetchAddress(), [kit]);
  const signTransaction = useCallback(
    (xdr: string, opts?: Parameters<Kit["signTransaction"]>[1]) => kit.signTransaction(xdr, opts),
    [kit],
  );
  const signAuthEntry = useCallback(
    (authEntry: string, opts?: Parameters<Kit["signAuthEntry"]>[1]) => kit.signAuthEntry(authEntry, opts),
    [kit],
  );
  const signMessage = useCallback(
    (message: string, opts?: Parameters<Kit["signMessage"]>[1]) => kit.signMessage(message, opts),
    [kit],
  );
  const signAndSubmitTransaction = useCallback(
    (xdr: string, opts?: Parameters<Kit["signAndSubmitTransaction"]>[1]) => kit.signAndSubmitTransaction(xdr, opts),
    [kit],
  );
  const disconnect = useCallback((): Promise<void> => kit.disconnect(), [kit]);

  return {
    setWallet,
    setNetwork,
    getAddress,
    fetchAddress,
    signTransaction,
    signAuthEntry,
    signMessage,
    signAndSubmitTransaction,
    disconnect,
  };
}
