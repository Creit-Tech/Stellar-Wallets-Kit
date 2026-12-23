import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Kit } from "@stellar-wallets-kit/core";
import { configureSep60, getKitUi } from "@stellar-wallets-kit/kit/sdk";
import { getDefaultKit } from "@stellar-wallets-kit/kit/state";
import type { KitConfigWithSep60, SwkAppTheme } from "@stellar-wallets-kit/kit/types";

export interface KitProviderProps {
  children: ReactNode;
  /** An existing kit instance to share with the application. */
  kit?: Kit;
  /** Configuration for a provider-owned instance. Keep module identities stable. */
  config?: KitConfigWithSep60;
  /** Theme applied to buttons and modals mounted by this provider's exact kit. */
  theme?: SwkAppTheme;
}

interface KitContextValue {
  kit: Kit;
  owned: boolean;
  /** Turns true after the config effect has registered this exact kit. */
  ready: boolean;
}

const KitContext = createContext<KitContextValue | undefined>(undefined);

/**
 * Supplies the exact kit used by every hook and mounted UI in this tree.
 * Provider-owned kits are not disconnected/disposed implicitly during
 * StrictMode replay; call `dispose()` explicitly when their lifetime ends.
 */
export function KitProvider({ children, kit: suppliedKit, config, theme }: KitProviderProps) {
  const ownedRef = useRef<Kit | undefined>(undefined);
  if (!suppliedKit && config && !ownedRef.current) {
    // Only storage is supplied here; module/vendor registration remains out of render.
    ownedRef.current = new Kit({
      storage: config.storage,
      storageNamespace: config.storageNamespace,
      persistSession: config.persistSession,
    });
  }
  const kit = suppliedKit ?? ownedRef.current ?? getDefaultKit();
  const owned = !suppliedKit && !!config;
  const [configured, setConfigured] = useState<{ kit?: Kit }>({});

  useEffect(() => {
    if (!suppliedKit && config) {
      const { sep60, ...coreConfig } = config;
      kit.init(coreConfig);
      configureSep60(kit, sep60);
      setConfigured({ kit });
    }
    // A config should be module-level or memoized. New identities deliberately
    // reconfigure; unchanged modules are replay-safe in the core.
  }, [kit, suppliedKit, config]);

  useEffect(() => {
    if (theme) getKitUi(kit).setTheme(theme);
  }, [kit, theme]);

  const ready = owned ? configured.kit === kit : true;
  return <KitContext.Provider value={{ kit, owned, ready }}>{children}</KitContext.Provider>;
}

export function useKit(): Kit {
  return useKitContext().kit;
}

/** Internal readiness signal used by discovery and other mount effects. */
export function useKitReady(): boolean {
  return useKitContext().ready;
}

export function useKitOwnership(): boolean {
  return useKitContext().owned;
}

function useKitContext(): KitContextValue {
  const context = useContext(KitContext);
  if (!context) {
    throw new Error("Stellar Wallets Kit is not available: render this component inside <KitProvider>.");
  }
  return context;
}
