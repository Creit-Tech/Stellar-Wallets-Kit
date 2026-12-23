import { computed, effect, signal, type ReadonlySignal, type Signal } from "@preact/signals";
import { html } from "htm/preact";
import { render } from "preact";
import type { Kit, ISupportedWallet, ModuleInterface, Networks } from "@stellar-wallets-kit/core";
import { SwkAppLightTheme, SwkAppMode, SwkAppRoute, type SwkAppTheme } from "../types/index.js";
import type { AuthModalParams, ProfileModalParams } from "../types/sdk.js";
import { applyVars } from "../components/theme.js";
import { KitUiContext } from "../components/session-context.js";
import { SwkApp } from "../components/app.js";
import { SwkButton, type SwkButtonProps } from "../components/kit-button.js";
import { getDefaultKit } from "../state/default-instance.js";
import {
  activeAddress,
  activeModule,
  activeModules,
  allowedWallets,
  hardwareWalletPaths,
  hideUnsupportedWallets,
  installText,
  mnemonicPath,
  mode,
  modalTitle,
  route,
  routerHistory,
  selectedModuleId,
  selectedNetwork,
  showInstallLabel,
  theme,
  wcSessionPaths,
} from "../state/values.js";
import { navigateTo, resetHistory } from "../components/router.js";
import { invalidateKitConnections } from "../controllers.js";
import { animateModalEnter, animateModalExit } from "../components/modal-animation.js";
import { refreshSupportedWallets } from "./sep60.js";

export interface KitUiSignals {
  mode: Signal<SwkAppMode>;
  modalTitle: Signal<string>;
  showInstallLabel: Signal<boolean>;
  hideUnsupportedWallets: Signal<boolean>;
  installText: Signal<string>;
  selectedNetwork: Signal<Networks>;
  theme: Signal<SwkAppTheme>;
  route: Signal<SwkAppRoute>;
  routerHistory: Signal<SwkAppRoute[]>;
  activeAddress: Signal<string | undefined>;
  selectedModuleId: Signal<string | undefined>;
  allowedWallets: Signal<ISupportedWallet[]>;
  activeModules: Signal<ModuleInterface[]>;
  activeModule: ReadonlySignal<ModuleInterface | undefined>;
  hardwareWalletPaths: Signal<Array<{ publicKey: string; index: number }>>;
  mnemonicPath: ReadonlySignal<string | undefined>;
  wcSessionPaths: Signal<Array<{ publicKey: string; topic: string }>>;
}

export interface KitMountHandle {
  unmount: () => void;
}

export interface KitModalHandle<T> extends KitMountHandle {
  /** Settles on success, error, close, replacement, or adapter unmount. */
  promise: Promise<T>;
  /** Resolves only after listeners and DOM have been removed. */
  closed: Promise<void>;
}

const sessions = new WeakMap<Kit, KitUi>();
const mountedContainers = new WeakMap<HTMLElement, symbol>();

const defaultSignals = (): KitUiSignals => ({
  mode,
  modalTitle,
  showInstallLabel,
  hideUnsupportedWallets,
  installText,
  selectedNetwork,
  theme,
  route,
  routerHistory,
  activeAddress,
  selectedModuleId,
  allowedWallets,
  activeModules,
  activeModule,
  hardwareWalletPaths,
  mnemonicPath,
  wcSessionPaths,
});

/**
 * Owns one kit's shared UI state and mounted DOM resources. A session is
 * reused for a kit until `dispose()` is called, then a subsequent mount gets
 * a fresh UI session without disposing the underlying core kit.
 */
export class KitUi {
  readonly signals: KitUiSignals;
  private disposed = false;
  private cleanups = new Set<() => void>();
  private authCleanup: (() => void) | undefined;
  private profileCleanup: (() => void) | undefined;

  constructor(
    readonly kit: Kit,
    options: { legacySignals?: boolean } = {},
  ) {
    if (options.legacySignals) {
      this.signals = defaultSignals();
      return;
    }

    const snapshot = kit.getSnapshot();
    const activeModulesSignal = signalArray(snapshot.modules);
    const selectedModuleIdSignal = signalValue(snapshot.selectedModuleId);
    const activeAddressSignal = signalValue(snapshot.activeAddress);
    const hardwarePathsSignal = signalArray(snapshot.hardwareWalletPaths);
    const selectedNetworkSignal = signalValue(snapshot.selectedNetwork);
    this.signals = {
      mode: signalValue(SwkAppMode.FIXED),
      modalTitle: signalValue("Connect a Wallet"),
      showInstallLabel: signalValue(true),
      hideUnsupportedWallets: signalValue(true),
      installText: signalValue("Install"),
      selectedNetwork: selectedNetworkSignal,
      theme: signalValue(SwkAppLightTheme),
      route: signalValue(SwkAppRoute.AUTH_OPTIONS),
      routerHistory: signalArray([SwkAppRoute.AUTH_OPTIONS]),
      activeAddress: activeAddressSignal,
      selectedModuleId: selectedModuleIdSignal,
      allowedWallets: signalArray([...snapshot.allowedWallets]),
      activeModules: activeModulesSignal,
      activeModule: computedValue(() =>
        activeModulesSignal.value.find((module) => module.productId === selectedModuleIdSignal.value),
      ),
      hardwareWalletPaths: hardwarePathsSignal,
      mnemonicPath: computedValue(() => {
        const path = hardwarePathsSignal.value.find(({ publicKey }) => publicKey === activeAddressSignal.value);
        return path ? `44'/148'/${path.index}'` : undefined;
      }),
      wcSessionPaths: signalArray([...snapshot.wcSessionPaths]),
    };

    const unsubscribe = kit.subscribe((next) => {
      if (this.disposed) return;
      this.signals.activeModules.value = [...next.modules];
      this.signals.selectedModuleId.value = next.selectedModuleId;
      this.signals.activeAddress.value = next.activeAddress;
      this.signals.allowedWallets.value = [...next.allowedWallets];
      this.signals.hardwareWalletPaths.value = [...next.hardwareWalletPaths];
      this.signals.wcSessionPaths.value = [...next.wcSessionPaths];
      this.signals.selectedNetwork.value = next.selectedNetwork;
    });
    this.cleanups.add(unsubscribe);
  }

  setTheme(next: SwkAppTheme = SwkAppLightTheme): void {
    this.assertActive();
    this.signals.theme.value = next;
  }

  mountButton(container: HTMLElement, props: SwkButtonProps = {}): KitMountHandle {
    this.assertBrowser();
    const themeCleanup = watchTheme(container, this.signals.theme);
    const token = Symbol("swk-mount");
    mountedContainers.set(container, token);
    const node = html`
      <${KitUiContext.Provider} value=${this}>
        <${SwkButton}
          styles="${props.styles}"
          classes="${props.classes}"
          mode="${props.mode}"
          shape="${props.shape}"
          size="${props.size}"
          onClick="${() => props.onClick?.()}"
          onError="${props.onError}"
          onOpenModal="${props.onOpenModal}"
          children="${props.children}"
        />
      <//>
    `;
    render(node, container);
    let active = true;
    const unmount = (): void => {
      if (!active) return;
      active = false;
      this.cleanups.delete(unmount);
      if (mountedContainers.get(container) === token) render(null, container);
      themeCleanup();
    };
    this.cleanups.add(unmount);
    return { unmount };
  }

  mountAuthModal(params: AuthModalParams = {}): KitModalHandle<{ address: string }> {
    this.assertBrowser();
    // One authentication flow per kit/session. Replacing a request always
    // settles and removes the previous request rather than leaking it.
    this.authCleanup?.();
    resetHistory(this);
    navigateTo(SwkAppRoute.AUTH_OPTIONS, this);
    this.signals.mode.value = params.container ? SwkAppMode.BLOCK : SwkAppMode.FIXED;

    const wrapper = document.createElement("div");
    (params.container || document.body).appendChild(wrapper);
    const themeCleanup = watchTheme(wrapper, this.signals.theme);
    render(
      html`
        <${KitUiContext.Provider} value=${this}>
          <${SwkApp} />
        <//>
      `,
      wrapper,
    );
    animateModalEnter(wrapper);

    let settled = false;
    let resolveResult: (value: { address: string }) => void = () => {};
    let rejectResult: (error: unknown) => void = () => {};
    const promise = new Promise<{ address: string }>((resolve, reject) => {
      resolveResult = resolve;
      rejectResult = reject;
    });
    let markClosed: () => void = () => {};
    const closed = new Promise<void>((resolve) => {
      markClosed = resolve;
    });
    const subscriptions: Array<() => void> = [];
    const cleanup = (
      error: unknown = { code: -1, message: "The authentication modal was cancelled.", ext: undefined },
      succeeded = false,
    ): void => {
      if (settled) return;
      settled = true;
      invalidateKitConnections(this);
      for (const unsubscribe of subscriptions) unsubscribe();
      this.cleanups.delete(cleanup);
      if (this.authCleanup === cleanup) this.authCleanup = undefined;
      if (!succeeded) rejectResult(error);
      animateModalExit(wrapper, () => {
        render(null, wrapper);
        themeCleanup();
        wrapper.parentNode?.removeChild(wrapper);
        markClosed();
      });
    };
    this.authCleanup = cleanup;
    this.cleanups.add(cleanup);

    subscriptions.push(
      this.kit.events.addressUpdated.subscribe((result) => {
        if (settled) return;
        if (typeof result === "string") {
          cleanup(undefined, true);
          resolveResult({ address: result });
        } else {
          const failure = {
            code: result?.code ?? -1,
            message: result?.message ?? "The wallet returned an unknown error.",
            ext: result?.ext,
          };
          cleanup(failure);
        }
      }),
      this.kit.events.close.subscribe(() =>
        cleanup({ code: -1, message: "The user closed the modal.", ext: undefined }),
      ),
    );

    void refreshSupportedWallets(this.kit).catch((error) => cleanup(error));
    return {
      promise,
      closed,
      unmount: () => cleanup({ code: -1, message: "The authentication modal was cancelled.", ext: undefined }),
    };
  }

  authModal(params?: AuthModalParams): Promise<{ address: string }> {
    return this.mountAuthModal(params).promise;
  }

  mountProfileModal(params: ProfileModalParams = {}): KitModalHandle<void> {
    this.assertBrowser();
    if (!this.kit.getSnapshot().activeAddress) {
      throw { code: -1, message: "There is no active address, the user needs to authenticate first." };
    }

    this.profileCleanup?.();
    resetHistory(this);
    navigateTo(SwkAppRoute.PROFILE_PAGE, this);
    this.signals.mode.value = params.container ? SwkAppMode.BLOCK : SwkAppMode.FIXED;

    const wrapper = document.createElement("div");
    (params.container || document.body).appendChild(wrapper);
    const themeCleanup = watchTheme(wrapper, this.signals.theme);
    render(
      html`
        <${KitUiContext.Provider} value=${this}>
          <${SwkApp} />
        <//>
      `,
      wrapper,
    );
    animateModalEnter(wrapper);

    let active = true;
    let markClosed: () => void = () => {};
    const closed = new Promise<void>((resolve) => {
      markClosed = resolve;
    });
    const cleanup = (): void => {
      if (!active) return;
      active = false;
      unsubscribe();
      this.cleanups.delete(cleanup);
      if (this.profileCleanup === cleanup) this.profileCleanup = undefined;
      animateModalExit(wrapper, () => {
        render(null, wrapper);
        themeCleanup();
        wrapper.parentNode?.removeChild(wrapper);
        markClosed();
      });
    };
    const unsubscribe = this.kit.events.close.subscribe(cleanup);
    this.profileCleanup = cleanup;
    this.cleanups.add(cleanup);
    return { promise: Promise.resolve(), closed, unmount: cleanup };
  }

  profileModal(params?: ProfileModalParams): Promise<void> {
    return this.mountProfileModal(params).promise;
  }

  /** Removes every mounted view and subscription without disposing the core kit. */
  dispose(): void {
    if (this.disposed) return;
    sessions.delete(this.kit);
    this.disposed = true;
    for (const cleanup of [...this.cleanups].reverse()) cleanup();
    this.cleanups.clear();
    this.authCleanup = undefined;
    this.profileCleanup = undefined;
  }

  private assertBrowser(): void {
    this.assertActive();
    if (typeof document === "undefined") {
      throw new Error("The kit UI requires a browser document. Wallet operations are unavailable during SSR.");
    }
  }

  private assertActive(): void {
    if (this.disposed) throw new Error("This kit UI session has been disposed.");
  }
}

function signalValue<T>(value: T): Signal<T> {
  // Local import aliases keep constructor field initialization readable.
  return signal(value);
}

function signalArray<T>(value: readonly T[]): Signal<T[]> {
  return signalValue([...value]);
}

function computedValue<T>(compute: () => T): ReadonlySignal<T> {
  return computed(compute);
}

export function getKitUi(kit: Kit): KitUi {
  const existing = sessions.get(kit);
  if (existing) return existing;
  const created = new KitUi(kit);
  sessions.set(kit, created);
  return created;
}

export function getDefaultKitUi(): KitUi {
  const kit = getDefaultKit();
  const existing = sessions.get(kit);
  if (existing) return existing;
  const created = new KitUi(kit, { legacySignals: true });
  sessions.set(kit, created);
  return created;
}

function watchTheme(container: HTMLElement, themeSignal: ReadonlySignal<SwkAppTheme>): () => void {
  const keys = Object.keys(SwkAppLightTheme) as Array<keyof SwkAppTheme>;
  const previous = new Map<string, string>();
  for (const key of keys) previous.set(key, container.style.getPropertyValue(`--swk-${key}`));
  const stop = effect(() => applyVars(container, themeSignal.value));
  return (): void => {
    stop();
    for (const key of keys) {
      const cssKey = `--swk-${key}`;
      const value = previous.get(key);
      if (value) container.style.setProperty(cssKey, value);
      else container.style.removeProperty(cssKey);
    }
  };
}
