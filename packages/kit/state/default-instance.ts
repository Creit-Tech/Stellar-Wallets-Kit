import { Kit } from "@stellar-wallets-kit/core";
import { bindKitEvents } from "./events.js";
import { installStateBridge } from "./bridge.js";
import { resetSep60 } from "../sdk/sep60.js";

let instance: Kit | undefined;
let disposeBridge: (() => void) | undefined;

/**
 * The default kit instance shared by the static `StellarWalletsKit` facade,
 * the compatibility `./state` view and the built-in UI.
 *
 * Created lazily on first access so importing the package never touches
 * storage (SSR-safe).
 */
export function getDefaultKit(): Kit {
  if (!instance) {
    // Only the V2 compatibility facade implicitly reuses the legacy keys.
    // Independent `new Kit()` instances default to isolated in-memory state.
    instance = new Kit({ persistSession: true });
    bindKitEvents(instance);
    disposeBridge = installStateBridge(instance);
  }
  return instance;
}

/** Test-only: forgets the default instance and tears down its bridge. */
export function resetDefaultKit(): void {
  if (instance) resetSep60(instance);
  disposeBridge?.();
  disposeBridge = undefined;
  instance = undefined;
}
