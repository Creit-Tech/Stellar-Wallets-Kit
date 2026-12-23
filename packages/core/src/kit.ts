import { KitStore } from "./state/store.js";
import { createKitEvents, type KitEvents, type Subject } from "./events.js";
import {
  type IOnChangeEvent,
  type ISupportedWallet,
  type KitConfig,
  KitEventType,
  type KitEventDisconnected,
  type KitEventStateUpdated,
  type KitEventWalletSelected,
  type ModuleContext,
  type ModuleInterface,
  type Networks,
  type StateChangeListener,
  type Unsubscribe,
} from "./types.js";

const SUPPORTED_WALLETS_TIMEOUT = 1000;
const PLATFORM_WRAPPER_TIMEOUT = 500;

async function availabilityWithTimeout(check: () => Promise<boolean>, timeoutMs: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), timeoutMs);
    });
    return await Promise.race([Promise.resolve().then(check), timeout]).catch(() => false);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/**
 * Tracks which kit instance a module is currently attached to, so a module
 * instance cannot be silently registered on two different kits (which would
 * leak state between instances). Re-registering on the same kit is allowed.
 */
const moduleOwner = new WeakMap<ModuleInterface, Kit>();

/**
 * A headless kit instance.
 *
 * Owns the registered modules, the selected wallet, the active address, the
 * selected network, the supported-wallet cache, subscriptions and
 * persistence. It performs no DOM work, so it is safe to construct and use
 * during Node.js/SSR; wallet operations themselves still require the actual
 * browser/device/wallet.
 *
 * Applications that need explicit ownership, multiple instances or framework
 * adapters should use instances directly. The default package keeps a static
 * `StellarWalletsKit` facade over one shared default instance for V2-style
 * usage.
 */
export class Kit {
  private store: KitStore;
  readonly events: KitEvents;

  constructor(config: KitConfig = {}) {
    this.store = new KitStore({
      storage: config.storage,
      storageNamespace: config.storageNamespace,
      persistSession: config.persistSession,
    });
    this.events = createKitEvents();
    if (config.modules?.length || config.network || config.selectedWalletId) {
      this.init(config);
    }
  }

  /**
   * Configures the instance. Can be called again to replace the registered
   * modules or update the network/selection (the static V2 facade relies on
   * this for repeated `StellarWalletsKit.init(...)` calls).
   */
  init(config: KitConfig): void {
    this.assertActive();
    if (config.modules) {
      this.setModules(config.modules);
    }
    if (config.selectedWalletId) {
      this.setWallet(config.selectedWalletId);
    }
    if (config.network) {
      this.setNetwork(config.network);
    }
  }

  private disposed = false;
  private disposePromise: Promise<void> | undefined;
  private disposalListeners = new Set<() => void>();
  private moduleChangeUnsubscribes = new Map<ModuleInterface, Unsubscribe>();

  private assertActive(): void {
    if (this.disposed) throw new Error("This kit instance has been disposed.");
  }

  /**
   * Registers modules on this instance. A module instance can only be
   * registered on one kit at a time; registering it on a second kit throws.
   * Call `defaultModules()`/`sep43Modules()` again (or instantiate modules)
   * to get independent instances.
   */
  setModules(modules: ModuleInterface[]): void {
    this.assertActive();
    if (new Set(modules).size !== modules.length) {
      throw new Error("The same module instance cannot be registered more than once on a kit.");
    }

    // Validate the complete batch before causing any side effects.
    for (const module of modules) {
      const owner = moduleOwner.get(module);
      if (owner && owner !== this) {
        throw new Error(
          `Module "${module.productId}" is already registered on another kit instance. ` +
            `Create a new module instance (e.g. call defaultModules() again) instead of sharing it.`,
        );
      }
    }

    const current = this.store.getSnapshot().modules;
    const attached: ModuleInterface[] = [];
    try {
      for (const module of modules) {
        // Re-applying configuration must not duplicate attach/onChange work.
        if (moduleOwner.get(module) === this) continue;
        try {
          module.attach?.(this.createModuleContext());
          moduleOwner.set(module, this);
          const unsubscribe = module.onChange?.((event) => this.handleModuleChange(module, event));
          if (typeof unsubscribe === "function") this.moduleChangeUnsubscribes.set(module, unsubscribe);
          attached.push(module);
        } catch (error) {
          if (moduleOwner.get(module) === this) this.cleanupModule(module);
          throw error;
        }
      }
    } catch (error) {
      for (const module of attached.reverse()) this.cleanupModule(module);
      throw error;
    }

    for (const module of current) {
      if (!modules.includes(module)) this.cleanupModule(module);
    }
    this.modulesGeneration += 1;
    this.discovery = undefined;
    this.store.set({ modules: [...modules] });
  }

  /**
   * Adds modules without replacing or reattaching the modules already owned by
   * this kit. Product IDs must be unique because selection and picker entries
   * use them as their stable identity.
   */
  registerModules(modules: ModuleInterface[]): void {
    this.assertActive();
    if (modules.length === 0) return;
    if (new Set(modules).size !== modules.length) {
      throw new Error("The same module instance cannot be registered more than once on a kit.");
    }

    const current = [...this.store.getSnapshot().modules];
    const currentInstances = new Set(current);
    const productIds = new Set(current.map((module) => module.productId));
    for (const module of modules) {
      if (currentInstances.has(module)) {
        throw new Error("The same module instance cannot be registered more than once on a kit.");
      }
      if (productIds.has(module.productId)) {
        throw new Error(`A module with product id "${module.productId}" is already registered on this kit.`);
      }
      productIds.add(module.productId);
    }

    this.setModules([...current, ...modules]);
  }

  private handleModuleChange(module: ModuleInterface, event: IOnChangeEvent): void {
    if (this.disposed) return;
    const snapshot = this.store.getSnapshot();
    if (!snapshot.modules.includes(module) || snapshot.selectedModuleId !== module.productId) return;
    if (event.error) {
      this.events.addressUpdated.next(event.error);
      return;
    }

    const address = event.address || undefined;
    const selectedNetwork = event.networkPassphrase as Networks;
    const addressChanged = address !== snapshot.activeAddress;
    this.store.set({
      ...(address ? { activeAddress: address } : {}),
      ...(event.networkPassphrase ? { selectedNetwork } : {}),
    });
    if (address && addressChanged) this.events.addressUpdated.next(address);
  }

  private cleanupModule(module: ModuleInterface): void {
    const unsubscribe = this.moduleChangeUnsubscribes.get(module);
    this.moduleChangeUnsubscribes.delete(module);
    try {
      unsubscribe?.();
    } catch {
      // Listener cleanup is best-effort and must not block module disposal.
    }
    try {
      module.detach?.();
    } catch {
      // Continue releasing ownership even when vendor cleanup fails.
    }
    moduleOwner.delete(module);
  }

  /**
   * Permanently disposes this kit, including vendor resources and listeners.
   * Repeated calls share the same in-flight operation.
   */
  dispose(): Promise<void> {
    if (this.disposePromise) return this.disposePromise;
    this.disposed = true;
    for (const listener of [...this.disposalListeners]) {
      try {
        listener();
      } catch (error) {
        console.error("Error while running a kit disposal listener", error);
      }
    }
    this.disposalListeners.clear();
    this.disposePromise = (async (): Promise<void> => {
      try {
        await this.disconnect();
      } finally {
        for (const module of this.store.getSnapshot().modules) this.cleanupModule(module);
        this.store.set({ modules: [] });
        this.store.dispose();
        for (const events of Object.values(this.events)) events.complete();
      }
    })();
    return this.disposePromise;
  }

  private createModuleContext(): ModuleContext {
    const store = this.store;
    return {
      getNetwork: (): Networks => store.getSnapshot().selectedNetwork,
      getActiveAddress: (): string | undefined => store.getSnapshot().activeAddress,
      getHardwareWalletPaths: (): ReadonlyArray<{ publicKey: string; index: number }> =>
        store.getSnapshot().hardwareWalletPaths,
      setHardwareWalletPaths: (paths: Array<{ publicKey: string; index: number }>): void => {
        store.set({ hardwareWalletPaths: paths });
      },
      getMnemonicPath: (): string | undefined => {
        const snapshot = store.getSnapshot();
        const path = snapshot.hardwareWalletPaths.find((p) => p.publicKey === snapshot.activeAddress);
        return path ? `44'/148'/${path.index}'` : undefined;
      },
      getWcSessionPaths: (): ReadonlyArray<{ publicKey: string; topic: string }> => store.getSnapshot().wcSessionPaths,
      setWcSessionPaths: (paths: Array<{ publicKey: string; topic: string }>): void => {
        store.set({ wcSessionPaths: paths });
      },
      disconnect: (): Promise<void> => this.disconnect(),
      storage: this.storeStorage(),
    };
  }

  private storageLike: import("./types.js").StorageLike | undefined;

  private storeStorage(): import("./types.js").StorageLike {
    if (!this.storageLike) {
      this.storageLike = this.store.storageAccessor;
    }
    return this.storageLike;
  }

  // ---------------------------------------------- State contract ----------------------------------------------

  /** Immutable snapshot of this instance's state. */
  getSnapshot() {
    return this.store.getSnapshot();
  }

  /** Subscribes to this instance's state. Returns an idempotent unsubscribe. */
  subscribe(listener: StateChangeListener): Unsubscribe {
    this.assertActive();
    return this.store.subscribe(listener);
  }

  /**
   * Runs once when final disposal starts. This gives optional integrations a
   * deterministic lifecycle boundary without polling kit state.
   */
  onDispose(listener: () => void): Unsubscribe {
    this.assertActive();
    this.disposalListeners.add(listener);
    return () => {
      this.disposalListeners.delete(listener);
    };
  }

  /** The network passphrase selected on this instance. */
  get network(): Networks {
    return this.store.getSnapshot().selectedNetwork;
  }

  /** The modules registered on this instance. */
  get modules(): readonly ModuleInterface[] {
    return this.store.getSnapshot().modules;
  }

  /**
   * This method sets the active wallet (module) that will be used when calling other methods (for example getAddress).
   */
  setWallet(id: string): void {
    this.assertActive();
    const target = this.store.getSnapshot().modules.find((mod: ModuleInterface): boolean => mod.productId === id);

    if (!target) throw new Error(`Wallet id "${id}" is not and existing module`);

    this.store.set({ selectedModuleId: target.productId });
  }

  /**
   * This method sets the Stellar network the kit will use across calls.
   */
  setNetwork(network: Networks): void {
    this.assertActive();
    this.store.set({ selectedNetwork: network });
  }

  /**
   * Direct state mutation used by the compatibility bridge and the built-in
   * UI controllers. Unlike `setActiveAddress`, it does not emit the
   * address-updated event; the caller decides when an event is due.
   */
  setWalletState(partial: {
    selectedModuleId?: string | undefined;
    activeAddress?: string | undefined;
    allowedWallets?: ISupportedWallet[];
    hardwareWalletPaths?: Array<{ publicKey: string; index: number }>;
    wcSessionPaths?: Array<{ publicKey: string; topic: string }>;
  }): void {
    this.assertActive();
    this.store.set(partial);
  }

  /** Direct network mutation used by the compatibility bridge. */
  setNetworkState(network: Networks): void {
    this.assertActive();
    this.store.set({ selectedNetwork: network });
  }

  /** Reads back the recently used wallets order (used by the UI sorting). */
  getUsedWalletsIds(): string[] {
    return this.store.getUsedWalletsIds();
  }

  get selectedModule(): ModuleInterface {
    this.assertActive();
    const module = this.store
      .getSnapshot()
      .modules.find((mod: ModuleInterface): boolean => mod.productId === this.store.getSnapshot().selectedModuleId);

    if (!module) {
      throw { code: -3, message: "Please set the wallet first" };
    }

    return module;
  }

  // ---------------------------------------------- Wallet Interaction ----------------------------------------------

  /**
   * This method will get you the `address` that's currently active in the Kit's memory. Such address is fetched when the user connects its wallet
   *
   * NOTE: If you want to fetch the address directly from the wallet, use the `fetchAddress` method instead.
   */
  async getAddress(): Promise<{ address: string }> {
    const { activeAddress } = this.store.getSnapshot();
    if (!activeAddress) {
      throw {
        code: -1,
        message: "No wallet has been connected.",
      };
    }

    return { address: activeAddress };
  }

  /**
   * This method will fetch the address from the selected module and update the internal kit's memory
   *
   * NOTE: We suggest that you use `getAddress` when possible instead of this method. Trying to fetch the address from a module
   * that is not ready might cause unexpected behaviors (for example with Varial if no permission has been granted or when the user is using a hardware wallet);
   */
  async fetchAddress(): Promise<{ address: string }> {
    const { address } = await this.selectedModule.getAddress();
    this.setActiveAddress(address);
    return { address };
  }

  /** Updates the active address and notifies the address-updated event. */
  setActiveAddress(address: string): void {
    this.assertActive();
    this.store.set({ activeAddress: address });
    this.events.addressUpdated.next(address);
  }

  signTransaction(
    xdr: string,
    opts?: { networkPassphrase?: string; address?: string; path?: string },
  ): Promise<{ signedTxXdr: string; signerAddress?: string }> {
    return this.selectedModule.signTransaction(xdr, {
      ...opts,
      networkPassphrase: opts?.networkPassphrase || this.store.getSnapshot().selectedNetwork,
    });
  }

  signAuthEntry(
    authEntry: string,
    opts?: { networkPassphrase?: string; address?: string; path?: string },
  ): Promise<{ signedAuthEntry: string; signerAddress?: string }> {
    return this.selectedModule.signAuthEntry(authEntry, {
      ...opts,
      networkPassphrase: opts?.networkPassphrase || this.store.getSnapshot().selectedNetwork,
    });
  }

  signMessage(
    message: string,
    opts?: { networkPassphrase?: string; address?: string; path?: string },
  ): Promise<{ signedMessage: string; signerAddress?: string }> {
    return this.selectedModule.signMessage(message, {
      ...opts,
      networkPassphrase: opts?.networkPassphrase || this.store.getSnapshot().selectedNetwork,
    });
  }

  signAndSubmitTransaction(
    xdr: string,
    opts?: { networkPassphrase?: string; address?: string },
  ): Promise<{ status: "success" | "pending" }> {
    const module = this.selectedModule;

    if (!module.signAndSubmitTransaction) {
      throw {
        code: -3,
        message: `The selected module "${module.productName}" does not support the "signAndSubmitTransaction" method.`,
      };
    }

    return module.signAndSubmitTransaction(xdr, {
      ...opts,
      networkPassphrase: opts?.networkPassphrase || this.store.getSnapshot().selectedNetwork,
    });
  }

  getNetwork(): Promise<{ network: string; networkPassphrase: string }> {
    return this.selectedModule.getNetwork();
  }

  /**
   * Disconnects the active wallet: awaits asynchronous module cleanup, resets
   * only this instance's session state, and emits the disconnect and close
   * events once. Vendor failures during cleanup are swallowed so the reset
   * always happens.
   */
  disconnect(): Promise<void> {
    if (this.disconnectPromise) return this.disconnectPromise;
    if (this.disposed && this.events.disconnect.isCompleted()) return Promise.resolve();

    const operation = this.performDisconnect();
    this.disconnectPromise = operation;
    const clear = (): void => {
      if (this.disconnectPromise === operation) this.disconnectPromise = undefined;
    };
    void operation.then(clear, clear);
    return operation;
  }

  private disconnectPromise: Promise<void> | undefined;

  private async performDisconnect(): Promise<void> {
    const module = this.selectedModuleSafe();
    if (module?.disconnect) {
      try {
        await module.disconnect();
      } catch (e) {
        console.error(`Error while disconnecting from the wallet`, e);
      }
    }

    this.store.set({
      hardwareWalletPaths: [],
      wcSessionPaths: [],
      activeAddress: undefined,
      selectedModuleId: undefined,
    });

    this.events.disconnect.next();
    this.events.close.next();
  }

  private selectedModuleSafe(): ModuleInterface | undefined {
    const { modules, selectedModuleId } = this.store.getSnapshot();
    return modules.find((m) => m.productId === selectedModuleId);
  }

  /**
   * Evaluates every registered module's availability (with the kit's timeout
   * budget) and stores the result on this instance.
   */
  refreshSupportedWallets(): Promise<ISupportedWallet[]> {
    this.assertActive();
    const generation = this.modulesGeneration;
    if (this.discovery?.generation === generation) return this.discovery.promise;

    const modules = [...this.store.getSnapshot().modules];
    const promise = Promise.all(
      modules.map(async (mod: ModuleInterface): Promise<ISupportedWallet> => ({
        id: mod.productId,
        name: mod.productName,
        type: mod.moduleType,
        icon: mod.productIcon,
        isAvailable: await availabilityWithTimeout(() => mod.isAvailable(), SUPPORTED_WALLETS_TIMEOUT),
        isPlatformWrapper: await availabilityWithTimeout(
          () => (mod.isPlatformWrapper ? mod.isPlatformWrapper() : Promise.resolve(false)),
          PLATFORM_WRAPPER_TIMEOUT,
        ),
        url: mod.productUrl,
      })),
    ).then((results) => {
      if (!this.disposed && this.modulesGeneration === generation) this.store.set({ allowedWallets: results });
      return results;
    });

    this.discovery = { generation, promise };
    const clear = (): void => {
      if (this.discovery?.promise === promise) this.discovery = undefined;
    };
    void promise.then(clear, clear);
    return promise;
  }

  private modulesGeneration = 0;
  private discovery: { generation: number; promise: Promise<ISupportedWallet[]> } | undefined;

  /**
   * A signal based event you can listen for different events across the kit
   *
   * NOTE: These events are also triggered at launch IE the first time the values are set.
   */
  on(type: KitEventType.STATE_UPDATED, callback: (event: KitEventStateUpdated) => void): Unsubscribe;
  on(type: KitEventType.WALLET_SELECTED, callback: (event: KitEventWalletSelected) => void): Unsubscribe;
  on(type: KitEventType.DISCONNECT, callback: (event: KitEventDisconnected) => void): Unsubscribe;
  on(type: any, callback: any): Unsubscribe {
    this.assertActive();
    switch (type) {
      case KitEventType.STATE_UPDATED: {
        let currentActiveAddress: string | undefined = this.store.getSnapshot().activeAddress;
        let currentSelectedNetwork: Networks | undefined = this.store.getSnapshot().selectedNetwork;
        const unsubscribe = this.store.subscribe((snapshot) => {
          if (snapshot.activeAddress !== currentActiveAddress || snapshot.selectedNetwork !== currentSelectedNetwork) {
            currentActiveAddress = snapshot.activeAddress;
            currentSelectedNetwork = snapshot.selectedNetwork;
            callback({
              eventType: KitEventType.STATE_UPDATED,
              payload: { address: snapshot.activeAddress, networkPassphrase: snapshot.selectedNetwork },
            });
          }
        });
        // V2 effects delivered current state immediately on subscription.
        callback({
          eventType: KitEventType.STATE_UPDATED,
          payload: { address: currentActiveAddress, networkPassphrase: currentSelectedNetwork! },
        });
        return unsubscribe;
      }

      case KitEventType.WALLET_SELECTED: {
        let current: string | undefined = this.store.getSnapshot().selectedModuleId;
        const unsubscribe = this.store.subscribe((snapshot) => {
          if (snapshot.selectedModuleId !== current) {
            current = snapshot.selectedModuleId;
            callback({
              eventType: KitEventType.WALLET_SELECTED,
              payload: { id: snapshot.selectedModuleId },
            });
          }
        });
        if (current !== undefined) {
          callback({ eventType: KitEventType.WALLET_SELECTED, payload: { id: current } });
        }
        return unsubscribe;
      }

      case KitEventType.DISCONNECT:
        return this.events.disconnect.subscribe((): void => {
          callback({ eventType: KitEventType.DISCONNECT, payload: {} });
        });
      default:
        throw new Error(`${type} event type is not supported`);
    }
  }
}

/** Exposed for the default package's UI, which needs the module subjects. */
export type { Subject };
