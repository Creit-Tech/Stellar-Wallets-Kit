import { applyVars } from "../components/theme.js";
import { getDefaultKitUi } from "./session.js";

/** Applies the default UI session's current theme to an existing V2 mount. */
export function applyTheme(container: HTMLElement): void {
  applyVars(container, getDefaultKitUi().signals.theme.value);
}
