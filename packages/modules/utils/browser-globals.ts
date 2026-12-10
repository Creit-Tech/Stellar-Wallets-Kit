import { Buffer } from "buffer";

/**
 * Some WalletConnect/hardware vendor bundles still reference the Node Buffer
 * global. Install the browser implementation at the last responsible moment,
 * without making application HTML preemptively provide a Node global.
 */
export function ensureVendorBuffer(): void {
  if (typeof globalThis.Buffer === "undefined") globalThis.Buffer = Buffer;
}
