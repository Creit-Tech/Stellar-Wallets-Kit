import { makeEnvironmentProviders, type EnvironmentProviders } from "@angular/core";
import { Kit, type KitConfig } from "@stellar-wallets-kit/core";
import { getDefaultKit } from "@stellar-wallets-kit/kit/state";
import { STELLAR_WALLETS_KIT } from "./token.js";

/**
 * Provides a kit instance to the Angular injector tree.
 *
 * - `provideStellarWalletsKit()` - the shared default kit instance (the one
 *   behind the static `StellarWalletsKit` facade).
 * - `provideStellarWalletsKit(kit)` - an existing instance.
 * - `provideStellarWalletsKit(config)` - a dedicated instance created for
 *   the application. The instance is not disposed automatically; call
 *   `disconnect()`/`dispose()` explicitly when your application is done
 *   with it.
 */
export function provideStellarWalletsKit(instanceOrConfig?: Kit | KitConfig): EnvironmentProviders {
  return makeEnvironmentProviders([
    {
      provide: STELLAR_WALLETS_KIT,
      useFactory: (): Kit => {
        if (instanceOrConfig instanceof Kit) return instanceOrConfig;
        if (instanceOrConfig) return new Kit(instanceOrConfig);
        return getDefaultKit();
      },
    },
  ]);
}
