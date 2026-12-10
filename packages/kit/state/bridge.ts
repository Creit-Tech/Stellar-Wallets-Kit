import type { Kit, KitStateSnapshot } from "@stellar-wallets-kit/core";
import { effect } from "@preact/signals";
import {
  activeAddress,
  activeModules,
  allowedWallets,
  hardwareWalletPaths,
  selectedModuleId,
  selectedNetwork,
  wcSessionPaths,
} from "./values.js";

/**
 * Bridges the default kit instance's store (the canonical state) with the
 * compatibility signals in ./values.js.
 *
 * - Instance → signals: subscribers of the deprecated `./state` signals and
 *   the built-in UI keep reading through the same signal objects.
 * - Signals → instance: deprecated direct signal mutation and the built-in
 *   UI's writes keep reaching the owning instance (which handles
 *   persistence), without importing global state anywhere else.
 *
 * Identity comparisons make the two directions converge instead of looping:
 * when the instance echoes a value back, the signal already holds the same
 * reference, so the reverse effect never fires.
 */
export function installStateBridge(kit: Kit): () => void {
  // Pre-sync the signals to the fresh instance so the effects below start
  // from a consistent state (their first run must be a no-op).
  const initial: KitStateSnapshot = kit.getSnapshot();
  activeModules.value = initial.modules as typeof activeModules.value;
  selectedModuleId.value = initial.selectedModuleId;
  activeAddress.value = initial.activeAddress;
  allowedWallets.value = initial.allowedWallets as typeof allowedWallets.value;
  hardwareWalletPaths.value = initial.hardwareWalletPaths as typeof hardwareWalletPaths.value;
  wcSessionPaths.value = initial.wcSessionPaths as typeof wcSessionPaths.value;
  selectedNetwork.value = initial.selectedNetwork;

  // Instance → signals
  const unsubscribe = kit.subscribe((snapshot: KitStateSnapshot): void => {
    if (activeModules.value !== snapshot.modules) activeModules.value = snapshot.modules as typeof activeModules.value;
    if (selectedModuleId.value !== snapshot.selectedModuleId) selectedModuleId.value = snapshot.selectedModuleId;
    if (activeAddress.value !== snapshot.activeAddress) activeAddress.value = snapshot.activeAddress;
    if (allowedWallets.value !== snapshot.allowedWallets) {
      allowedWallets.value = snapshot.allowedWallets as typeof allowedWallets.value;
    }
    if (hardwareWalletPaths.value !== snapshot.hardwareWalletPaths) {
      hardwareWalletPaths.value = snapshot.hardwareWalletPaths as typeof hardwareWalletPaths.value;
    }
    if (wcSessionPaths.value !== snapshot.wcSessionPaths) {
      wcSessionPaths.value = snapshot.wcSessionPaths as typeof wcSessionPaths.value;
    }
    if (selectedNetwork.value !== snapshot.selectedNetwork) selectedNetwork.value = snapshot.selectedNetwork;
  });

  // Signals → instance. Each effect's first run finds the (pre-synced)
  // values equal and does nothing, but still registers the signal
  // dependencies for future runs.
  const disposals: Array<() => void> = [];
  const bridgeEffect = (run: () => void): void => {
    disposals.push(effect(run));
  };
  bridgeEffect(() => {
    if (activeModules.value !== kit.getSnapshot().modules) kit.setModules(activeModules.value);
  });
  bridgeEffect(() => {
    if (selectedModuleId.value !== kit.getSnapshot().selectedModuleId) {
      kit.setWalletState({ selectedModuleId: selectedModuleId.value });
    }
  });
  bridgeEffect(() => {
    if (activeAddress.value !== kit.getSnapshot().activeAddress) {
      kit.setWalletState({ activeAddress: activeAddress.value });
    }
  });
  bridgeEffect(() => {
    if (allowedWallets.value !== kit.getSnapshot().allowedWallets) {
      kit.setWalletState({ allowedWallets: allowedWallets.value });
    }
  });
  bridgeEffect(() => {
    if (hardwareWalletPaths.value !== kit.getSnapshot().hardwareWalletPaths) {
      kit.setWalletState({ hardwareWalletPaths: hardwareWalletPaths.value });
    }
  });
  bridgeEffect(() => {
    if (wcSessionPaths.value !== kit.getSnapshot().wcSessionPaths) {
      kit.setWalletState({ wcSessionPaths: wcSessionPaths.value });
    }
  });
  bridgeEffect(() => {
    if (selectedNetwork.value !== kit.getSnapshot().selectedNetwork) {
      kit.setNetworkState(selectedNetwork.value);
    }
  });

  return (): void => {
    unsubscribe();
    for (const dispose of disposals) dispose();
  };
}
