import type { ModuleInterface } from "../../types/mod.ts";
import { AlbedoModule } from "./albedo.module.ts";
import { VarialModule } from "./varial.module.ts";
import { LobstrModule } from "./lobstr.module.ts";
import { RabetModule } from "./rabet.module.ts";
import { xBullModule } from "./xbull.module.ts";
import { HanaModule } from "./hana.module.ts";
import { KleverModule } from "./klever.module.ts";
import { MetaMaskModule } from "./metamask.module.ts";
import { OneKeyModule } from "./onekey.module.ts";
import { BitgetModule } from "./bitget.module.ts";
import { FordefiModule } from "./fordefi.module.ts";
import { CactusLinkModule } from "./cactuslink.module.ts";
import { DcentModule } from "./dcent.module.ts";
import { ScopulyModule } from "./scopuly.module.ts";
import { GhostsigModule } from "./ghostsig.module.ts";
import { NoirModule } from "./noir.module.ts";
import { LockerModule } from "./locker.module.ts";
import { xBullV2Module } from "./xbull-v2.module.ts";

/**
 * This method returns all modules that don't require extra configuration before they can be loaded
 * You can provide a filter function if needed
 *
 * Note: If you are the creator of a module and you want the module to be listed here, the module must not require any extra configuration nor polyfills (everything should be include already in your module's dependencies).
 * If your module requires some extra polyfill or configuration then the user of the kit needs to include it manually.
 */
export function defaultModules(opts?: {
  filterBy: (module: ModuleInterface) => boolean;
}): ModuleInterface[] {
  const modules: ModuleInterface[] = [
    new AlbedoModule(),
    new VarialModule(),
    new FordefiModule(),
    new RabetModule(),
    new xBullModule(),
    new xBullV2Module(),
    new LobstrModule(),
    new HanaModule(),
    new KleverModule(),
    new OneKeyModule(),
    new BitgetModule(),
    new CactusLinkModule(),
    new DcentModule(),
    new ScopulyModule(),
    new MetaMaskModule(),
    new GhostsigModule(),
    new NoirModule(),
    new LockerModule(),
  ];
  return opts?.filterBy ? modules.filter(opts.filterBy) : modules;
}

/**
 * This method only returns those modules from wallets that follow exactly the SEP-43 standard and don't require extra configuration before they can be loaded
 * You can provide a filter function if needed
 *
 * Note: If you are the creator of a module and you want the module to be listed here, the module must not require any extra configuration nor polyfills (everything should be included already in your module's dependencies).
 * If your module requires some extra polyfill or configuration then the user of the kit needs to include it manually.
 */
export function sep43Modules(opts?: { filterBy: (module: ModuleInterface) => boolean }): ModuleInterface[] {
  const modules: ModuleInterface[] = [
    new VarialModule(),
    new DcentModule(),
    new MetaMaskModule(),
    new GhostsigModule(),
    new xBullV2Module(),
    new NoirModule(),
    new LockerModule(),
  ];
  return opts?.filterBy ? modules.filter(opts.filterBy) : modules;
}
