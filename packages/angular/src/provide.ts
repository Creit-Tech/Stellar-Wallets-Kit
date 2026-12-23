import { makeEnvironmentProviders, type EnvironmentProviders } from "@angular/core";
import { Kit } from "@stellar-wallets-kit/core";
import { configureSep60 } from "@stellar-wallets-kit/kit/sdk";
import { getDefaultKit } from "@stellar-wallets-kit/kit/state";
import type { KitConfigWithSep60 } from "@stellar-wallets-kit/kit/types";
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
export function provideStellarWalletsKit(instanceOrConfig?: Kit | KitConfigWithSep60): EnvironmentProviders {
  return makeEnvironmentProviders([
    {
      provide: STELLAR_WALLETS_KIT,
      useFactory: (): Kit => {
        if (instanceOrConfig instanceof Kit) return instanceOrConfig;
        if (instanceOrConfig) {
          const { sep60, ...coreConfig } = instanceOrConfig;
          const kit = new Kit(coreConfig);
          configureSep60(kit, sep60);
          return kit;
        }
        return getDefaultKit();
      },
    },
  ]);
}
