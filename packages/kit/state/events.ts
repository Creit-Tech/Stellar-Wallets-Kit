import type { Kit, KitEvents } from "@stellar-wallets-kit/core";
import { getDefaultKit } from "./default-instance.js";

export type { Subject } from "@stellar-wallets-kit/core";

let boundEvents: KitEvents | undefined;

/**
 * Binds the compatibility subjects below to a kit instance's events. Called
 * when the default instance gets created.
 */
export function bindKitEvents(kit: Kit): void {
  boundEvents = kit.events;
}

function target(): KitEvents {
  if (!boundEvents) {
    // Lazily creating the default kit here keeps module evaluation free of
    // storage access (SSR-safe) while preserving the V2 import surface.
    bindKitEvents(getDefaultKit());
  }
  return boundEvents as KitEvents;
}

function lazySubject<K extends keyof KitEvents>(key: K): KitEvents[K] {
  return new Proxy({} as KitEvents[K], {
    get(_, prop) {
      const subject = target()[key] as unknown as Record<string | symbol, unknown>;
      const value = subject[prop];
      return typeof value === "function" ? value.bind(subject) : value;
    },
  });
}

/**
 * Compatibility subjects bound to the default kit instance. For new code,
 * prefer `instance.events.*` (or `instance.on(...)`) so your code works with
 * any instance, not just the default one.
 *
 * @deprecated Use the instance API instead.
 */
export const moduleSelectedEvent = lazySubject("moduleSelected") as ReturnType<typeof lazySubject<"moduleSelected">>;
/**
 * @deprecated Use the instance API instead.
 */
export const addressUpdatedEvent = lazySubject("addressUpdated") as ReturnType<typeof lazySubject<"addressUpdated">>;
/**
 * @deprecated Use the instance API instead.
 */
export const closeEvent = lazySubject("close") as ReturnType<typeof lazySubject<"close">>;
/**
 * @deprecated Use the instance API instead.
 */
export const disconnectEvent = lazySubject("disconnect") as ReturnType<typeof lazySubject<"disconnect">>;

// (No type re-exports here on purpose: the ./types subpath owns the shared
// type surface, and duplicate star re-exports would create ambiguous names
// in the root entry.)
