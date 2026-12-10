const ENTER_DURATION = 160;
const EXIT_DURATION = 120;
const SDS_EASING = "cubic-bezier(0.65, 0.05, 0.36, 1)";

const backdropEnter: Keyframe[] = [{ opacity: 0 }, { opacity: 1 }];
const backdropExit: Keyframe[] = [{ opacity: 1 }, { opacity: 0 }];
const dialogEnter: Keyframe[] = [
  { opacity: 0, transform: "translateY(0.75rem) scale(0.98)" },
  { opacity: 1, transform: "translateY(0) scale(1)" },
];
const dialogExit: Keyframe[] = [
  { opacity: 1, transform: "translateY(0) scale(1)" },
  { opacity: 0, transform: "translateY(0.5rem) scale(0.98)" },
];

/** Animates a freshly mounted modal without delaying its interactive content. */
export function animateModalEnter(wrapper: HTMLElement): void {
  if (prefersReducedMotion()) return;
  try {
    animatePart(wrapper, "[data-swk-backdrop]", backdropEnter, ENTER_DURATION, "both");
    animatePart(wrapper, "[data-swk-dialog]", dialogEnter, ENTER_DURATION, "both");
  } catch {
    // The modal remains fully usable when a browser cannot run these animations.
  }
}

/** Runs the exit animation, then lets the mount owner remove its DOM and listeners. */
export function animateModalExit(wrapper: HTMLElement, onComplete: () => void): void {
  // A closing modal must not emit more wallet/close events or retain keyboard focus.
  wrapper.setAttribute("inert", "");
  wrapper.setAttribute("aria-hidden", "true");
  wrapper.style.pointerEvents = "none";

  if (prefersReducedMotion()) {
    onComplete();
    return;
  }

  try {
    const animations = [
      animatePart(wrapper, "[data-swk-backdrop]", backdropExit, EXIT_DURATION, "forwards"),
      animatePart(wrapper, "[data-swk-dialog]", dialogExit, EXIT_DURATION, "forwards"),
    ].filter((animation): animation is Animation => animation !== undefined);

    if (!animations.length) {
      onComplete();
      return;
    }

    void Promise.allSettled(animations.map((animation) => animation.finished)).then(onComplete);
  } catch {
    onComplete();
  }
}

function animatePart(
  wrapper: HTMLElement,
  selector: string,
  keyframes: Keyframe[],
  duration: number,
  fill: FillMode,
): Animation | undefined {
  const element = wrapper.querySelector<HTMLElement>(selector);
  if (!element || typeof element.animate !== "function") return undefined;
  return element.animate(keyframes, { duration, easing: SDS_EASING, fill });
}

function prefersReducedMotion(): boolean {
  return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}
