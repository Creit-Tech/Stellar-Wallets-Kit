import type { ISupportedWallet, Kit, ModuleInterface, Unsubscribe } from "@stellar-wallets-kit/core";
import { rdnsToProductId } from "@stellar-wallets-kit/modules/sep60";
import type { Sep60Discovery, StellarProviderDetail, StellarProviderInfo } from "@stellar-wallets-kit/sep60";
import type { StellarWalletsKitSep60Params } from "../types/sdk.js";

const DEFAULT_SETTLE_MS = 500;

type Sep60Runtime = typeof import("@stellar-wallets-kit/sep60");
type Sep60Options = StellarWalletsKitSep60Params;

/** Canonical rdns identities are stable across sessions; UUIDs deliberately are not. */
function productIdFor(info: StellarProviderInfo): string {
  return info.rdns.toLowerCase();
}

function normalizedRdnsMap(extra: Record<string, string> | undefined): Map<string, string> {
  return new Map(
    Object.entries({ ...rdnsToProductId, ...extra }).map(([rdns, productId]) => [rdns.toLowerCase(), productId]),
  );
}

function currentWallets(kit: Kit): ISupportedWallet[] {
  return [...kit.getSnapshot().allowedWallets];
}

/**
 * Browser discovery lives outside core. One coordinator is associated with the
 * facade's kit, while KitUi uses this same entry point when its picker opens.
 */
class Sep60Coordinator {
  private active = false;
  private failed = false;
  private options: Sep60Options = {};
  private rdnsMap = normalizedRdnsMap(undefined);
  private runtime: Sep60Runtime | undefined;
  private discovery: Sep60Discovery | undefined;
  private startPromise: Promise<void> | undefined;
  private unsubscribe: (() => void) | undefined;
  private refreshPromise: Promise<ISupportedWallet[]> | undefined;
  private refreshScheduled = false;
  private needsRefresh = false;
  private claimedLegacyIds = new Set<string>();
  private dynamicModules = new Set<ModuleInterface>();
  private disposeUnsubscribe: Unsubscribe;

  constructor(readonly kit: Kit) {
    this.disposeUnsubscribe = kit.onDispose(() => this.stop());
  }

  configure(options: Sep60Options | undefined): void {
    const enabled = options?.enabled === true;
    this.options = options ?? {};
    this.rdnsMap = normalizedRdnsMap(this.options.extraRdnsMap);

    if (!enabled) {
      this.active = false;
      this.needsRefresh = false;
      this.claimedLegacyIds.clear();
      this.unsubscribe?.();
      this.unsubscribe = undefined;
      return;
    }

    const wasActive = this.active;
    this.active = true;
    if (!wasActive) this.failed = false;
    this.start();
    if (this.discovery && !this.unsubscribe) {
      this.unsubscribe = this.discovery.subscribe((detail) => this.handleAnnouncement(detail));
    }
    if (this.discovery) {
      const changed = this.processDetails(this.discovery.getProviders(), true);
      if (changed) this.scheduleRefresh();
    }
  }

  isEnabled(): boolean {
    return this.active;
  }

  isClaimedLegacy(productId: string): boolean {
    return this.active && this.claimedLegacyIds.has(productId);
  }

  refresh(): Promise<ISupportedWallet[]> {
    if (!this.active || typeof window === "undefined") return this.kit.refreshSupportedWallets();
    if (this.refreshPromise) return this.refreshPromise;

    const promise = this.performRefresh();
    this.refreshPromise = promise;
    const clear = (): void => {
      if (this.refreshPromise !== promise) return;
      this.refreshPromise = undefined;
      if (this.needsRefresh) {
        this.needsRefresh = false;
        this.scheduleRefresh();
      }
    };
    void promise.then(clear, clear);
    return promise;
  }

  /** Leaves no active instance state while retaining the required page listener. */
  stop(): void {
    this.active = false;
    this.disposeUnsubscribe();
    this.needsRefresh = false;
    this.refreshScheduled = false;
    this.claimedLegacyIds.clear();
    this.dynamicModules.clear();
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.discovery?.stop();
    if (coordinators.get(this.kit) === this) coordinators.delete(this.kit);
  }

  private start(): void {
    if (!this.active || this.failed || this.startPromise || this.discovery || typeof window === "undefined") return;

    this.startPromise = import("@stellar-wallets-kit/sep60")
      .then((runtime) => {
        this.runtime = runtime;
        if (!this.active) {
          this.startPromise = undefined;
          return;
        }

        this.discovery = new runtime.Sep60Discovery();
        this.unsubscribe = this.discovery.subscribe((detail) => this.handleAnnouncement(detail));
        this.processDetails(this.discovery.getProviders(), true);
      })
      .catch((error: unknown) => {
        this.failed = true;
        console.error("Stellar Wallets Kit could not initialize SEP-60 discovery; using legacy modules only.", error);
      });
  }

  private async performRefresh(): Promise<ISupportedWallet[]> {
    this.start();
    await this.startPromise;
    if (!this.active) return currentWallets(this.kit);
    if (this.failed || !this.discovery) return this.kit.refreshSupportedWallets();

    for (;;) {
      try {
        await this.discovery.requestProviders(this.settleMs());
      } catch (error) {
        console.error("Stellar Wallets Kit SEP-60 request failed; using legacy modules only.", error);
        return this.kit.refreshSupportedWallets();
      }
      if (!this.active) return currentWallets(this.kit);

      // Read the live map rather than only the settled array: an announcement
      // queued between timer resolution and this continuation is included too.
      this.processDetails(this.discovery.getProviders(), true);
      this.needsRefresh = false;
      let wallets: ISupportedWallet[];
      try {
        wallets = await this.kit.refreshSupportedWallets();
      } catch (error) {
        if (!(error instanceof Error) || !error.message.includes("has been disposed")) throw error;
        this.stop();
        return currentWallets(this.kit);
      }
      if (!this.active) return currentWallets(this.kit);
      if (!this.needsRefresh) return wallets;
      // A late announcement changed modules or claim state during availability
      // checks. Repeat so no caller receives that stale wallet list.
    }
  }

  private settleMs(): number {
    const value = this.options.settleMs ?? DEFAULT_SETTLE_MS;
    return Number.isFinite(value) && value >= 0 ? value : DEFAULT_SETTLE_MS;
  }

  private handleAnnouncement(detail: StellarProviderDetail): void {
    if (!this.active) return;
    const changed = this.processDetails([detail], false);
    if (!changed) return;

    if (this.refreshPromise) {
      this.needsRefresh = true;
      return;
    }
    this.scheduleRefresh();
  }

  private scheduleRefresh(): void {
    if (!this.active || this.refreshScheduled) return;
    this.refreshScheduled = true;
    queueMicrotask(() => {
      this.refreshScheduled = false;
      if (!this.active) return;
      void this.refresh().catch((error: unknown) => {
        console.error("Stellar Wallets Kit could not refresh wallets after a SEP-60 announcement.", error);
      });
    });
  }

  /** Returns whether module or legacy-claim state changed. */
  private processDetails(details: readonly StellarProviderDetail[], reconcileClaims: boolean): boolean {
    if (!this.active || !this.runtime) return false;

    for (const module of this.dynamicModules) {
      if (!this.kit.modules.includes(module)) this.dynamicModules.delete(module);
    }

    const nextClaims = reconcileClaims ? new Set<string>() : new Set(this.claimedLegacyIds);
    const pendingModules: ModuleInterface[] = [];
    const pendingIds = new Set(this.kit.modules.map((module) => module.productId));
    let claimsChanged = false;
    let duplicateLogged = false;

    for (const detail of details) {
      const rdns = detail.info.rdns.toLowerCase();
      const mappedId = this.rdnsMap.get(rdns);
      const mappedClaim =
        mappedId && this.kit.modules.some((module) => !this.dynamicModules.has(module) && module.productId === mappedId)
          ? mappedId
          : undefined;
      const canonicalClaim = this.kit.modules.find(
        (module) => !this.dynamicModules.has(module) && module.productId.toLowerCase() === rdns,
      )?.productId;
      // Explicit aliases can route an rdns to a non-canonical custom module.
      // Otherwise a module whose productId is the canonical rdns claims it
      // directly, without a registry entry.
      const claimedId = mappedClaim ?? canonicalClaim;

      if (claimedId) {
        if (!nextClaims.has(claimedId) && !reconcileClaims) claimsChanged = true;
        nextClaims.add(claimedId);
        if (!this.claimedLegacyIds.has(claimedId) && !duplicateLogged) {
          console.debug(`SEP-60 announcement for "${detail.info.rdns}" is claimed by module "${claimedId}".`);
          duplicateLogged = true;
        }
        continue;
      }

      const productId = productIdFor(detail.info);
      if (!productId || pendingIds.has(productId)) continue;
      pendingIds.add(productId);
      pendingModules.push(this.runtime.createSep60Module(detail));
    }

    if (reconcileClaims) {
      claimsChanged =
        nextClaims.size !== this.claimedLegacyIds.size || [...nextClaims].some((id) => !this.claimedLegacyIds.has(id));
    }
    this.claimedLegacyIds = nextClaims;

    if (pendingModules.length === 0) return claimsChanged;
    try {
      this.kit.registerModules(pendingModules);
      for (const module of pendingModules) this.dynamicModules.add(module);
      return true;
    } catch (error) {
      // A second refresh cannot win the same registration because refreshes are
      // coalesced, but core disposal or an external setModules call can race us.
      if (pendingModules.every((module) => this.kit.modules.some(({ productId }) => productId === module.productId))) {
        return claimsChanged;
      }
      this.stop();
      console.error("Stellar Wallets Kit stopped SEP-60 registration after a kit lifecycle error.", error);
      return claimsChanged;
    }
  }
}

const coordinators = new WeakMap<Kit, Sep60Coordinator>();

export function configureSep60(kit: Kit, options: Sep60Options | undefined): void {
  let coordinator = coordinators.get(kit);
  if (!coordinator) {
    if (options?.enabled !== true) return;
    coordinator = new Sep60Coordinator(kit);
    coordinators.set(kit, coordinator);
  }
  coordinator.configure(options);
}

/** Uses SEP-60 only for an enabled kit; all other callers keep core behavior. */
export function refreshSupportedWallets(kit: Kit): Promise<ISupportedWallet[]> {
  const coordinator = coordinators.get(kit);
  return coordinator?.isEnabled() ? coordinator.refresh() : kit.refreshSupportedWallets();
}

/** True when legacy precedence must suppress an unavailable install/open entry. */
export function isSep60ClaimedLegacy(kit: Kit, productId: string): boolean {
  return coordinators.get(kit)?.isClaimedLegacy(productId) ?? false;
}

/** Test/default-instance teardown; UI session disposal deliberately does not call this. */
export function resetSep60(kit: Kit): void {
  coordinators.get(kit)?.stop();
}
