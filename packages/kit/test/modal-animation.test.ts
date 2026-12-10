// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { animateModalEnter, animateModalExit } from "../components/modal-animation.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("modal animations", () => {
  it("animates entry and waits for every exit animation before completing", async () => {
    const { wrapper, backdrop, dialog } = createModalParts();
    const backdropAnimations = stubAnimations(backdrop);
    const dialogAnimations = stubAnimations(dialog);

    animateModalEnter(wrapper);
    expect(backdropAnimations.animate).toHaveBeenCalledTimes(1);
    expect(dialogAnimations.animate).toHaveBeenCalledTimes(1);
    expect(dialogAnimations.animate.mock.calls[0][1]).toMatchObject({ duration: 160, fill: "both" });

    const onComplete = vi.fn();
    animateModalExit(wrapper, onComplete);
    expect(wrapper.hasAttribute("inert")).toBe(true);
    expect(wrapper.getAttribute("aria-hidden")).toBe("true");
    expect(wrapper.style.pointerEvents).toBe("none");
    expect(onComplete).not.toHaveBeenCalled();

    backdropAnimations.finish(1);
    await flushPromises();
    expect(onComplete).not.toHaveBeenCalled();

    dialogAnimations.finish(1);
    await flushPromises();
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("skips entry and exit animations when reduced motion is preferred", () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({ matches: true })),
    );
    const { wrapper, backdrop, dialog } = createModalParts();
    const backdropAnimations = stubAnimations(backdrop);
    const dialogAnimations = stubAnimations(dialog);

    animateModalEnter(wrapper);
    const onComplete = vi.fn();
    animateModalExit(wrapper, onComplete);

    expect(backdropAnimations.animate).not.toHaveBeenCalled();
    expect(dialogAnimations.animate).not.toHaveBeenCalled();
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});

function createModalParts(): { wrapper: HTMLDivElement; backdrop: HTMLDivElement; dialog: HTMLDivElement } {
  const wrapper = document.createElement("div");
  const backdrop = document.createElement("div");
  backdrop.dataset.swkBackdrop = "";
  const dialog = document.createElement("div");
  dialog.dataset.swkDialog = "";
  wrapper.append(backdrop, dialog);
  return { wrapper, backdrop, dialog };
}

function stubAnimations(element: HTMLElement): {
  animate: ReturnType<typeof vi.fn>;
  finish: (index: number) => void;
} {
  const finishes: Array<() => void> = [];
  const animate = vi.fn(() => {
    let finish = () => {};
    const finished = new Promise<void>((resolve) => {
      finish = resolve;
    });
    finishes.push(finish);
    return { finished } as unknown as Animation;
  });
  element.animate = animate as unknown as typeof element.animate;
  return {
    animate,
    finish: (index) => finishes[index](),
  };
}

async function flushPromises(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}
