import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { KitUi } from "../sdk/session.js";
import { getDefaultKitUi } from "../sdk/session.js";

export const KitUiContext = createContext<KitUi | undefined>(undefined);

/** Returns the mounted UI session or, for V2 direct component usage, the default one. */
export function useKitUi(): KitUi {
  return useContext(KitUiContext) ?? getDefaultKitUi();
}
