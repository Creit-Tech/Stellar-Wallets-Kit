import type { IKitError } from "./types.js";

/**
 * Normalizes any thrown value into the kit's `IKitError` shape. Pure and
 * side-effect free, so importing error handling does not implicitly import
 * session state.
 */
export function parseError(e: any): IKitError {
  return {
    code: e?.error?.code || e?.code || -1,
    message: e?.error?.message || e?.message || (typeof e === "string" && e) || "Unhandled error from the wallet",
    ext: e?.error?.ext || e?.ext,
  };
}
