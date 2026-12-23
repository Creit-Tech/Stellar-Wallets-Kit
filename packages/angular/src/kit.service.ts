import { computed, DestroyRef, inject, Injectable, signal, type Signal, type WritableSignal } from "@angular/core";
import { isPlatformBrowser } from "@angular/common";
import { PLATFORM_ID } from "@angular/core";
import {
  Kit,
  KitEventType,
  type ISupportedWallet,
  type KitEventDisconnected,
  type KitEventStateUpdated,
  type KitEventWalletSelected,
  type KitStateSnapshot,
  type ModuleInterface,
  type Networks,
  type Unsubscribe,
} from "@stellar-wallets-kit/core";
import type { KitModalHandle, KitMountHandle } from "@stellar-wallets-kit/kit/sdk";
import { getKitUi, refreshSupportedWallets } from "@stellar-wallets-kit/kit/sdk";
import type { SwkButtonProps } from "@stellar-wallets-kit/kit/components";
import { getDefaultKit } from "@stellar-wallets-kit/kit/state";
import { STELLAR_WALLETS_KIT } from "./token.js";

/** Injectable readonly state and lifecycle ownership for one configured kit. */
@Injectable({ providedIn: "root" })
export class KitService {
  readonly kit: Kit;
  readonly snapshot: Signal<KitStateSnapshot>;
  readonly address: Signal<string | undefined>;
  readonly network: Signal<Networks>;
  readonly wallet: Signal<ModuleInterface | undefined>;
  readonly supportedWallets: Signal<readonly ISupportedWallet[]>;

  #snapshot: WritableSignal<KitStateSnapshot>;
  #browser: boolean;
  #modalHandles = new Set<KitModalHandle<unknown>>();

  constructor() {
    this.kit = inject(STELLAR_WALLETS_KIT, { optional: true }) ?? getDefaultKit();
    this.#browser = isPlatformBrowser(inject(PLATFORM_ID));
    this.#snapshot = signal(this.kit.getSnapshot());
    this.snapshot = this.#snapshot.asReadonly();
    this.address = computed(() => this.#snapshot().activeAddress);
    this.network = computed(() => this.#snapshot().selectedNetwork);
    this.wallet = computed(() => {
      const snapshot = this.#snapshot();
      return snapshot.modules.find((module) => module.productId === snapshot.selectedModuleId);
    });
    this.supportedWallets = computed(() => this.#snapshot().allowedWallets);

    const unsubscribe = this.kit.subscribe((snapshot) => this.#snapshot.set(snapshot));
    inject(DestroyRef).onDestroy(() => {
      unsubscribe();
      for (const handle of this.#modalHandles) handle.unmount();
      this.#modalHandles.clear();
    });
  }

  refreshSupportedWallets(): Promise<ISupportedWallet[]> {
    return refreshSupportedWallets(this.kit);
  }

  get selectedModule(): ModuleInterface {
    return this.kit.selectedModule;
  }

  setWallet(id: string): void {
    this.kit.setWallet(id);
  }

  setNetwork(network: Networks): void {
    this.kit.setNetwork(network);
  }

  getAddress(): Promise<{ address: string }> {
    return this.kit.getAddress();
  }

  fetchAddress(): Promise<{ address: string }> {
    return this.kit.fetchAddress();
  }

  signTransaction(
    xdr: string,
    opts?: { networkPassphrase?: string; address?: string; path?: string },
  ): Promise<{ signedTxXdr: string; signerAddress?: string }> {
    return this.kit.signTransaction(xdr, opts);
  }

  signAuthEntry(
    authEntry: string,
    opts?: { networkPassphrase?: string; address?: string; path?: string },
  ): Promise<{ signedAuthEntry: string; signerAddress?: string }> {
    return this.kit.signAuthEntry(authEntry, opts);
  }

  signMessage(
    message: string,
    opts?: { networkPassphrase?: string; address?: string; path?: string },
  ): Promise<{ signedMessage: string; signerAddress?: string }> {
    return this.kit.signMessage(message, opts);
  }

  signAndSubmitTransaction(
    xdr: string,
    opts?: { networkPassphrase?: string; address?: string },
  ): Promise<{ status: "success" | "pending" }> {
    return this.kit.signAndSubmitTransaction(xdr, opts);
  }

  getNetwork(): Promise<{ network: string; networkPassphrase: string }> {
    return this.kit.getNetwork();
  }

  disconnect(): Promise<void> {
    return this.kit.disconnect();
  }

  mountButton(container: HTMLElement, props: SwkButtonProps = {}): KitMountHandle {
    this.assertBrowser();
    return getKitUi(this.kit).mountButton(container, props);
  }

  mountAuthModal(): KitModalHandle<{ address: string }> {
    this.assertBrowser();
    return this.track(getKitUi(this.kit).mountAuthModal());
  }

  async authModal(): Promise<{ address: string }> {
    return this.mountAuthModal().promise;
  }

  mountProfileModal(): KitModalHandle<void> {
    this.assertBrowser();
    return this.track(getKitUi(this.kit).mountProfileModal());
  }

  async profileModal(): Promise<void> {
    return this.mountProfileModal().promise;
  }

  on(event: KitEventType.STATE_UPDATED, callback: (event: KitEventStateUpdated) => void): Unsubscribe;
  on(event: KitEventType.WALLET_SELECTED, callback: (event: KitEventWalletSelected) => void): Unsubscribe;
  on(event: KitEventType.DISCONNECT, callback: (event: KitEventDisconnected) => void): Unsubscribe;
  on(event: any, callback: any): Unsubscribe {
    return this.kit.on(event, callback);
  }

  private track<T>(handle: KitModalHandle<T>): KitModalHandle<T> {
    const stored = handle as KitModalHandle<unknown>;
    this.#modalHandles.add(stored);
    void handle.closed.then(() => this.#modalHandles.delete(stored));
    return handle;
  }

  private assertBrowser(): void {
    if (!this.#browser) {
      throw new Error("Stellar Wallets Kit modals and buttons can only be mounted in the browser.");
    }
  }
}
