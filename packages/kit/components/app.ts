import { cx, reset, tw } from "./twind.js";
import type { VNode } from "preact";
import { html } from "htm/preact";
import { useEffect, useRef } from "preact/hooks";
import { Header } from "./shared/header.js";
import { Footer } from "./shared/footer.js";
import { SwkAppMode, SwkAppRoute } from "../types/index.js";
import { AuthOptionsPage } from "./pages/auth-options.page.js";
import { WhatIsAWalletPage } from "./pages/what-is-a-wallet.page.js";
import { MultiPageAnimator } from "./router.js";
import { ProfilePage } from "./pages/profile.page.js";
import { HwAccountsFetcherPage } from "./pages/hw-accounts-fetcher.page.js";
import { useKitUi } from "./session-context.js";
import type { KitUi } from "../sdk/session.js";

const pages: Record<SwkAppRoute, any> = {
  [SwkAppRoute.AUTH_OPTIONS]: AuthOptionsPage,
  [SwkAppRoute.HELP_PAGE]: WhatIsAWalletPage,
  [SwkAppRoute.PROFILE_PAGE]: ProfilePage,
  [SwkAppRoute.HW_ACCOUNTS_FETCHER]: HwAccountsFetcherPage,
};

export function SwkApp(): VNode {
  const ui = useKitUi();
  const { mode, route, modalTitle } = ui.signals;
  const dialogRef = useRef<HTMLElement | null>(null);
  const fixed = mode.value === SwkAppMode.FIXED;

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    const first = dialogRef.current?.querySelector<HTMLElement>("button, a[href], [tabindex='0']");
    first?.focus();
    return () => {
      if (previous?.isConnected) previous.focus();
    };
  }, [ui]);

  const kitsClasses = tw(
    cx([
      fixed ? "fixed flex left-0 top-0 z-[999] w-full h-full" : "inline-flex",
      "font-default justify-center items-center motion-reduce:transition-none",
    ]),
  );

  return html`
    <section class="stellar-wallets-kit ${kitsClasses} ${tw(reset)}">
      ${
        fixed
          ? html`
              <div
                data-swk-backdrop=""
                class="${tw("absolute left-0 top-0 z-0 w-full h-full bg-overlay")}"
                onClick="${() => ui.kit.events.close.next()}"
              ></div>
            `
          : ""
      }

      <section
        ref=${dialogRef}
        data-swk-dialog=""
        role="dialog"
        aria-modal=${fixed}
        aria-label=${modalTitle.value || "Stellar Wallets Kit"}
        tabindex="-1"
        onKeydown=${(event: KeyboardEvent) => handleDialogKeydown(event, ui, dialogRef.current)}
        class="${tw(
          cx([
            fixed ? "w-[96%] max-h-[calc(100dvh-2rem)]" : "w-full max-h-[39.4375rem]",
            "h-fit relative max-w-[25rem] grid grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto] border border-border bg-background rounded-default shadow-default overflow-hidden focus:outline-none",
          ]),
        )}"
      >
        <div class="${tw("col-span-1")}">
          <${Header} />
        </div>

        <div class="${tw("col-span-1 relative z-10 min-h-0 overflow-y-auto")}">
          <${MultiPageAnimator} currentRoute="${route.value}" pages="${pages}" duration=${100} />
        </div>

        <div class="${tw("col-span-1")}">
          <${Footer} />
        </div>
      </section>
    </section>
  `;
}

function handleDialogKeydown(event: KeyboardEvent, ui: KitUi, dialog: HTMLElement | null): void {
  if (event.key === "Escape") {
    event.preventDefault();
    ui.kit.events.close.next();
    return;
  }
  if (event.key !== "Tab" || !dialog) return;

  const focusable = [...dialog.querySelectorAll<HTMLElement>("button:not([disabled]), a[href], [tabindex='0']")].filter(
    (element) => element.getAttribute("aria-hidden") !== "true",
  );
  if (!focusable.length) {
    event.preventDefault();
    dialog.focus();
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}
