import { useCallback, useEffect, useMemo, useRef } from "react";
import type { SwkButtonProps } from "@stellar-wallets-kit/kit/components";
import type { AuthModalParams, ProfileModalParams } from "@stellar-wallets-kit/kit/types";
import { getKitUi, type KitModalHandle, type KitUi } from "@stellar-wallets-kit/kit/sdk";
import { useKit } from "./provider.js";

export type KitConnectButtonProps = SwkButtonProps;

/** Mounts the shared button against the provider's exact kit/UI session. */
export function KitConnectButton(props: KitConnectButtonProps) {
  const kit = useKit();
  const ui = useMemo(() => getKitUi(kit), [kit]);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const trackModal = useOwnedModals(ui);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const handle = ui.mountButton(container, { ...propsRef.current, onOpenModal: trackModal });
    return () => handle.unmount();
  }, [ui, trackModal]);

  return <div ref={containerRef} data-stellar-wallets-kit-button="" />;
}

/** Opens one cancellable authentication flow for the lifetime of this trigger. */
export function KitAuthModalTrigger({
  onResolved,
  onRejected,
  params,
}: {
  params?: AuthModalParams;
  onResolved: (result: { address: string }) => void;
  onRejected?: (error: unknown) => void;
}) {
  const kit = useKit();
  const ui = useMemo(() => getKitUi(kit), [kit]);
  const callbacks = useRef({ onResolved, onRejected });
  callbacks.current = { onResolved, onRejected };

  useEffect(() => {
    let active = true;
    const handle = ui.mountAuthModal(params);
    handle.promise.then(
      (result) => {
        if (active) callbacks.current.onResolved(result);
      },
      (error) => {
        if (active) callbacks.current.onRejected?.(error);
      },
    );
    return () => {
      active = false;
      handle.unmount();
    };
    // A trigger opens once per mount. Re-mount to use different params.
  }, [ui]);

  return null;
}

/** Stable modal actions bound to the configured provider's kit. */
export function useKitModals() {
  const kit = useKit();
  const ui = useMemo(() => getKitUi(kit), [kit]);
  const trackModal = useOwnedModals(ui);
  const authModal = useCallback(
    (params?: AuthModalParams) => trackModal(ui.mountAuthModal(params)).promise,
    [ui, trackModal],
  );
  const profileModal = useCallback(
    (params?: ProfileModalParams) => trackModal(ui.mountProfileModal(params)).promise,
    [ui, trackModal],
  );
  return { authModal, profileModal };
}

function useOwnedModals(ui: KitUi): <T>(handle: KitModalHandle<T>) => KitModalHandle<T> {
  const handles = useRef(new Set<KitModalHandle<unknown>>());
  useEffect(() => {
    return () => {
      for (const handle of handles.current) handle.unmount();
      handles.current.clear();
    };
  }, [ui]);

  return useCallback(
    <T,>(handle: KitModalHandle<T>): KitModalHandle<T> => {
      const stored = handle as KitModalHandle<unknown>;
      handles.current.add(stored);
      void stored.closed.then(() => handles.current.delete(stored));
      return handle;
    },
    [ui],
  );
}

export type { ProfileModalParams, AuthModalParams };
