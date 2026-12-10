/**
 * UI-facing types of the default package. Core contracts (modules, networks,
 * events, errors, storage) live in `@stellar-wallets-kit/core`
 * and are re-exported here for V2 compatibility of the `./types` subpath.
 *
 * The re-exports are explicit (instead of `export *`) because bundlers
 * cannot statically enumerate a star re-export of an externalized
 * dependency, which would silently drop these names from the built
 * entry points.
 */
export {
  // values / runtime
  Kit,
  KitEventType,
  KitStore,
  LocalStorageKeys,
  ModuleType,
  Networks,
  createKitEvents,
  createStorage,
  createSubject,
  readStorageJson,
  readStorageString,
  removeStorageKey,
  writeStorageJson,
} from "@stellar-wallets-kit/core";

export type {
  // types
  AddressUpdatedSubject,
  CloseSubject,
  DisconnectSubject,
  HardwareWalletModuleInterface,
  IKitError,
  IOnChangeEvent,
  ISupportedWallet,
  KitConfig,
  KitEvent,
  KitEventDisconnected,
  KitEventStateUpdated,
  KitEventWalletSelected,
  KitEvents,
  KitStateSnapshot,
  ModuleContext,
  ModuleInterface,
  ModuleSelectedSubject,
  StateChangeListener,
  StorageLike,
  Subject,
  Unsubscribe,
} from "@stellar-wallets-kit/core";

export * from "./sdk.js";

export enum SwkAppRoute {
  AUTH_OPTIONS = "AUTH_OPTIONS",
  HELP_PAGE = "HELP_PAGE",
  PROFILE_PAGE = "PROFILE_PAGE",
  HW_ACCOUNTS_FETCHER = "HW_ACCOUNTS_FETCHER",
}

export enum SwkAppMode {
  FIXED = "FIXED",
  BLOCK = "BLOCK",
  HIDDEN = "HIDDEN",
}

export type SwkAppTheme = {
  background: string;
  "background-secondary": string;
  "foreground-strong": string;
  foreground: string;
  "foreground-secondary": string;
  primary: string;
  "primary-foreground": string;
  transparent: string;
  lighter: string;
  light: string;
  "light-gray": string;
  gray: string;
  danger: string;
  border: string;
  shadow: string;
  "border-radius": string;
  "font-family": string;
  /** Optional SDS state tokens. Existing custom themes can omit these. */
  "primary-hover"?: string;
  "focus-ring"?: string;
  success?: string;
  overlay?: string;
  "font-monospace"?: string;
};

// Values follow the Stellar Design System's gray, lilac, red, green, and overlay palettes.
export const SwkAppLightTheme: SwkAppTheme = {
  background: "#fcfcfc",
  "background-secondary": "#f3f3f3",
  "foreground-strong": "#171717",
  foreground: "#171717",
  "foreground-secondary": "#6f6f6f",
  primary: "#6e56cf",
  "primary-foreground": "#ffffff",
  transparent: "rgba(0, 0, 0, 0)",
  lighter: "#fcfcfc",
  light: "#ededed",
  "light-gray": "#dbdbdb",
  gray: "#8f8f8f",
  danger: "#cd2b31",
  border: "#e2e2e2",
  shadow: "0 10px 20px -10px rgba(0, 0, 0, 0.1)",
  "border-radius": "0.5rem",
  "font-family": '"Inter", sans-serif',
  "primary-hover": "#644fc1",
  "focus-ring": "#d7cff9",
  success: "#18794e",
  overlay: "rgba(0, 0, 0, 0.5)",
  "font-monospace": '"Inconsolata", monospace',
};

export const SwkAppDarkTheme: SwkAppTheme = {
  background: "#161616",
  "background-secondary": "#232323",
  "foreground-strong": "#ededed",
  foreground: "#ededed",
  "foreground-secondary": "#a0a0a0",
  primary: "#6e56cf",
  "primary-foreground": "#ffffff",
  transparent: "rgba(0, 0, 0, 0)",
  lighter: "#161616",
  light: "#282828",
  "light-gray": "#3e3e3e",
  gray: "#707070",
  danger: "#ff6369",
  border: "#343434",
  shadow: "0 10px 20px -10px rgba(255, 255, 255, 0.1)",
  "border-radius": "0.5rem",
  "font-family": '"Inter", sans-serif',
  "primary-hover": "#7c66dc",
  "focus-ring": "#392c72",
  success: "#4cc38a",
  overlay: "rgb(0 0 0 / 0.5)",
  "font-monospace": '"Inconsolata", monospace',
};
