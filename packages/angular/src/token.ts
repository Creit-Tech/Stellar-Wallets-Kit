import { InjectionToken } from "@angular/core";
import type { Kit } from "@stellar-wallets-kit/core";

/**
 * Injection token holding the kit instance configured through
 * `provideStellarWalletsKit(...)`. When the provider is not used, the
 * `KitService` falls back to the shared default kit instance.
 */
export const STELLAR_WALLETS_KIT = new InjectionToken<Kit>("STELLAR_WALLETS_KIT");
