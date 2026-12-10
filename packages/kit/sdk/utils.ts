import { getDefaultKit } from "../state/default-instance.js";

export { parseError } from "@stellar-wallets-kit/core";

/**
 * Disconnects the default kit instance's wallet.
 *
 * @deprecated Prefer the instance API: `instance.disconnect()` (or the static
 * `StellarWalletsKit.disconnect()`).
 */
export function disconnect(): Promise<void> {
  return getDefaultKit().disconnect();
}
