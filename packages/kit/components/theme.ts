import { SwkAppLightTheme, type SwkAppTheme } from "../types/index.js";

/**
 * Applies the kit's CSS variables (`--swk-*` names preserved from V2) to the
 * given container so the built-in UI picks up the active theme.
 */
export function applyVars(container: HTMLElement, theme: SwkAppTheme): void {
  for (const key of Object.keys(SwkAppLightTheme) as Array<keyof SwkAppTheme>) {
    const value = theme[key];
    if (value === undefined) container.style.removeProperty(`--swk-${key}`);
    else container.style.setProperty(`--swk-${key}`, value);
  }
}
