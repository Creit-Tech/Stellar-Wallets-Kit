import type { SwkAppRoute } from "../types/index.js";
import { getDefaultKitUi, type KitUi } from "../sdk/session.js";
import { html } from "htm/preact";
import { useEffect, useState } from "preact/hooks";
import type { VNode } from "preact";

export function resetHistory(ui: KitUi = getDefaultKitUi()): void {
  ui.signals.routerHistory.value = [];
}

export function navigateTo(nextRoute: SwkAppRoute, ui: KitUi = getDefaultKitUi()): void {
  ui.signals.route.value = nextRoute;
  ui.signals.routerHistory.value = [...ui.signals.routerHistory.value, nextRoute];
}

export function goBack(ui: KitUi = getDefaultKitUi()): void {
  const currentHistory: SwkAppRoute[] = [...ui.signals.routerHistory.value];
  currentHistory.pop();
  ui.signals.routerHistory.value = currentHistory;
  ui.signals.route.value = currentHistory[currentHistory.length - 1];
}

type PageTransitionProps = {
  children: VNode;
  isActive: boolean;
  duration?: number;
};
function PageTransition({ children, isActive, duration = 100 }: PageTransitionProps) {
  const [visible, setVisible] = useState(isActive);
  const [shouldRender, setShouldRender] = useState(isActive);

  useEffect(() => {
    const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (isActive) {
      setShouldRender(true);
      if (reducedMotion || duration === 0 || typeof globalThis.requestAnimationFrame !== "function") {
        setVisible(true);
        return;
      }
      const frame = globalThis.requestAnimationFrame(() => setVisible(true));
      return () => globalThis.cancelAnimationFrame(frame);
    }

    setVisible(false);
    if (reducedMotion || duration === 0) {
      setShouldRender(false);
      return;
    }
    const timer = globalThis.setTimeout(() => setShouldRender(false), duration);
    return () => globalThis.clearTimeout(timer);
  }, [isActive, duration]);

  if (!shouldRender) return null;
  const styles = {
    position: visible ? "relative" : "absolute",
    inset: 0,
    transition: `opacity ${duration}ms cubic-bezier(0.65, 0.05, 0.36, 1), transform ${duration}ms cubic-bezier(0.65, 0.05, 0.36, 1)`,
    opacity: visible ? 1 : 0,
    scrollbarWidth: "none",
  };

  return html`<div style=${styles}>${children}</div>`;
}

export type MultiPageAnimatorProps = {
  currentRoute: SwkAppRoute;
  pages: Record<SwkAppRoute, () => VNode>;
  duration?: number;
};
export function MultiPageAnimator({ currentRoute, pages, duration = 100 }: MultiPageAnimatorProps) {
  const entries: VNode[] = Object.entries(pages).map(
    ([key, Component]) => html`
      <${PageTransition} id=${key} key=${key} isActive=${currentRoute === key} duration=${duration}>
        <${Component} />
      <//>
    `,
  );

  return html` <div style=${{ position: "relative", width: "100%", height: "100%" }}>${entries}</div> `;
}
