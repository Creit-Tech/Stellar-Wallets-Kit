import {
  createMemoryStorage,
  createStorage,
  readStorageJson,
  readStorageString,
  removeStorageKey,
  writeStorageJson,
} from "../storage.js";
import {
  type ISupportedWallet,
  type KitStateSnapshot,
  LocalStorageKeys,
  type ModuleInterface,
  type StateChangeListener,
  type StorageLike,
  type Unsubscribe,
  Networks,
} from "../types.js";

interface MutableKitState {
  modules: ModuleInterface[];
  selectedModuleId: string | undefined;
  activeAddress: string | undefined;
  selectedNetwork: Networks;
  allowedWallets: ISupportedWallet[];
  hardwareWalletPaths: Array<{ publicKey: string; index: number }>;
  wcSessionPaths: Array<{ publicKey: string; topic: string }>;
}

/**
 * Instance-owned store. Every kit instance owns one of these; nothing here is
 * process-global, so multiple kits can coexist without leaking state into
 * each other.
 */
export class KitStore {
  private state: MutableKitState;
  private snapshot: KitStateSnapshot;
  private listeners = new Set<StateChangeListener>();
  private readonly storage: StorageLike;

  /** The guarded persistence adapter owned by this store. */
  get storageAccessor(): StorageLike {
    return this.storage;
  }

  constructor(
    opts: {
      storage?: StorageLike;
      storageNamespace?: string;
      persistSession?: boolean;
    } = {},
  ) {
    this.storage =
      opts.storage ??
      (opts.persistSession === true || opts.storageNamespace !== undefined
        ? createStorage(opts.storageNamespace)
        : createMemoryStorage());

    this.state = {
      modules: [],
      selectedModuleId: readStorageString(this.storage, LocalStorageKeys.selectedModuleId) ?? undefined,
      activeAddress: readStorageString(this.storage, LocalStorageKeys.activeAddress) ?? undefined,
      selectedNetwork: Networks.PUBLIC,
      allowedWallets: [],
      hardwareWalletPaths: readStorageJson(this.storage, LocalStorageKeys.hardwareWalletPaths, []),
      wcSessionPaths: readStorageJson(this.storage, LocalStorageKeys.wcSessionPaths, []),
    };
    this.snapshot = this.buildSnapshot();
  }

  getSnapshot(): KitStateSnapshot {
    return this.snapshot;
  }

  /**
   * Subscribes to state changes. The listener is called on every change after
   * the subscription; the returned function is an idempotent unsubscribe.
   */
  subscribe(listener: StateChangeListener): Unsubscribe {
    this.listeners.add(listener);
    let active = true;
    return (): void => {
      if (!active) return;
      active = false;
      this.listeners.delete(listener);
    };
  }

  /** Releases every state subscription owned by this store. */
  dispose(): void {
    this.listeners.clear();
  }

  /** Applies a partial state change, notifies listeners and persists. */
  set(partial: Partial<MutableKitState>): void {
    let changed = false;
    for (const key of Object.keys(partial) as Array<keyof MutableKitState>) {
      if (this.state[key] !== partial[key]) {
        (this.state as unknown as Record<string, unknown>)[key] = partial[key];
        changed = true;
      }
    }
    if (!changed) return;

    this.snapshot = this.buildSnapshot();
    this.persist(partial);
    for (const listener of [...this.listeners]) listener(this.snapshot);
  }

  private buildSnapshot(): KitStateSnapshot {
    return Object.freeze({
      modules: Object.freeze([...this.state.modules]),
      selectedModuleId: this.state.selectedModuleId,
      activeAddress: this.state.activeAddress,
      selectedNetwork: this.state.selectedNetwork,
      allowedWallets: Object.freeze([...this.state.allowedWallets]),
      hardwareWalletPaths: Object.freeze([...this.state.hardwareWalletPaths]),
      wcSessionPaths: Object.freeze([...this.state.wcSessionPaths]),
    });
  }

  /**
   * Write-through persistence, preserving the exact V2 keys and value shapes.
   * Every write is guarded: persistence failures never break the kit.
   */
  private persist(partial: Partial<MutableKitState>): void {
    if ("activeAddress" in partial) {
      if (this.state.activeAddress) {
        this.setItemGuarded(LocalStorageKeys.activeAddress, this.state.activeAddress);
      } else {
        removeStorageKey(this.storage, LocalStorageKeys.activeAddress);
      }
    }

    if ("selectedModuleId" in partial) {
      if (this.state.selectedModuleId) {
        this.setItemGuarded(LocalStorageKeys.selectedModuleId, this.state.selectedModuleId);
        this.trackUsedWallet(this.state.selectedModuleId);
      } else {
        removeStorageKey(this.storage, LocalStorageKeys.selectedModuleId);
      }
    }

    if ("hardwareWalletPaths" in partial) {
      writeStorageJson(this.storage, LocalStorageKeys.hardwareWalletPaths, this.state.hardwareWalletPaths);
    }

    if ("wcSessionPaths" in partial) {
      writeStorageJson(this.storage, LocalStorageKeys.wcSessionPaths, this.state.wcSessionPaths);
    }
  }

  /** Keeps the "recently used wallets" ordering the modal sorts by. */
  private trackUsedWallet(productId: string): void {
    try {
      const raw = this.storage.getItem(LocalStorageKeys.usedWalletsIds);
      const usedWalletsIds: Set<string> = raw ? new Set(JSON.parse(raw)) : new Set();
      if (usedWalletsIds.has(productId)) {
        usedWalletsIds.delete(productId);
      }
      writeStorageJson(this.storage, LocalStorageKeys.usedWalletsIds, [productId, ...usedWalletsIds]);
    } catch (e) {
      console.error(e);
    }
  }

  private setItemGuarded(key: LocalStorageKeys, value: string): void {
    try {
      this.storage.setItem(key, value);
    } catch {
      // Persistence is best-effort; the kit keeps working from memory.
    }
  }

  /** Reads back the recently used wallets order (used by the UI sorting). */
  getUsedWalletsIds(): string[] {
    return readStorageJson<string[]>(this.storage, LocalStorageKeys.usedWalletsIds, []);
  }
}
