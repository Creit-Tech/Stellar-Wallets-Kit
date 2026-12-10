/**
 * @deprecated Theme variables are scoped to `KitUi` mount containers and are
 * no longer written globally. Kept as an inert compatibility export.
 */
export const updatedThemeEffect: () => void = (): void => {};

/**
 * Persists the "recently used wallets" ordering.
 *
 * @deprecated Persistence now lives in the core kit instance (guarded,
 * per-instance). This export remains for V2 import compatibility.
 */
export const updatedSelectedModule: () => void = (): void => {};

/**
 * Persists the active session (address, selected wallet, hardware and
 * WalletConnect mappings).
 *
 * @deprecated Persistence now lives in the core kit instance (guarded,
 * per-instance). This export remains for V2 import compatibility.
 */
export const updateActiveSession: () => void = (): void => {};
