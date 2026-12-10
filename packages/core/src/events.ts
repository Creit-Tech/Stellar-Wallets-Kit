import type { IKitError, ISupportedWallet } from "./types.js";

export interface Subject<T> {
  next(v: T): void;

  error(err: unknown): void;

  complete(): void;

  subscribe(next?: (v: T) => void, error?: (err: unknown) => void, complete?: () => void): () => void;

  isCompleted(): boolean;

  hasError(): boolean;
}

/**
 * Minimal subject implementation, framework-independent. Delivery is
 * synchronous and `subscribe` always returns an idempotent unsubscribe
 * function.
 */
export function createSubject<T>(): Subject<T> {
  let status: "active" | "completed" | "error" = "active";
  let storedError: unknown = null;

  const nextListeners: Set<(v: T) => void> = new Set<(v: T) => void>();
  const errorListeners: Set<(err: unknown) => void> = new Set<(err: unknown) => void>();
  const completeListeners: Set<() => void> = new Set<() => void>();

  function clearAll(): void {
    nextListeners.clear();
    errorListeners.clear();
    completeListeners.clear();
  }

  return {
    next(v: T): void {
      if (status !== "active") return;
      for (const cb of [...nextListeners]) cb(v);
    },

    error(err: unknown): void {
      if (status !== "active") return;
      status = "error";
      storedError = err;
      for (const cb of [...errorListeners]) cb(err);
      clearAll();
    },

    complete(): void {
      if (status !== "active") return;
      status = "completed";
      for (const cb of [...completeListeners]) cb();
      clearAll();
    },

    subscribe(next?: (v: T) => void, error?: (err: unknown) => void, complete?: () => void): () => void {
      if (status === "error") {
        error?.(storedError);
        return (): void => {};
      }
      if (status === "completed") {
        complete?.();
        return (): void => {};
      }

      if (next) nextListeners.add(next);
      if (error) errorListeners.add(error);
      if (complete) completeListeners.add(complete);

      let active = true;
      return (): void => {
        if (!active) return; // idempotent
        active = false;
        if (next) nextListeners.delete(next);
        if (error) errorListeners.delete(error);
        if (complete) completeListeners.delete(complete);
      };
    },

    isCompleted(): boolean {
      return status === "completed";
    },

    hasError(): boolean {
      return status === "error";
    },
  };
}

export type ModuleSelectedSubject = Subject<ISupportedWallet | IKitError>;
export type AddressUpdatedSubject = Subject<string | IKitError>;
export type CloseSubject = Subject<void>;
export type DisconnectSubject = Subject<void>;

export interface KitEvents {
  readonly moduleSelected: ModuleSelectedSubject;
  readonly addressUpdated: AddressUpdatedSubject;
  readonly close: CloseSubject;
  readonly disconnect: DisconnectSubject;
}

export function createKitEvents(): KitEvents {
  return {
    moduleSelected: createSubject<ISupportedWallet | IKitError>(),
    addressUpdated: createSubject<string | IKitError>(),
    close: createSubject<void>(),
    disconnect: createSubject<void>(),
  };
}
