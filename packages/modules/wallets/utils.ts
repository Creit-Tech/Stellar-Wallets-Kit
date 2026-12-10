import type { ModuleInterface } from "@stellar-wallets-kit/core";
import { AlbedoModule } from "./albedo.js";
import { VarialModule } from "./varial.js";
import { LobstrModule } from "./lobstr.js";
import { RabetModule } from "./rabet.js";
import { xBullModule } from "./xbull.js";
import { HanaModule } from "./hana.js";
import { KleverModule } from "./klever.js";
import { MetaMaskModule } from "./metamask.js";
import { OneKeyModule } from "./onekey.js";
import { BitgetModule } from "./bitget.js";
import { FordefiModule } from "./fordefi.js";
import { CactusLinkModule } from "./cactuslink.js";
import { DcentModule } from "./dcent.js";
import { ScopulyModule } from "./scopuly.js";
import { GhostsigModule } from "./ghostsig.js";
import { NoirModule } from "./noir.js";
import { LockerModule } from "./locker.js";
import { xBullV2Module } from "./xbull-v2.js";

/**
 * This method returns all modules that don't require extra configuration before they can be loaded
 * You can provide a filter function if needed
 *
 * Note: If you are the creator of a module and you want the module to be listed here, the module must not require any extra configuration nor polyfills (everything should be include already in your module's dependencies).
 * If your module requires some extra polyfill or configuration then the user of the kit needs to include it manually.
 */
export function defaultModules(opts?: { filterBy: (module: ModuleInterface) => boolean }): ModuleInterface[] {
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
